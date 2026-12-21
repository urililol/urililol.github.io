import * as THREE from 'three';
import { loadLevel } from './data/levels-manifest.js';
import { RiverSpline } from './world/RiverSpline.js';
import { setupEnvironment } from './world/EnvironmentSetup.js';
import { buildRiverMesh } from './world/RiverMeshBuilder.js';
import { buildTerrain } from './world/TerrainBuilder.js';
import { buildRoads } from './world/RoadBuilder.js';
import { buildObstacles } from './world/ObstacleRenderer.js';
import { ParticleSystem } from './world/ParticleSystem.js';
import { VEHICLE_CONFIGS } from './vehicles/VehicleConfigs.js';
import { createVehicleMesh } from './vehicles/VehicleModels.js';
import { RiverPhysics } from './physics/RiverPhysics.js';
import { AudioEngine } from './audio/AudioEngine.js';
import { CatalunyaMap, determineMedal } from './ui/CatalunyaMap.js';
import { GameHUD } from './ui/GameHUD.js';
import { GarageModal } from './ui/GarageModal.js';
import {
  awardFinishCoins,
  getEquippedSkin,
  getVehicleUpgrades,
  getSettings,
  saveSettings,
} from './data/SaveSystem.js';

const CAMERA_MODES = ['chase', 'action', 'aerial'];

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function disposeObject3D(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry && typeof obj.geometry.dispose === 'function') {
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        for (const val of Object.values(m)) {
          if (val && val.isTexture && typeof val.dispose === 'function') {
            val.dispose();
          }
        }
        if (typeof m.dispose === 'function') {
          m.dispose();
        }
      }
    }
  });
}

class AiguesBravesApp {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.fxOverlayEl = document.getElementById('fx-overlay');
    this.vignetteEl = document.getElementById('damage-vignette');
    this.mapContainer = document.getElementById('map-screen');
    this.hudContainer = document.getElementById('hud-screen');

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07131d);

    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.3,
      1400
    );

    this.audio = new AudioEngine();

    const savedSettings = getSettings() || {};
    this.appMode = 'map'; // 'map' | 'loading' | 'countdown' | 'running' | 'finishing' | 'paused' | 'ended'
    this.cameraModeIdx = clamp(
      Number.isInteger(savedSettings.cameraModeIdx) ? savedSettings.cameraModeIdx : 0,
      0,
      CAMERA_MODES.length - 1
    );
    if (savedSettings.muted) {
      this.audio.setMuted(true);
    }

    this.currentLevel = null;
    this.spline = null;
    this.physics = null;
    this.vehicleMesh = null;
    this.envHandle = null;
    this.riverMeshHandle = null;
    this.terrainHandle = null;
    this.roadHandle = null;
    this.obstacleHandle = null;
    this.particles = null;
    this.levelRoot = null;

    this.countdownTimer = 0;
    this.lastCountdownStep = null;
    this._countdownHideTimeout = null;
    this.finishCoastTimer = 0;
    this.pendingReward = null;
    this._gearDirty = false;
    this.elapsedAnim = 0;
    this.cameraShake = 0;
    this.vignetteTimer = 0;
    this.splashOverlayTimer = 0;

    this.camCurrentPos = new THREE.Vector3(0, 10, 15);
    this.camCurrentLook = new THREE.Vector3(0, 0, -10);
    this._camTargetPos = new THREE.Vector3();
    this._camTargetLook = new THREE.Vector3();
    this._basisX = new THREE.Vector3();
    this._basisY = new THREE.Vector3();
    this._basisZ = new THREE.Vector3();
    this._basisMat = new THREE.Matrix4();
    this._tmpVec = new THREE.Vector3();
    this._tmpVel = new THREE.Vector3();

    this.keys = new Set();

    this.mapUI = new CatalunyaMap(this.mapContainer, {
      onLaunchLevel: (id) => this.startLevel(id),
      onToggleMute: () => this.toggleMute(),
      onOpenGarage: (vehicle) => this.openGarage(vehicle),
      isMuted: () => this.audio.isMuted(),
    });

    this.hud = new GameHUD(this.hudContainer, {
      onCycleCamera: () => this.cycleCameraMode(),
      onToggleMute: () => this.toggleMute(),
      onTogglePause: () => this.togglePause(),
      onRestart: () => this.restartCurrentLevel(),
      onReturnToMap: () => this.returnToMap(),
      onNextLevel: (nextId) => this.startLevel(nextId),
      onOpenGarage: (vehicle) => this.openGarage(vehicle),
      isMuted: () => this.audio.isMuted(),
    });

    this.garage = new GarageModal({
      onChange: () => {
        this.mapUI.refreshProgressUI();
        this.hud.refreshRewardBalance?.();
        if (this.currentLevel) {
          this._gearDirty = true;
        }
      },
    });

    this._bindEvents();
    this._lastFrameTime = performance.now();
    this._animate = this._animate.bind(this);
    requestAnimationFrame(this._animate);
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    });

    window.addEventListener('keydown', (e) => {
      if (this.garage?.isOpen()) {
        return;
      }

      this.keys.add(e.code);

      if (e.code === 'Space' || e.code.startsWith('Arrow')) {
        if (this.appMode !== 'map') {
          e.preventDefault();
        }
      }

      if (e.repeat) return;

      if (this.appMode !== 'map' && this.appMode !== 'loading') {
        if (e.code === 'Escape') {
          this.togglePause();
        } else if (e.code === 'KeyR') {
          this.restartCurrentLevel();
        } else if (e.code === 'KeyM') {
          this.returnToMap();
        } else if (e.code === 'KeyC') {
          this.cycleCameraMode();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
    });
  }

  _readInput() {
    return {
      forward: this.keys.has('KeyW') || this.keys.has('ArrowUp'),
      backward: this.keys.has('KeyS') || this.keys.has('ArrowDown'),
      left: this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
      right: this.keys.has('KeyD') || this.keys.has('ArrowRight'),
      boost: this.keys.has('Space'),
      special: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
    };
  }

  openGarage(vehicle = null) {
    this.keys.clear();
    const targetVehicle = vehicle || this.currentLevel?.vehicle || 'raft';
    this.garage?.open(targetVehicle);
  }

  toggleMute() {
    this.audio.init();
    const nextMuted = !this.audio.isMuted();
    this.audio.setMuted(nextMuted);
    saveSettings({ muted: nextMuted });
    this.mapUI.syncMuteButton();
    this.hud.syncMuteButton();
  }

  cycleCameraMode() {
    this.cameraModeIdx = (this.cameraModeIdx + 1) % CAMERA_MODES.length;
    saveSettings({ cameraModeIdx: this.cameraModeIdx });
    this.hud.setCameraModeLabel(CAMERA_MODES[this.cameraModeIdx]);
  }

  togglePause() {
    if (this.appMode === 'running') {
      this.appMode = 'paused';
      this.audio.stopAmbience();
      this.fxOverlayEl?.classList.remove('boosting');
      this.hud.showPauseModal();
    } else if (this.appMode === 'paused') {
      this.appMode = 'running';
      this.hud.hideModal();
    }
  }

  _disposeCurrentLevel() {
    if (this.envHandle && typeof this.envHandle.dispose === 'function') {
      this.envHandle.dispose();
    }
    this.envHandle = null;

    if (this.particles && typeof this.particles.dispose === 'function') {
      this.particles.dispose();
    }
    this.particles = null;

    if (this.levelRoot) {
      this.scene.remove(this.levelRoot);
      disposeObject3D(this.levelRoot);
      this.levelRoot = null;
    }

    this.scene.fog = null;
    this.riverMeshHandle = null;
    this.terrainHandle = null;
    this.roadHandle = null;
    this.obstacleHandle = null;
    this.vehicleMesh = null;
    this.physics = null;
    this.spline = null;
  }

  async startLevel(levelId) {
    document.activeElement?.blur?.();
    this.audio.init();
    this.appMode = 'loading';
    this.keys.clear();

    this._disposeCurrentLevel();

    try {
      const level = await loadLevel(levelId);
      this.currentLevel = level;
      this.spline = new RiverSpline(level);

      this.levelRoot = new THREE.Group();
      this.levelRoot.name = `Level_${level.id}`;
      this.scene.add(this.levelRoot);

      this.envHandle = setupEnvironment(this.scene, level, this.renderer);

      this.riverMeshHandle = buildRiverMesh(level, this.spline);
      if (this.riverMeshHandle?.group) {
        this.levelRoot.add(this.riverMeshHandle.group);
      } else if (this.riverMeshHandle?.mesh) {
        this.levelRoot.add(this.riverMeshHandle.mesh);
      }

      this.terrainHandle = buildTerrain(level, this.spline);
      if (this.terrainHandle?.group) this.levelRoot.add(this.terrainHandle.group);

      this.roadHandle = buildRoads(level, this.spline);
      if (this.roadHandle?.group) this.levelRoot.add(this.roadHandle.group);

      this.obstacleHandle = buildObstacles(level, this.spline);
      if (this.obstacleHandle?.group) this.levelRoot.add(this.obstacleHandle.group);

      this.particles = new ParticleSystem(this.scene);

      const equippedSkin = getEquippedSkin(level.vehicle);
      const vehicleUpgrades = getVehicleUpgrades(level.vehicle);

      this.vehicleMesh = createVehicleMesh(level.vehicle, equippedSkin);
      if (this.vehicleMesh?.group) {
        this.levelRoot.add(this.vehicleMesh.group);
      }

      this.physics = new RiverPhysics(level, this.spline, level.vehicle, vehicleUpgrades);

      this.mapUI.hide();
      this.hud.show();
      this.hud.setLevel(level, this.spline, CAMERA_MODES[this.cameraModeIdx]);

      this._resetRunState();
      this._gearDirty = false;
    } catch (err) {
      console.error('Error cargando nivel:', err);
      this.returnToMap();
    }
  }

  _resetRunState() {
    if (!this.physics || !this.spline) return;
    if (this._countdownHideTimeout) {
      clearTimeout(this._countdownHideTimeout);
      this._countdownHideTimeout = null;
    }
    this.physics.reset();
    this.elapsedAnim = 0;
    this.finishCoastTimer = 0;
    this.pendingReward = null;
    this.cameraShake = 0;
    this.vignetteTimer = 0;
    this.splashOverlayTimer = 0;
    this.vignetteEl.classList.remove('active');
    this.fxOverlayEl?.classList.remove('boosting', 'splashing');
    this.hud.hideFinishBanner?.();

    if (Math.abs(this.camera.fov - 60) > 0.01) {
      this.camera.fov = 60;
      this.camera.updateProjectionMatrix();
    }

    const simState = this.physics.getState();
    this._syncVehicleTransform(simState);
    this._snapCameraToBoat(simState);

    this.hud.hideModal();
    this.hud.setLevel(this.currentLevel, this.spline, CAMERA_MODES[this.cameraModeIdx]);
    this.hud.update(0.016, simState);

    this.appMode = 'countdown';
    this.countdownTimer = 3.2;
    this.lastCountdownStep = null;
  }

  restartCurrentLevel() {
    document.activeElement?.blur?.();
    if (!this.currentLevel || this.appMode === 'map' || this.appMode === 'loading') return;
    if (this._gearDirty) {
      this._gearDirty = false;
      this.startLevel(this.currentLevel.id);
      return;
    }
    this.audio.init();
    this._resetRunState();
  }

  returnToMap() {
    if (this._countdownHideTimeout) {
      clearTimeout(this._countdownHideTimeout);
      this._countdownHideTimeout = null;
    }
    this.audio.stopAmbience();
    this.keys.clear();
    this.finishCoastTimer = 0;
    this.pendingReward = null;
    this.vignetteEl.classList.remove('active');
    this.fxOverlayEl?.classList.remove('boosting', 'splashing');
    this.hud.hideFinishBanner?.();
    this.hud.hideCountdown();
    this.hud.hideModal();
    this.hud.hide();

    this._disposeCurrentLevel();
    this.currentLevel = null;
    this.appMode = 'map';
    this.mapUI.show();
  }

  _syncVehicleTransform(simState) {
    if (!this.vehicleMesh?.group || !this.spline || !simState) return;
    const sample = this.spline.sampleAtS(simState.s);

    const group = this.vehicleMesh.group;
    group.position.set(simState.x, simState.y, simState.z);

    // Orthonormal basis where local -Z is bow (forward), +X is right, +Y is up
    const yaw = simState.yaw || 0;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);

    // bowDir = tangent * cos(yaw) + right * sin(yaw)
    // local +Z = -bowDir
    this._basisZ
      .copy(sample.tangent)
      .multiplyScalar(-cy)
      .addScaledVector(sample.right, -sy)
      .normalize();

    // local +X = right * cos(yaw) - tangent * sin(yaw)
    this._basisX
      .copy(sample.right)
      .multiplyScalar(cy)
      .addScaledVector(sample.tangent, -sy)
      .normalize();

    this._basisY.crossVectors(this._basisZ, this._basisX).normalize();

    this._basisMat.makeBasis(this._basisX, this._basisY, this._basisZ);
    group.quaternion.setFromRotationMatrix(this._basisMat);

    // Apply longitudinal pitch and subtle hull roll in vehicle local axes
    group.rotateX(simState.pitch || 0);
    group.rotateZ(-(simState.roll || 0) * 0.6);
  }

  _computeDesiredCamera(simState, outPos, outLook) {
    const sample = this.spline.sampleAtS(simState.s);
    const cfg = VEHICLE_CONFIGS[this.currentLevel?.vehicle] || VEHICLE_CONFIGS.raft;
    const base = cfg.cameraOffset || { back: 9, up: 4.5, lookAhead: 12 };
    const mode = CAMERA_MODES[this.cameraModeIdx];

    let back = base.back;
    let up = base.up;
    let lookAhead = base.lookAhead;

    if (mode === 'action') {
      back = base.back * 0.64;
      up = base.up * 0.62;
      lookAhead = base.lookAhead * 1.15;
    } else if (mode === 'aerial') {
      back = base.back * 1.85;
      up = base.up * 3.15;
      lookAhead = base.lookAhead * 1.65;
    }

    // Gentle scenic pullback while coasting across the finish basin
    if (this.appMode === 'finishing' || this.appMode === 'ended') {
      const coastT =
        this.appMode === 'ended'
          ? 1
          : clamp(1 - (this.finishCoastTimer || 0) / 1.45, 0, 1);
      const celebratePullback = 1 + coastT * 0.42;
      back *= celebratePullback;
      up *= 1 + coastT * 0.34;
    }

    // Blend river tangent and subtle yaw direction for smooth bend tracking
    const yaw = (simState.yaw || 0) * 0.35;
    const dirX = sample.tangent.x * Math.cos(yaw) + sample.right.x * Math.sin(yaw);
    const dirY = sample.tangent.y;
    const dirZ = sample.tangent.z * Math.cos(yaw) + sample.right.z * Math.sin(yaw);
    const dirLen = Math.hypot(dirX, dirY, dirZ) || 1;

    const fx = dirX / dirLen;
    const fy = dirY / dirLen;
    const fz = dirZ / dirLen;

    outPos.set(
      simState.x - fx * back,
      simState.y - fy * back + up,
      simState.z - fz * back
    );

    // Terrain height safety clamp: prevent camera from ever clipping into canyon cliffs
    let camS = Math.max(this.spline.sMin, simState.s - back);
    let camD = simState.d;
    if (typeof this.spline.worldToRiver === 'function') {
      const proj = this.spline.worldToRiver(outPos.x, outPos.z, simState.s);
      camS = proj.s;
      camD = proj.d;
    }
    const terrainH = this.spline.getTerrainHeightAt(camS, camD);
    if (outPos.y < terrainH + 2.5) {
      outPos.y = terrainH + 2.5;
    }

    const lookSample = this.spline.sampleAtS(Math.min(this.spline.sMax, simState.s + lookAhead));
    outLook.set(
      lookSample.pos.x + lookSample.right.x * (simState.d * 0.35),
      lookSample.pos.y + (mode === 'aerial' ? 0.4 : 0.9),
      lookSample.pos.z + lookSample.right.z * (simState.d * 0.35)
    );
  }

  _snapCameraToBoat(simState) {
    this._computeDesiredCamera(simState, this.camCurrentPos, this.camCurrentLook);
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentLook);
  }

  _updateCamera(dt, simState) {
    this._computeDesiredCamera(simState, this._camTargetPos, this._camTargetLook);
    const posLerp = 1 - Math.exp(-8.5 * dt);
    const lookLerp = 1 - Math.exp(-10.5 * dt);

    this.camCurrentPos.lerp(this._camTargetPos, posLerp);
    this.camCurrentLook.lerp(this._camTargetLook, lookLerp);

    // Re-enforce terrain height safety clamp after smoothing
    let camS = simState.s;
    let camD = simState.d;
    if (typeof this.spline.worldToRiver === 'function') {
      const proj = this.spline.worldToRiver(this.camCurrentPos.x, this.camCurrentPos.z, simState.s);
      camS = proj.s;
      camD = proj.d;
    }
    const minCamY = this.spline.getTerrainHeightAt(camS, camD) + 2.5;
    if (this.camCurrentPos.y < minCamY) {
      this.camCurrentPos.y = minCamY;
    }

    this.camera.position.copy(this.camCurrentPos);

    if (this.cameraShake > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake * 0.7;
      this.camera.position.z += (Math.random() - 0.5) * this.cameraShake;
      this.cameraShake *= Math.exp(-9 * dt);
    } else {
      this.cameraShake = 0;
    }

    this.camera.lookAt(this.camCurrentLook);

    // Dynamic speed & sprint FOV
    const speed = simState.speed || 0;
    const targetFov = 60 + clamp((speed - 8) * 0.45, 0, 7) + (simState.boostActive ? 8.0 : 0);
    const prevFov = this.camera.fov;
    const fovLerp = 1 - Math.exp(-7.5 * dt);
    const nextFov = prevFov + (targetFov - prevFov) * fovLerp;
    if (Math.abs(nextFov - prevFov) > 0.01) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }

  _processEvents(simState, dt) {
    const events = simState.events || [];
    const vehicleType = this.currentLevel?.vehicle || 'raft';

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev === 'hit') {
        this.audio.playImpact(0.85, vehicleType);
        this.cameraShake = Math.min(1.1, this.cameraShake + 0.65);
        this.vignetteTimer = 0.28;
        this.vignetteEl.classList.add('active');
        this.splashOverlayTimer = 0.45;
        this.fxOverlayEl?.classList.add('splashing');
        this._emitSplashSafe(simState, 18);
      } else if (ev === 'splash') {
        this.audio.playSplash(0.7);
        this.splashOverlayTimer = 0.45;
        this.fxOverlayEl?.classList.add('splashing');
        this._emitSplashSafe(simState, 14);
      } else if (ev === 'gate') {
        this.audio.playGate();
      } else if (ev === 'boost') {
        this.audio.playBoost();
      } else if (ev === 'paddle') {
        this.audio.playPaddle();
      } else if (ev === 'eskimoRoll') {
        this.audio.playSplash(0.85);
        this._emitSplashSafe(simState, 16);
      } else if (ev === 'rockslideWarn') {
        this.audio.playRockslide?.();
        this.cameraShake = Math.min(1.0, this.cameraShake + 0.35);
      } else if (ev === 'energyGain') {
        this.audio.playEnergyRefill?.();
        this.hud.showEnergyBonus?.(simState.energyGainAmount || 15);
      } else if (ev === 'chuteBoost') {
        this.audio.playChuteBoost?.();
      } else if (ev === 'finish') {
        if (this.appMode === 'finishing' || this.appMode === 'ended') continue;
        this.hud.update(dt, simState);
        const medalId = determineMedal(simState.effectiveTime, this.currentLevel.parTimes);
        this.pendingReward = awardFinishCoins(this.currentLevel, simState.effectiveTime, medalId);
        this.mapUI.refreshProgressUI();
        this.appMode = 'finishing';
        this.finishCoastTimer = 1.45;
        this.fxOverlayEl?.classList.remove('boosting', 'splashing');
        this.audio.playFinish();
        this.hud.showFinishBanner('🏁 ¡META!', 'Deslizando hacia el remanso...');
      } else if (ev === 'wreck') {
        this.hud.update(dt, simState);
        this.appMode = 'ended';
        this.fxOverlayEl?.classList.remove('boosting', 'splashing');
        this.audio.stopAmbience();
        this.audio.playWreck();
        this.hud.showShipwreckModal(simState);
      }
    }

    if (this.vignetteTimer > 0) {
      this.vignetteTimer -= dt;
      if (this.vignetteTimer <= 0) {
        this.vignetteEl.classList.remove('active');
      }
    }

    if (this.splashOverlayTimer > 0) {
      this.splashOverlayTimer -= dt;
      if (this.splashOverlayTimer <= 0) {
        this.fxOverlayEl?.classList.remove('splashing');
      }
    }

    if (this.appMode === 'running') {
      this.fxOverlayEl?.classList.toggle('boosting', Boolean(simState.boostActive));
    } else {
      this.fxOverlayEl?.classList.remove('boosting');
    }
  }

  _emitSplashSafe(simState, count = 14) {
    if (!this.particles || typeof this.particles.emitSplash !== 'function') return;
    this._tmpVec.set(simState.x, simState.y + 0.25, simState.z);
    try {
      this.particles.emitSplash(this._tmpVec, count);
    } catch {
      // Defensive guard
    }
  }

  _emitWakeSafe(simState) {
    if (!this.particles || typeof this.particles.emitWake !== 'function') return;
    if (simState.airborneHeight > 0.08 || (simState.speed || 0) < 2) return;

    const sample = this.spline.sampleAtS(simState.s);
    this._tmpVec.set(simState.x, simState.y + 0.08, simState.z);
    this._tmpVel.copy(sample.tangent).multiplyScalar(simState.speed || 8);
    const boostExtra = simState.boostActive ? 1.15 : 0;
    const wakeIntensity = Math.min(3.0, 0.4 + (simState.speed || 0) / 15 + (simState.rapidIntensity || 0) * 1.1 + boostExtra);
    try {
      this.particles.emitWake(this._tmpVec, this._tmpVel, wakeIntensity);
      if (simState.boostActive) {
        this._tmpVec.addScaledVector(sample.tangent, -0.75);
        if (typeof this.particles.emitBoostTrail === 'function') {
          this.particles.emitBoostTrail(this._tmpVec, this._tmpVel);
        } else if (typeof this.particles.emitSplash === 'function') {
          this.particles.emitSplash(this._tmpVec, 4, 4.5);
        }
      }
    } catch {
      // Defensive guard
    }
  }

  _animate(now) {
    requestAnimationFrame(this._animate);
    const dt = Math.min((now - this._lastFrameTime) / 1000, 0.05);
    this._lastFrameTime = now;

    if (this.appMode === 'map' || this.appMode === 'loading' || !this.physics) {
      return;
    }

    if (this.appMode === 'paused') {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.elapsedAnim += dt;
    const input = this._readInput();

    if (this.appMode === 'countdown') {
      this.countdownTimer -= dt;
      let stepLabel = '3';
      let subLabel = `${this.currentLevel?.river || 'Río'} • Clase ${this.currentLevel?.difficultyClass || ''}`;
      if (this.countdownTimer <= 0.45) {
        stepLabel = '¡REMAD!';
        subLabel = '¡Fuerza en el descenso!';
      } else if (this.countdownTimer <= 1.35) {
        stepLabel = '1';
      } else if (this.countdownTimer <= 2.25) {
        stepLabel = '2';
      }

      if (stepLabel !== this.lastCountdownStep) {
        this.lastCountdownStep = stepLabel;
        this.hud.showCountdown(stepLabel, subLabel);
        this.audio.playCountdown(stepLabel === '¡REMAD!');
        if (stepLabel === '¡REMAD!') {
          this.appMode = 'running';
          this.physics.start();
          this._countdownHideTimeout = setTimeout(() => {
            this._countdownHideTimeout = null;
            if (this.appMode === 'running') this.hud.hideCountdown();
          }, 550);
        }
      }
    }

    if (this.appMode === 'running') {
      this.physics.step(dt, input);
    } else if (this.appMode === 'finishing') {
      this.physics.step(dt, {});
      this.finishCoastTimer -= dt;
    }

    const simState = this.physics.getState();

    if (this.appMode === 'running') {
      this._processEvents(simState, dt);
      this._emitWakeSafe(simState);
      this.audio.updateRiver(simState.rapidIntensity || 0, simState.speed || 0, true);
    } else if (this.appMode === 'finishing') {
      this._emitWakeSafe(simState);
      const decay = clamp(this.finishCoastTimer / 1.45, 0, 1);
      this.audio.updateRiver((simState.rapidIntensity || 0) * decay, (simState.speed || 0) * decay, decay > 0.04);
      if (this.finishCoastTimer <= 0) {
        this.hud.hideFinishBanner?.();
        this.appMode = 'ended';
        this.audio.stopAmbience();
        this.hud.showVictoryModal(simState, this.pendingReward);
      }
    }

    // Update world animations & vehicle
    this._syncVehicleTransform(simState);
    if (this.vehicleMesh && typeof this.vehicleMesh.animate === 'function') {
      this.vehicleMesh.animate(dt, simState, this.appMode === 'running' ? input : {});
    }

    if (this.riverMeshHandle && typeof this.riverMeshHandle.update === 'function') {
      this.riverMeshHandle.update(this.elapsedAnim);
    }
    if (this.terrainHandle && typeof this.terrainHandle.update === 'function') {
      this.terrainHandle.update(this.elapsedAnim);
    }
    if (this.roadHandle && typeof this.roadHandle.update === 'function') {
      this.roadHandle.update(dt);
    }
    if (this.obstacleHandle && typeof this.obstacleHandle.update === 'function') {
      this.obstacleHandle.update(this.elapsedAnim, simState.passedGates, this.currentLevel, simState);
    }
    if (this.particles && typeof this.particles.update === 'function') {
      this.particles.update(dt);
    }

    this._updateCamera(dt, simState);

    if (this.envHandle && typeof this.envHandle.update === 'function') {
      this.envHandle.update(dt, this.camera.position);
    }

    if (this.appMode === 'running' || this.appMode === 'countdown' || this.appMode === 'finishing') {
      this.hud.update(dt, simState);
    }

    this.renderer.render(this.scene, this.camera);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new AiguesBravesApp();
});
