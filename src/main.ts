import * as THREE from 'three';
import { AudioEngine } from './game/AudioEngine';
import { AvatarRenderer } from './game/AvatarRenderer';
import { OceanRenderer } from './game/OceanRenderer';
import { PlayerController } from './game/PlayerController';
import { SHIP, getActiveShipDef } from './game/ShipLayout';
import { ShipRenderer } from './game/ShipRenderer';
import { SimEngine } from './game/SimEngine';
import { GameSettings, ShipId, SimEvent } from './game/types';
import { ViewmodelRenderer } from './game/ViewmodelRenderer';
import { NetManager } from './net/NetManager';
import { PeerProfile, RemotePlayerPose } from './net/NetTypes';
import { VoiceEngine } from './net/VoiceEngine';
import './styles.css';
import { HUD } from './ui/HUD';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 540);
scene.add(camera);

// Headlamp SpotLight mounted on camera (enabled when bought + toggled with [L])
const headlamp = new THREE.SpotLight(0xfff4c2, 6.5, 34, Math.PI / 4.2, 0.48, 1.15);
headlamp.position.set(0, 0.1, 0);
headlamp.target.position.set(0, -0.05, -1);
headlamp.visible = false;
camera.add(headlamp);
camera.add(headlamp.target);

const sim = new SimEngine();
const ocean = new OceanRenderer(scene);
const shipRenderer = new ShipRenderer(scene, sim.damageSlots, sim.portholes);
const avatars = new AvatarRenderer(scene);
const viewmodel = new ViewmodelRenderer(camera);
const audio = new AudioEngine();
const voice = new VoiceEngine();

let hud!: HUD;
let selectedShipId: ShipId = 'mercante';
let inLobby = false;
let latestRoster: PeerProfile[] = [];
const remotePoses = new Map<string, RemotePlayerPose>();
let worldSendAccum = 0;
let poseSendAccum = 0;
let elapsedTotal = 0;

let lastObservedPhase = sim.phase;
let lastObservedLeg = 0;

const applyShipSelection = (shipId: ShipId, phase: 'title' | 'playing' = 'title') => {
  selectedShipId = shipId;
  sim.reset(phase, shipId, false);
  ocean.setShipHull(getActiveShipDef());
  shipRenderer.rebuild(shipId, sim.damageSlots, sim.portholes);
  hud?.setSelectedShipUI(shipId);
};

const SETTINGS_KEY = 'sunkenship_settings_v05';
const defaultSettings: GameSettings = {
  volume: 0.7,
  sensitivity: 0.0022,
  quality: 'high',
  colorblind: false,
  soundCaptions: true,
};
let settings: GameSettings = { ...defaultSettings };
try {
  const raw = localStorage.getItem(SETTINGS_KEY);
  if (raw) settings = { ...defaultSettings, ...JSON.parse(raw) };
} catch {
  // ignore malformed localStorage
}

const applySettings = (next: Partial<GameSettings>) => {
  settings = { ...settings, ...next };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage limits
  }
  audio.setVolume(settings.volume);
  controller.sensitivity = settings.sensitivity;
  const maxDpr = settings.quality === 'high' ? 2 : settings.quality === 'medium' ? 1.35 : 1.0;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  ocean.setQuality(settings.quality);
  shipRenderer.setQuality(settings.quality);
  document.body.classList.toggle('colorblind', settings.colorblind);
};

const emitVisualEvent = (ev: SimEvent) => {
  audio.playEvent(ev);
  if (ev.message) hud.pushToast(ev.message, ev.severity || 'info');
  if (settings.soundCaptions) hud.pushSoundCaption(ev);
};

const handleShoveAttempt = () => {
  const p = sim.player;
  if (p.shoveCooldown > 0) return;
  p.shoveCooldown = 1.4;
  const fwd = controller.getForward();

  // In Solo, playfully nudge Coco the monkey!
  if (net.mode === 'solo') {
    if (sim.monkey.enabled && Math.hypot(sim.monkey.x - p.x, sim.monkey.z - p.z) < 2.6) {
      sim.monkey.slipTimer = 1.6;
      sim.emit({
        type: 'player_shove',
        message: '🐒 ¡Empujaste a Coco! ¡Se puso a rodar!',
        severity: 'info',
      });
    }
    return;
  }

  // In Co-op, shove the closest crewmate within 2.5m!
  let targetId = '';
  let bestDist = 2.5;
  for (const [peerId, pose] of remotePoses) {
    const d = Math.hypot(pose.x - p.x, pose.z - p.z);
    if (Math.abs(pose.y - p.y) < 1.35 && d < bestDist) {
      bestDist = d;
      targetId = peerId;
    }
  }
  if (!targetId) return;

  const byName = hud.getLocalCosmetics().name;
  const dirLen = Math.hypot(fwd.x, fwd.z) || 1;
  const dirX = fwd.x / dirLen;
  const dirZ = fwd.z / dirLen;
  if (net.mode === 'host') {
    net.sendReplyToPeer(targetId, {
      type: 'shoved',
      vx: dirX * 8.5,
      vy: 3.2,
      vz: dirZ * 8.5,
      byName,
    });
    sim.emit({ type: 'player_shove', message: '💥 ¡Empujón certero!', severity: 'good' });
  } else {
    net.sendActionToHost({ type: 'shovePeer', targetPeerId: targetId, dirX, dirZ, byName });
    audio.playEvent({ type: 'player_shove' });
  }
};

const handleThrowLifebuoy = () => {
  // In Solo (or if host himself is overboard), pressing [G] reels you right back onto stern!
  if (sim.player.inOcean) {
    sim.boardShipFromOcean();
    sim.lifebuoy.active = false;
    sim.emit({
      type: 'board_ship',
      message: '🛟 ¡Te izaste a bordo con el salvavidas!',
      severity: 'good',
    });
    return;
  }

  if (net.mode === 'client') {
    net.sendActionToHost({ type: 'throwLifebuoy' });
    return;
  }
  sim.throwLifebuoy();
  if (net.mode === 'host') {
    let rescued = 0;
    for (const [peerId, pose] of remotePoses) {
      if (pose.inOcean) {
        rescued += 1;
        net.sendReplyToPeer(peerId, {
          type: 'rescueReel',
          x: 0,
          y: SHIP.poopY + 0.05,
          z: SHIP.deckMaxZ - 1.1,
        });
      }
    }
    if (rescued > 0) {
      hud.pushToast(`🛟 ¡Rescataste a ${rescued} compañero(s) con el salvavidas!`, 'good');
    }
  }
};

const togglePause = () => {
  if (sim.phase === 'playing') {
    sim.phase = 'paused';
    controller.exitPointerLock();
  } else if (sim.phase === 'paused') {
    sim.phase = 'playing';
    controller.requestPointerLock();
  }
};

const controller = new PlayerController(
  sim,
  canvas,
  togglePause,
  () => {},
);

const net = new NetManager({
  onRosterChange: (roster) => {
    latestRoster = roster;
    sim.playerCount = roster.length;
    avatars.syncRoster(roster, net.selfId);
    if (net.mode !== 'solo') {
      hud.setLobbyState(inLobby, net.roomCode, net.mode === 'host', roster);
    }
  },
  onWorldState: (state) => {
    if (net.mode !== 'client') return;
    if (state.shipId && state.shipId !== selectedShipId) {
      applyShipSelection(state.shipId, state.phase === 'playing' ? 'playing' : 'title');
    }
    if (state.phase === 'port' && lastObservedPhase !== 'port') {
      controller.exitPointerLock();
    } else if (state.phase === 'playing' && (lastObservedPhase === 'port' || state.ship.legIndex !== lastObservedLeg)) {
      sim.player.x = state.shipId === 'chalupa' ? -0.75 : -0.9;
      sim.player.y = SHIP.deckY;
      sim.player.z = state.shipId === 'chalupa' ? 2.25 : 3.35;
      sim.player.vx = 0;
      sim.player.vy = 0;
      sim.player.vz = 0;
      sim.player.tarCharges = state.ship.upgrades.extraTar ? 6 : 3;
      sim.player.maxTarCharges = sim.player.tarCharges;
      sim.player.carrying = null;
      controller.requestPointerLock();
    }
    if (inLobby && state.phase === 'playing') {
      inLobby = false;
      hud.setLobbyState(false, net.roomCode, false, latestRoster);
      controller.requestPointerLock();
    }
    lastObservedPhase = state.phase;
    lastObservedLeg = state.ship.legIndex;
    sim.applyNetWorldState(state, 0.016);
  },
  onRemotePose: (peerId, pose) => {
    remotePoses.set(peerId, pose);
    avatars.setRemotePose(peerId, pose);
  },
  onClientAction: (peerId, action) => {
    if (net.mode !== 'host') return;
    if (action.type === 'throwLifebuoy') {
      handleThrowLifebuoy();
      return;
    }
    if (action.type === 'shovePeer') {
      if (action.targetPeerId === net.selfId || action.targetPeerId === 'local') {
        sim.applyShoveImpulse(action.dirX * 8.5, 3.2, action.dirZ * 8.5, action.byName);
      } else {
        net.sendReplyToPeer(action.targetPeerId, {
          type: 'shoved',
          vx: action.dirX * 8.5,
          vy: 3.2,
          vz: action.dirZ * 8.5,
          byName: action.byName,
        });
      }
      return;
    }
    const reply = sim.executeRemoteAction(action);
    if (reply) {
      net.sendReplyToPeer(peerId, reply);
    }
  },
  onHostReply: (reply) => {
    controller.applyHostReply(reply);
  },
  onRemoteEvents: (events) => {
    for (const ev of events) {
      emitVisualEvent(ev);
    }
  },
  onPeerStream: (peerId, stream) => {
    voice.attachRemoteStream(peerId, stream);
  },
  onPeerLeave: (peerId) => {
    remotePoses.delete(peerId);
    voice.removeRemoteStream(peerId);
  },
  onHostDisconnected: () => {
    hud.pushToast('⚠️ El Capitán cerró la sala.', 'danger');
    leaveToTitle();
  },
  onStartMatch: (shipId) => {
    audio.unlock();
    inLobby = false;
    sim.isCoop = true;
    applyShipSelection(shipId, 'playing');
    hud.setLobbyState(false, net.roomCode, false, latestRoster);
    controller.setNetworkCallbacks(
      true,
      (action) => net.sendActionToHost(action),
      handleToggleMic,
      handleThrowLifebuoy,
      handleShoveAttempt,
    );
    controller.requestPointerLock();
  },
  onShipSelect: (shipId) => {
    applyShipSelection(shipId, 'title');
    hud.pushToast(`Barco elegido: ${getActiveShipDef().name}`, 'info');
  },
  onError: (msg) => {
    hud.pushToast(msg, 'danger');
  },
});

const handleToggleMic = async () => {
  audio.unlock();
  if (!voice.micEnabled) {
    try {
      const stream = await voice.enableMic();
      if (stream) {
        await net.setLocalAudioStream(stream);
        hud.setMicUI(true, false);
        hud.pushToast('🎙️ Voz de proximidad activada ([M] mutear).', 'good');
      } else {
        hud.pushToast('No se encontró micrófono disponible.', 'warn');
      }
    } catch {
      hud.pushToast('Permiso de micrófono denegado.', 'warn');
    }
  } else {
    const muted = voice.toggleMute();
    net.updateLocalMicState(!muted);
    hud.setMicUI(true, muted);
    hud.pushToast(muted ? '🔇 Micro silenciado' : '🎙️ Micro activo', 'info');
  }
};

const leaveToTitle = async () => {
  inLobby = false;
  await net.leave();
  remotePoses.clear();
  avatars.clear();
  sim.isCoop = false;
  sim.playerCount = 1;
  controller.setNetworkCallbacks(false, null, handleToggleMic, handleThrowLifebuoy, handleShoveAttempt);
  controller.exitPointerLock();
  applyShipSelection(selectedShipId, 'title');
  hud.setLobbyState(false, '', false, latestRoster);
};

const startSoloRun = () => {
  audio.unlock();
  inLobby = false;
  sim.isCoop = false;
  sim.playerCount = 1;
  controller.setNetworkCallbacks(false, null, handleToggleMic, handleThrowLifebuoy, handleShoveAttempt);
  applyShipSelection(selectedShipId, 'playing');
  controller.requestPointerLock();
};

const startCoopMatchAsHost = () => {
  audio.unlock();
  inLobby = false;
  sim.isCoop = true;
  sim.playerCount = net.getPlayerCount();
  controller.setNetworkCallbacks(false, null, handleToggleMic, handleThrowLifebuoy, handleShoveAttempt);
  applyShipSelection(selectedShipId, 'playing');
  hud.setLobbyState(false, net.roomCode, true, latestRoster);
  net.broadcastStartMatch(selectedShipId);
  net.broadcastWorldState(sim.getNetWorldState());
  controller.requestPointerLock();
};

const handleRestart = () => {
  if (net.mode === 'client') return;
  if (net.mode === 'host') startCoopMatchAsHost();
  else startSoloRun();
};

hud = new HUD(hudRoot, {
  onSelectShip: (shipId) => {
    if (net.mode === 'client') return;
    applyShipSelection(shipId, 'title');
    if (net.mode === 'host') {
      net.broadcastShipSelect(shipId);
    }
  },
  onToggleMonkey: (enabled) => {
    sim.monkeyEnabledSetting = enabled;
    sim.monkey.enabled = enabled && !sim.isCoop;
  },
  onBuyUpgrade: (upgradeId) => {
    if (net.mode === 'client') {
      net.sendActionToHost({ type: 'buyUpgrade', upgradeId });
    } else {
      sim.buyUpgrade(upgradeId);
    }
  },
  onLaunchNextLeg: () => {
    if (net.mode === 'client') return;
    sim.launchNextLeg();
    controller.requestPointerLock();
  },
  onStartSolo: startSoloRun,
  onCreateRoom: async (name, color, hat, mustache) => {
    audio.unlock();
    try {
      const code = await net.createRoom(name, color, hat, mustache);
      inLobby = true;
      sim.isCoop = true;
      hud.setLobbyState(true, code, true, net.getRoster());
      hud.pushToast(`Sala ${code} creada. ¡Comparte el link!`, 'good');
    } catch {
      hud.pushToast('No se pudo crear la sala P2P.', 'danger');
    }
  },
  onJoinRoom: async (rawCode, name, color, hat, mustache) => {
    audio.unlock();
    try {
      const code = await net.joinRoomByCode(rawCode, name, color, hat, mustache);
      inLobby = true;
      sim.isCoop = true;
      controller.setNetworkCallbacks(
        true,
        (action) => net.sendActionToHost(action),
        handleToggleMic,
        handleThrowLifebuoy,
        handleShoveAttempt,
      );
      hud.setLobbyState(true, code, false, net.getRoster());
      hud.pushToast(`Conectando a la sala ${code}...`, 'info');
    } catch {
      hud.pushToast('Escribe un código de sala válido.', 'warn');
    }
  },
  onStartCoopMatch: startCoopMatchAsHost,
  onLeaveRoom: () => {
    leaveToTitle();
  },
  onCopyLink: () => {
    const url = net.getShareUrl();
    navigator.clipboard?.writeText(url).catch(() => {});
    hud.pushToast(`📋 Link copiado: ?sala=${net.roomCode}`, 'good');
  },
  onToggleMic: handleToggleMic,
  onResume: () => {
    audio.unlock();
    sim.phase = 'playing';
    controller.requestPointerLock();
  },
  onRestart: handleRestart,
  onVolumeChange: (v) => audio.setVolume(v),
  onSensChange: (v) => {
    controller.sensitivity = v;
  },
  onSettingsChange: applySettings,
});

hud.applySettingsUI(settings);
applySettings(settings);
controller.setNetworkCallbacks(false, null, handleToggleMic, handleThrowLifebuoy, handleShoveAttempt);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastTime = performance.now();
let titleAngle = 0.72;

function animate(now: number): void {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  elapsedTotal += dt;

  // 1. Local input & player movement
  controller.update(dt);

  // 2. Authoritative simulation (Solo & Host) vs smooth local oxygen (Client)
  if (net.mode === 'client') {
    sim.updateClientOxygen(dt);
    const localEvents = sim.drainEvents();
    for (const ev of localEvents) {
      emitVisualEvent(ev);
    }
  } else {
    if (net.mode === 'host' && sim.phase === 'playing') {
      let steerSum = 0;
      let trimSum = 0;
      for (const pose of remotePoses.values()) {
        if (pose.isSteering) steerSum += pose.steerInput;
        if (pose.isTrimmingSail) trimSum += pose.trimInput;
      }
      sim.applyRemoteCrewInputs(steerSum, trimSum, dt);
    }

    sim.update(dt);
    if (sim.phase === 'port' && lastObservedPhase !== 'port') {
      controller.exitPointerLock();
    }
    lastObservedPhase = sim.phase;
    lastObservedLeg = sim.ship.legIndex;
    const events = sim.drainEvents();
    if (events.length > 0) {
      for (const ev of events) {
        emitVisualEvent(ev);
      }
      if (net.mode === 'host') {
        net.broadcastEvents(events);
      }
    }
  }

  // 3. Network sync ticks (WorldState @ 15 Hz, PlayerPose @ 20 Hz)
  if (net.mode !== 'solo') {
    poseSendAccum += dt;
    if (poseSendAccum >= 1 / 20) {
      poseSendAccum = 0;
      net.sendPose(controller.getLocalPose(voice.getLocalSpeakingLevel()));
    }

    if (net.mode === 'host') {
      worldSendAccum += dt;
      if (worldSendAccum >= 1 / 15) {
        worldSendAccum = 0;
        net.broadcastWorldState(sim.getNetWorldState());
      }
    }
  }

  // 4. Audio ambience & 3D spatial voice chat
  audio.updateAmbience(sim.ship.weatherIntensity, sim.player.submergedCamera, sim.phase === 'playing');
  if (net.mode !== 'solo') {
    voice.updateSpatial(
      controller.getEyePosition(),
      controller.getForward(),
      sim.player.submergedCamera,
      sim.ship.hatchOpen,
      sim.ship.bulkheadOpen,
      remotePoses,
      elapsedTotal,
    );
  }

  // 5. Update 3D world & crew avatars
  ocean.update(dt, sim.ship, sim.reefs, sim.phase === 'title', sim.fogBank, sim.player.spyglassZoom);
  shipRenderer.update(
    dt,
    sim.ship,
    sim.damageSlots,
    sim.portholes,
    sim.cargo,
    sim.props,
    sim.diveGull,
    sim.rogueWave,
    sim.rats,
    sim.tentacle,
    sim.fires,
    sim.monkey,
    sim.tarPuddles,
    sim.swordfish,
    sim.boltPop,
    sim.crab,
    sim.whale,
    sim.pirateShip,
    sim.projectiles,
    sim.lifebuoy,
    sim.phase,
    controller.currentTarget,
  );
  avatars.update(dt, (peerId) => voice.getPeerSpeakingLevel(peerId), latestRoster);

  // Camera headlamp toggle
  headlamp.visible = sim.phase === 'playing' && sim.ship.upgrades.headlamp && sim.player.headlampOn;

  // 6. Camera placement
  if (sim.phase === 'title') {
    titleAngle += dt * 0.16;
    const radius = 15.8;
    camera.position.set(
      Math.sin(titleAngle) * radius,
      7.4 + Math.sin(titleAngle * 2.0) * 0.55,
      Math.cos(titleAngle) * radius - 0.5,
    );
    camera.lookAt(0, 3.6, -0.8);
    viewmodel.update(sim.player, 0, 'none', false);
  } else {
    const p = sim.player;
    const shake = sim.ship.cameraShake * 0.16;
    const sx = (Math.random() - 0.5) * shake;
    const sy = (Math.random() - 0.5) * shake;
    const bob = Math.sin(p.walkPhase * 2) * 0.032 * p.speedNorm;
    const ragFactor = Math.min(1, p.ragdollTimer / 1.15);
    const ragDrop = Math.sin(ragFactor * Math.PI) * 0.42;
    const ragRoll = ragFactor > 0.01 ? Math.sin(elapsedTotal * 14) * ragFactor * 0.55 : 0;

    camera.position.set(p.x + sx, p.y + SHIP.playerEyeHeight + bob + sy - ragDrop, p.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = p.yaw;
    camera.rotation.x = p.pitch + ragFactor * 0.14;
    camera.rotation.z = sim.ship.shipRoll * 0.28 + ragRoll;

    const targetFov = p.spyglassZoom ? 32 : 72;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 10);
      camera.updateProjectionMatrix();
    }

    viewmodel.update(
      p,
      controller.actionPulse,
      controller.actionPulseKind,
      sim.phase === 'playing' && !p.spyglassZoom,
      sim.ship.upgrades.nailGun,
      sim.ship.upgrades.xlBucket,
    );
  }

  hud.update(sim.getSnapshot(), controller.currentTarget, controller.pointerLocked);
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
