import { ClientActionMsg, HostReplyMsg, RemotePlayerPose } from '../net/NetTypes';
import {
  BOARDING_LADDERS,
  SHIP,
  STATIONS,
  getCompartmentAt,
  getRailingTopY,
  getShroudPoint,
  getStation,
  getSupportFloorY,
  getWaterSurfaceY,
  hasLineOfSight,
  isInRect,
  isInsideShipFootprint,
  resolvePlayerHorizontal,
} from './ShipLayout';
import { SimEngine } from './SimEngine';
import { BoardingLadderId, InteractTarget, ToolId, Vec3 } from './types';

const TOOL_ORDER: ToolId[] = ['hammer', 'crowbar', 'tar', 'bucket'];

export class PlayerController {
  private sim: SimEngine;
  private keys = new Set<string>();
  public pointerLocked = false;
  public sensitivity = 0.0022;
  public currentTarget: InteractTarget | null = null;
  public actionPulse = 0;
  public actionPulseKind: 'swing' | 'pry' | 'spread' | 'bucket' | 'none' = 'none';
  private shroudT = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private ladderRegrabCooldown = 0;

  private onPauseToggle: () => void;
  private onPointerLockChange: (locked: boolean) => void;
  private onRemoteAction: ((action: ClientActionMsg) => void) | null = null;
  private onToggleMute: (() => void) | null = null;
  private onThrowLifebuoy: (() => void) | null = null;
  private onShoveAttempt: (() => void) | null = null;
  private isClientMode = false;
  private domEl: HTMLElement;
  private lastSteerInput = 0;
  private lastTrimInput = 0;

  constructor(
    sim: SimEngine,
    domEl: HTMLElement,
    onPauseToggle: () => void,
    onPointerLockChange: (locked: boolean) => void,
  ) {
    this.sim = sim;
    this.domEl = domEl;
    this.onPauseToggle = onPauseToggle;
    this.onPointerLockChange = onPointerLockChange;
    this.bindEvents();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('contextmenu', this.handleContextMenu);
    document.addEventListener('pointerlockchange', this.handlePointerLock);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    document.removeEventListener('pointerlockchange', this.handlePointerLock);
  }

  requestPointerLock(): void {
    try {
      const result = this.domEl.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => {});
      }
    } catch {
      // Ignore pointer lock rejection on restricted frames
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }

  private handlePointerLock = (): void => {
    this.pointerLocked = document.pointerLockElement === this.domEl;
    this.onPointerLockChange(this.pointerLocked);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.sim.phase === 'playing') e.preventDefault();
  };

  setNetworkCallbacks(
    isClient: boolean,
    onRemoteAction: ((action: ClientActionMsg) => void) | null,
    onToggleMute: (() => void) | null,
    onThrowLifebuoy: (() => void) | null = null,
    onShoveAttempt: (() => void) | null = null,
  ): void {
    this.isClientMode = isClient;
    this.onRemoteAction = onRemoteAction;
    this.onToggleMute = onToggleMute;
    this.onThrowLifebuoy = onThrowLifebuoy;
    this.onShoveAttempt = onShoveAttempt;
  }

  applyHostReply(reply: HostReplyMsg): void {
    const p = this.sim.player;
    if (reply.type === 'grantCarry') {
      p.carrying = { kind: reply.kind, cargoId: reply.cargoId };
    } else if (reply.type === 'consumeCarry') {
      p.carrying = null;
    } else if (reply.type === 'setTar') {
      p.tarCharges = reply.charges;
      p.activeTool = 'tar';
    } else if (reply.type === 'setBucket') {
      p.bucketFull = reply.full;
    } else if (reply.type === 'setCoal') {
      p.carryingCoal = reply.hasCoal;
    } else if (reply.type === 'rescueReel') {
      p.x = reply.x;
      p.y = reply.y;
      p.z = reply.z;
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.inOcean = false;
      p.onBoardingLadder = null;
      this.sim.emit({
        type: 'board_ship',
        message: '🛟 ¡Un compañero te rescató con el salvavidas!',
        severity: 'good',
      });
    } else if (reply.type === 'shoved') {
      this.sim.applyShoveImpulse(reply.vx, reply.vy, reply.vz, reply.byName);
    } else if (reply.type === 'pushback') {
      p.vx += reply.vx;
      p.vy += reply.vy;
      this.sim.ship.cameraShake = Math.max(this.sim.ship.cameraShake, reply.shake);
      this.sim.ship.splashFlash = Math.max(this.sim.ship.splashFlash, reply.splash);
    }
  }

  getLocalPose(speakingLevel: number): RemotePlayerPose {
    const p = this.sim.player;
    let carryColor = 0xf1c40f;
    if (p.carrying?.kind === 'cargo' && p.carrying.cargoId) {
      const c = this.sim.cargo.find((x) => x.id === p.carrying!.cargoId);
      if (c) carryColor = c.color;
    }
    return {
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      pitch: p.pitch,
      tool: p.activeTool,
      carryKind: p.carrying?.kind || null,
      carryColor,
      bucketFull: p.bucketFull,
      actionPulse: this.actionPulse,
      submerged: p.submergedCamera,
      inOcean: p.inOcean,
      climbing: p.onHatchLadder || p.onBoardingLadder !== null || p.onShroudSide !== 0,
      speaking: speakingLevel,
      steerInput: this.lastSteerInput,
      trimInput: this.lastTrimInput,
      isSteering: p.isSteering,
      isTrimmingSail: p.isTrimmingSail,
      emote: p.activeEmote,
      emoteTimer: p.emoteTimer,
      ragdoll: Math.min(1, p.ragdollTimer / 1.2),
    };
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat && ['KeyE', 'KeyF', 'KeyQ', 'KeyM', 'KeyV', 'KeyX', 'KeyH', 'KeyB', 'KeyL', 'KeyT', 'KeyG', 'Space', 'KeyP', 'Escape'].includes(e.code)) {
      return;
    }
    this.keys.add(e.code);

    if (e.code === 'KeyM') {
      this.onToggleMute?.();
      return;
    }

    if (e.code === 'KeyG' && this.sim.phase === 'playing') {
      this.onThrowLifebuoy?.();
      return;
    }

    if (e.code === 'KeyV' && this.sim.phase === 'playing') {
      this.onShoveAttempt?.();
      this.pulse('swing');
      return;
    }

    if (e.code === 'KeyX' && this.sim.phase === 'playing') {
      this.sim.triggerEmote();
      return;
    }

    if (e.code === 'KeyH' && this.sim.phase === 'playing') {
      if (this.isClientMode && this.onRemoteAction) {
        this.onRemoteAction({ type: 'honkHorn' });
      } else {
        this.sim.honkShipHorn();
      }
      return;
    }

    if (e.code === 'KeyB' && this.sim.phase === 'playing') {
      const p = this.sim.player;
      if (p.isSteering) {
        this.sim.emit({
          type: 'cant_act',
          message: 'El timonel no puede usar prismáticos: ¡ata el timón [F] o que otro vigile!',
        });
      } else if (p.carrying) {
        this.sim.emit({ type: 'cant_act', message: 'Suelta lo que llevas [Q] para usar los prismáticos.' });
      } else {
        p.spyglassZoom = !p.spyglassZoom;
      }
      return;
    }

    if (e.code === 'KeyL' && this.sim.phase === 'playing') {
      if (this.sim.ship.upgrades.headlamp) {
        this.sim.player.headlampOn = !this.sim.player.headlampOn;
        this.sim.emit({
          type: 'headlamp_toggle',
          message: this.sim.player.headlampOn ? '🔦 Linterna encendida' : '🔦 Linterna apagada',
          severity: 'info',
        });
      } else {
        this.sim.emit({
          type: 'cant_act',
          message: 'Compra la Linterna Frontal en el Puerto.',
        });
      }
      return;
    }

    if (e.code === 'KeyT' && this.sim.phase === 'playing') {
      if (this.sim.isCoop) {
        this.sim.emit({ type: 'cant_act', message: 'Coco el Mono solo viaja en modo Solo.' });
      } else if (!this.sim.monkey.enabled) {
        this.sim.emit({ type: 'cant_act', message: 'Activa a Coco el Mono en el menú principal.' });
      } else {
        const tgt = this.currentTarget;
        if (tgt?.kind === 'damage' || tgt?.id === 'plank_rack_deck' || tgt?.id === 'plank_rack_hold') {
          this.sim.pingMonkey('bring_plank');
        } else if (tgt?.kind === 'water' || tgt?.id === 'bilge_pump') {
          this.sim.pingMonkey('bail_water');
        } else if (tgt?.id === 'helm') {
          this.sim.pingMonkey('watch_helm');
        } else {
          this.sim.pingMonkey();
        }
      }
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.sim.phase === 'playing' && e.code === 'Escape') {
        if (this.sim.player.isSteering) {
          this.sim.player.isSteering = false;
          return;
        }
        if (this.sim.player.isTrimmingSail) {
          this.sim.player.isTrimmingSail = false;
          return;
        }
        if (this.sim.player.onShroudSide !== 0) {
          this.sim.player.onShroudSide = 0;
          return;
        }
        if (this.sim.player.onHatchLadder) {
          this.sim.player.onHatchLadder = false;
          return;
        }
        if (this.sim.player.onBoardingLadder) {
          this.sim.player.onBoardingLadder = null;
          this.sim.player.inOcean = true;
          return;
        }
      }
      if (this.sim.phase === 'playing' || this.sim.phase === 'paused') {
        this.onPauseToggle();
      }
      return;
    }

    if (this.sim.phase !== 'playing') return;

    if (e.code === 'Digit1') this.sim.setTool('hammer');
    else if (e.code === 'Digit2') this.sim.setTool('crowbar');
    else if (e.code === 'Digit3') this.sim.setTool('tar');
    else if (e.code === 'Digit4') this.sim.setTool('bucket');
    else if (e.code === 'KeyE') this.triggerInteractKey();
    else if (e.code === 'KeyF') {
      if (this.sim.player.isSteering) {
        if (this.isClientMode && this.onRemoteAction) {
          this.onRemoteAction({ type: 'tieHelmRope' });
          this.sim.player.isSteering = false;
        } else {
          this.sim.tieHelmRope();
        }
      } else if (this.sim.player.isTrimmingSail) {
        this.sim.repairSailFromRigging();
      }
    } else if (e.code === 'KeyQ') {
      const carried = this.sim.player.carrying;
      if (this.isClientMode && this.onRemoteAction && carried) {
        const p = this.sim.player;
        this.onRemoteAction({
          type: 'dropOrThrowCarry',
          carrying: carried.kind,
          cargoId: carried.cargoId,
          pos: { x: p.x, y: p.y, z: p.z },
          yaw: p.yaw,
          forward: this.getForward(),
          isThrow: false,
        });
      } else {
        this.sim.dropOrThrowCarry(this.getForward(), false);
      }
    } else if (e.code === 'Space') {
      const p = this.sim.player;
      if (p.isSteering) {
        p.isSteering = false;
      } else if (p.isTrimmingSail) {
        p.isTrimmingSail = false;
      } else if (p.onHatchLadder) {
        p.onHatchLadder = false;
        p.vy = 5.4;
        p.vz = 2.0;
        this.ladderRegrabCooldown = 0.45;
      } else if (p.onBoardingLadder) {
        const ladder = BOARDING_LADDERS[p.onBoardingLadder];
        p.onBoardingLadder = null;
        p.vy = 5.0;
        if (p.y > ladder.topY - 0.45) {
          // Hop cleanly onto the deck/railing if near the top!
          p.x = ladder.dismountX;
          p.z = ladder.dismountZ;
        } else {
          // Push slightly away from hull toward the sea
          if (ladder.id === 'stern') p.vz = 2.6;
          else p.vx = (ladder.id === 'port' ? -1 : 1) * 2.6;
          p.inOcean = p.y < 0.72;
        }
        this.ladderRegrabCooldown = 0.45;
      } else if (p.onShroudSide !== 0) {
        const side = p.onShroudSide;
        p.onShroudSide = 0;
        p.vy = 5.4;
        p.vx = -side * 2.2;
        this.ladderRegrabCooldown = 0.45;
      } else if (p.inOcean) {
        this.tryBoardFromOcean();
      } else {
        this.jumpBufferTimer = 0.14;
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.pointerLocked || this.sim.phase !== 'playing') return;
    const p = this.sim.player;
    const mult = p.spyglassZoom ? 0.38 : 1.0;
    p.yaw -= e.movementX * this.sensitivity * mult;
    p.pitch -= e.movementY * this.sensitivity * mult;
    const pitchLimit = Math.PI * 0.44;
    p.pitch = Math.max(-pitchLimit, Math.min(pitchLimit, p.pitch));
    if (p.isSteering) {
      p.yaw = Math.max(-1.05, Math.min(1.05, p.yaw));
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.sim.phase !== 'playing' || this.sim.player.carrying) return;
    const idx = TOOL_ORDER.indexOf(this.sim.player.activeTool);
    const dir = e.deltaY > 0 ? 1 : -1;
    const next = (idx + dir + TOOL_ORDER.length) % TOOL_ORDER.length;
    this.sim.setTool(TOOL_ORDER[next]);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.sim.phase !== 'playing') return;
    if (!this.pointerLocked) {
      if (e.target === this.domEl) {
        this.requestPointerLock();
      }
      return;
    }

    if (e.button === 0) {
      this.triggerToolClick();
    } else if (e.button === 2) {
      const p = this.sim.player;
      if (p.carrying) {
        const carried = p.carrying;
        if (this.isClientMode && this.onRemoteAction) {
          this.onRemoteAction({
            type: 'dropOrThrowCarry',
            carrying: carried.kind,
            cargoId: carried.cargoId,
            pos: { x: p.x, y: p.y, z: p.z },
            yaw: p.yaw,
            forward: this.getForward(),
            isThrow: true,
          });
        } else {
          this.sim.dropOrThrowCarry(this.getForward(), true);
        }
        if (p.y > 5.0) {
          if (this.isClientMode && this.onRemoteAction) this.onRemoteAction({ type: 'scareDiveGull' });
          else this.sim.scareDiveGull();
        }
        this.pulse('swing');
      } else if (p.activeTool === 'bucket' && p.bucketFull) {
        if (this.isClientMode && this.onRemoteAction) this.onRemoteAction({ type: 'emptyBucket' });
        else this.sim.emptyBucket();
        this.pulse('bucket');
      } else if (
        p.activeTool === 'tar' &&
        !this.currentTarget &&
        p.tarCharges > 0 &&
        !p.inOcean &&
        isInsideShipFootprint(p.x, p.z)
      ) {
        const fwd = this.getForward();
        const px = p.x + fwd.x * 1.05;
        const pz = p.z + fwd.z * 1.05;
        p.tarCharges = Math.max(0, p.tarCharges - 1);
        if (this.isClientMode && this.onRemoteAction) {
          this.onRemoteAction({ type: 'spillTar', x: px, y: p.y, z: pz });
        } else {
          this.sim.spillTarPuddle(px, p.y, pz);
        }
        this.pulse('spread');
      } else if (p.y >= SHIP.crowsNestY - 0.65) {
        p.spyglassZoom = true;
      }
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) {
      this.sim.player.spyglassZoom = false;
    }
  };

  private pulse(kind: 'swing' | 'pry' | 'spread' | 'bucket'): void {
    this.actionPulse = 1.0;
    this.actionPulseKind = kind;
  }

  getEyePosition(): Vec3 {
    const p = this.sim.player;
    return {
      x: p.x,
      y: p.y + SHIP.playerEyeHeight,
      z: p.z,
    };
  }

  getForward(): Vec3 {
    const p = this.sim.player;
    const cosP = Math.cos(p.pitch);
    return {
      x: -Math.sin(p.yaw) * cosP,
      y: Math.sin(p.pitch),
      z: -Math.cos(p.yaw) * cosP,
    };
  }

  private findNearbyBoardingLadder(x: number, z: number): BoardingLadderId | null {
    for (const ladder of Object.values(BOARDING_LADDERS)) {
      if (Math.hypot(x - ladder.ladderX, z - ladder.ladderZ) <= 1.75) {
        return ladder.id;
      }
    }
    return null;
  }

  private tryBoardFromOcean(): boolean {
    const p = this.sim.player;
    if (!p.inOcean) return false;
    const ladderId = this.findNearbyBoardingLadder(p.x, p.z);
    if (!ladderId) return false;
    p.onBoardingLadder = ladderId;
    p.inOcean = false;
    p.y = Math.max(-0.25, p.y);
    return true;
  }

  triggerToolClick(): void {
    const p = this.sim.player;
    const s = this.sim.ship;
    if (p.isSteering) {
      p.isSteering = false;
      return;
    }
    if (p.isTrimmingSail) {
      p.isTrimmingSail = false;
      return;
    }

    if (p.activeTool === 'bucket' && !p.carrying) {
      const canScoopHere = SHIP.hasHold ? p.y < SHIP.deckY - 0.55 : true;
      if (!p.bucketFull && canScoopHere && !p.inOcean) {
        const comp = getCompartmentAt(p.z);
        const level = comp === 'hold_bow' ? s.waterBow : s.waterStern;
        if (level > 0.025) {
          if (this.isClientMode && this.onRemoteAction) this.onRemoteAction({ type: 'scoopWater', z: p.z });
          else this.sim.scoopWater();
          this.pulse('bucket');
          return;
        }
      } else if (p.bucketFull && p.y >= SHIP.deckY - 0.35 && this.currentTarget?.kind !== 'fire') {
        if (this.isClientMode && this.onRemoteAction) this.onRemoteAction({ type: 'emptyBucket' });
        else this.sim.emptyBucket();
        this.pulse('bucket');
        return;
      }
      if (this.currentTarget?.kind !== 'fire') {
        this.pulse('bucket');
        return;
      }
    }

    this.interactWithTarget(this.currentTarget, false);
  }

  triggerInteractKey(): void {
    const p = this.sim.player;
    if (p.isSteering) {
      p.isSteering = false;
      return;
    }
    if (p.isTrimmingSail) {
      p.isTrimmingSail = false;
      return;
    }
    if (p.onShroudSide !== 0) {
      p.onShroudSide = 0;
      return;
    }
    if (p.onHatchLadder) {
      p.onHatchLadder = false;
      return;
    }
    if (p.onBoardingLadder) {
      p.onBoardingLadder = null;
      p.inOcean = true;
      return;
    }
    if (p.inOcean) {
      this.tryBoardFromOcean();
      return;
    }

    // Climb down shrouds from crow's nest edge
    if (
      p.y >= SHIP.crowsNestY - 0.65 &&
      Math.abs(p.x) > 0.5 &&
      Math.abs(p.z - SHIP.mastZ) < 0.85
    ) {
      p.onShroudSide = p.x < 0 ? -1 : 1;
      this.shroudT = 0.94;
      return;
    }

    this.interactWithTarget(this.currentTarget, true);
  }

  private interactWithTarget(t: InteractTarget | null, isEKey: boolean): void {
    const p = this.sim.player;
    if (!t) {
      this.pulse(
        p.activeTool === 'crowbar'
          ? 'pry'
          : p.activeTool === 'tar'
            ? 'spread'
            : p.activeTool === 'bucket'
              ? 'bucket'
              : 'swing',
      );
      return;
    }

    if (t.kind === 'damage') {
      if (this.isClientMode && this.onRemoteAction) {
        this.onRemoteAction({
          type: 'interactDamage',
          slotId: t.id,
          activeTool: p.activeTool,
          carrying: p.carrying?.kind || null,
          tarCharges: p.tarCharges,
        });
        this.pulse(p.activeTool === 'crowbar' ? 'pry' : p.activeTool === 'tar' ? 'spread' : 'swing');
      } else {
        const ok = this.sim.interactDamage(t.id);
        if (ok) {
          if (p.activeTool === 'crowbar') this.pulse('pry');
          else if (p.activeTool === 'tar') this.pulse('spread');
          else this.pulse('swing');
        }
      }
    } else if (t.kind === 'porthole') {
      if (this.isClientMode && this.onRemoteAction) {
        this.onRemoteAction({
          type: 'interactPorthole',
          portholeId: t.id,
          activeTool: p.activeTool,
          carrying: p.carrying?.kind || null,
          tarCharges: p.tarCharges,
        });
        this.pulse(p.activeTool === 'tar' ? 'spread' : 'swing');
      } else {
        const ok = this.sim.interactPorthole(t.id);
        if (ok) {
          if (p.activeTool === 'tar') this.pulse('spread');
          else this.pulse('swing');
        }
      }
    } else if (t.kind === 'station') {
      if (t.id === 'lifebuoy_rack') {
        this.onThrowLifebuoy?.();
        this.pulse('swing');
        return;
      }
      if (t.id === 'shroud_port' || t.id === 'shroud_starboard') {
        if (p.carrying) {
          this.sim.emit({ type: 'cant_act', message: 'Suelta lo que llevas [Q] antes de trepar.' });
          return;
        }
        p.onShroudSide = t.id === 'shroud_port' ? -1 : 1;
        this.shroudT = p.y >= SHIP.crowsNestY - 0.8 ? 0.94 : 0.06;
        return;
      }
      if (t.id === 'hatch_ladder') {
        if (!this.sim.ship.hatchOpen) {
          if (this.isClientMode && this.onRemoteAction) {
            this.onRemoteAction({ type: 'interactStation', stationId: 'bow_hatch', activeTool: p.activeTool, carrying: p.carrying?.kind || null });
          } else {
            this.sim.interactStation('bow_hatch');
          }
          return;
        }
        p.onHatchLadder = true;
        return;
      }
      if (!isEKey && (t.id === 'bulkhead_door' || t.id === 'bow_hatch')) {
        this.pulse('swing');
        return;
      }
      if (this.isClientMode && this.onRemoteAction && t.id !== 'helm' && t.id !== 'sail') {
        this.onRemoteAction({
          type: 'interactStation',
          stationId: t.id,
          activeTool: p.activeTool,
          carrying: p.carrying?.kind || null,
          cargoId: p.carrying?.cargoId,
        });
      } else {
        this.sim.interactStation(t.id);
      }
      this.pulse(t.id === 'crows_nest_sail' ? 'spread' : 'swing');
    } else if (t.kind === 'prop') {
      if (this.isClientMode && this.onRemoteAction) {
        this.onRemoteAction({ type: 'pickupProp', propId: t.id, carrying: p.carrying?.kind || null });
      } else {
        this.sim.pickupProp(t.id);
      }
      this.pulse('swing');
    } else if (t.kind === 'cargo') {
      if (this.isClientMode && this.onRemoteAction) {
        this.onRemoteAction({ type: 'pickupCargo', cargoId: t.id, carrying: p.carrying?.kind || null });
      } else {
        this.sim.pickupCargo(t.id);
      }
      this.pulse('swing');
    } else if (t.kind === 'water') {
      if (this.isClientMode && this.onRemoteAction) this.onRemoteAction({ type: 'scoopWater', z: p.z });
      else this.sim.scoopWater();
      this.pulse('bucket');
    } else if (t.kind === 'rail') {
      if (this.isClientMode && this.onRemoteAction) this.onRemoteAction({ type: 'emptyBucket' });
      else this.sim.emptyBucket();
      this.pulse('bucket');
    } else if (t.kind === 'rat') {
      if (this.isClientMode && this.onRemoteAction) this.onRemoteAction({ type: 'hitRat', ratId: t.id });
      else this.sim.hitRat(t.id);
      this.pulse('swing');
    } else if (t.kind === 'tentacle') {
      if (this.isClientMode && this.onRemoteAction) this.onRemoteAction({ type: 'hitTentacle' });
      else this.sim.hitTentacle();
      this.pulse('swing');
    } else if (t.kind === 'fire') {
      const useBucket = p.activeTool === 'bucket' && p.bucketFull;
      if (this.isClientMode && this.onRemoteAction) {
        this.onRemoteAction({ type: 'extinguishFire', fireId: t.id, useBucket });
      } else {
        this.sim.extinguishFire(t.id, useBucket);
      }
      this.pulse(useBucket ? 'bucket' : 'swing');
    } else if (t.kind === 'swordfish') {
      if (this.isClientMode && this.onRemoteAction) this.onRemoteAction({ type: 'hitSwordfish' });
      else this.sim.hitSwordfish();
      this.pulse('swing');
    } else if (t.kind === 'bolt') {
      if (this.isClientMode && this.onRemoteAction) this.onRemoteAction({ type: 'fixBolt' });
      else this.sim.fixBolt();
      this.pulse('swing');
    } else if (t.kind === 'crab') {
      if (this.isClientMode && this.onRemoteAction) this.onRemoteAction({ type: 'hitCrab' });
      else this.sim.hitCrab();
      this.pulse('swing');
    }
  }

  update(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.actionPulse = Math.max(0, this.actionPulse - dt * 4.2);
    this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    this.ladderRegrabCooldown = Math.max(0, this.ladderRegrabCooldown - dt);

    if (this.sim.phase !== 'playing') {
      this.currentTarget = null;
      this.sim.player.spyglassZoom = false;
      return;
    }

    const p = this.sim.player;
    const s = this.sim.ship;

    if (p.isSteering || p.carrying || p.inOcean) {
      p.spyglassZoom = false;
    }

    this.lastSteerInput = 0;
    this.lastTrimInput = 0;

    // 1. Helm steering mode
    if (p.isSteering) {
      let steerInput = 0;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steerInput -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steerInput += 1;
      this.lastSteerInput = steerInput;
      if (!this.isClientMode) {
        if (steerInput !== 0) {
          s.ropeAutopilotTimer = 0;
          s.helmAngle = Math.max(-1, Math.min(1, s.helmAngle + steerInput * dt * 2.1));
        } else {
          s.helmAngle *= Math.pow(0.16, dt);
        }
      }
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.speedNorm = 0;
      this.currentTarget = {
        kind: 'station',
        id: 'helm',
        label: 'Timón',
        hint: '[A/D] Virar · [F] Atar cuerda 12s · [E/Espacio] Soltar',
        distance: 0.9,
        canAct: true,
        position: { x: 0, y: 4.5, z: 5.3 },
      };
      return;
    }

    // 2. Sail trimming mode
    if (p.isTrimmingSail) {
      let trimInput = 0;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) trimInput -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) trimInput += 1;
      this.lastTrimInput = trimInput;
      if (!this.isClientMode && trimInput !== 0) {
        s.sailAngle = Math.max(-1, Math.min(1, s.sailAngle + trimInput * dt * 1.35));
      }
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.speedNorm = 0;
      const effPct = Math.round(s.windEfficiency * 100);
      this.currentTarget = {
        kind: 'station',
        id: 'sail',
        label: `Vela (${effPct}% viento · ${Math.round(s.sailIntegrity * 100)}% estado)`,
        hint:
          s.sailIntegrity < 0.99
            ? '[A/D] Orientar al viento · [E/Espacio] Soltar · Sube a la cofa para coserla'
            : '[A/D] Orientar al viento · [E/Espacio] Soltar',
        distance: 1.0,
        canAct: true,
        position: { x: 0, y: 4.2, z: SHIP.mastZ },
      };
      return;
    }

    // 3. Dedicated Bow Hatch Ladder Climbing (100% reliable, never hits ceiling!)
    if (p.onHatchLadder) {
      if (!s.hatchOpen) {
        p.onHatchLadder = false;
      } else {
        let climb = 0;
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) climb += 1;
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) climb -= 1;
        p.x += (0 - p.x) * Math.min(1, dt * 14);
        p.z += (-3.55 - p.z) * Math.min(1, dt * 14);
        p.y += climb * dt * 4.5;
        p.vx = 0;
        p.vy = 0;
        p.vz = 0;
        p.inWater = false;
        p.submergedCamera = false;
        p.speedNorm = Math.abs(climb) * 0.65;
        p.walkPhase += Math.abs(climb) * dt * 10;

        if (p.y >= SHIP.deckY - 0.06) {
          p.x = 0;
          p.y = SHIP.deckY;
          p.z = -4.45;
          p.onHatchLadder = false;
          this.ladderRegrabCooldown = 0.45;
        } else if (p.y <= SHIP.holdFloorY + 0.02 && climb < 0) {
          p.y = SHIP.holdFloorY;
          p.z = -3.2;
          p.onHatchLadder = false;
          this.ladderRegrabCooldown = 0.45;
        }

        this.currentTarget = {
          kind: 'station',
          id: 'hatch_ladder',
          label: 'Escalera de Mano',
          hint: '[W] Subir · [S] Bajar · [Espacio] Saltar / Soltar',
          distance: 0.4,
          canAct: true,
          position: { x: 0, y: p.y + 1.0, z: -3.86 },
        };
        return;
      }
    }

    // 3b. Climbable Exterior Boarding Ladders (stern, port, starboard — NO teleport!)
    if (p.onBoardingLadder) {
      const ladder = BOARDING_LADDERS[p.onBoardingLadder];
      let climb = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) climb += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) climb -= 1;
      p.x += (ladder.climbX - p.x) * Math.min(1, dt * 12);
      p.z += (ladder.climbZ - p.z) * Math.min(1, dt * 12);
      p.y += climb * dt * (climb >= 0 ? 3.8 : 3.6);
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.inWater = false;
      p.submergedCamera = false;
      p.speedNorm = Math.abs(climb) * 0.72;
      p.walkPhase += Math.abs(climb) * dt * 10;

      if (p.y >= ladder.topY) {
        p.x = ladder.dismountX;
        p.y = ladder.dismountY;
        p.z = ladder.dismountZ;
        p.onBoardingLadder = null;
        this.ladderRegrabCooldown = 0.45;
        this.sim.emit({ type: 'board_ship' });
      } else if (p.y <= ladder.bottomY && climb < 0) {
        p.onBoardingLadder = null;
        p.inOcean = true;
        this.ladderRegrabCooldown = 0.45;
      }

      this.currentTarget = {
        kind: 'station',
        id: 'helm',
        label: 'Escala de Abordaje',
        hint: '[W] Subir al barco · [S] Bajar · [Espacio] Saltar / Soltar',
        distance: 0.5,
        canAct: true,
        position: { x: ladder.ladderX, y: p.y + 1.0, z: ladder.ladderZ },
      };
      return;
    }

    // 4. Diagonal Pirate Shroud Ladder Climbing (100% reliable!)
    if (p.onShroudSide !== 0) {
      let climb = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) climb += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) climb -= 1;
      this.shroudT = Math.max(0, Math.min(1, this.shroudT + climb * dt * 0.68));
      const pos = getShroudPoint(p.onShroudSide, this.shroudT);
      p.x = pos.x;
      p.y = pos.y;
      p.z = pos.z;
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.inWater = false;
      p.submergedCamera = false;
      p.speedNorm = Math.abs(climb) * 0.7;
      p.walkPhase += Math.abs(climb) * dt * 10;

      if (this.shroudT >= 1) {
        p.x = p.onShroudSide * 0.62;
        p.y = SHIP.crowsNestY;
        p.z = -0.18;
        p.onShroudSide = 0;
        this.ladderRegrabCooldown = 0.45;
      } else if (this.shroudT <= 0) {
        p.x = p.onShroudSide * (SHIP.shroudBottomX - 0.57);
        p.y = SHIP.deckY;
        p.z = SHIP.shroudBottomZ;
        p.onShroudSide = 0;
        this.ladderRegrabCooldown = 0.45;
      }

      this.currentTarget = {
        kind: 'station',
        id: p.onShroudSide < 0 ? 'shroud_port' : 'shroud_starboard',
        label: 'Obenques (Cuerda pirata)',
        hint: '[W] Subir a la cofa · [S] Bajar · [Espacio] Saltar / Soltar',
        distance: 0.5,
        canAct: true,
        position: pos,
      };
      return;
    }

    // 5. Read movement input
    let moveX = 0;
    let moveZ = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    const inputLen = Math.hypot(moveX, moveZ);
    if (inputLen > 1) {
      moveX /= inputLen;
      moveZ /= inputLen;
    }

    const fwdX = -Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw);
    const rightZ = -Math.sin(p.yaw);
    const wishX = fwdX * moveZ + rightX * moveX;
    const wishZ = fwdZ * moveZ + rightZ * moveX;

    // 6. Check if player jumped overboard and reached the ocean surface (not standing on bowsprit/rail!)
    const wasInOcean = p.inOcean;
    const onRailOrBowsprit = getRailingTopY(p.x, p.z) !== null && p.y >= SHIP.deckY;
    const oceanThreshold = SHIP.oceanY + 0.12;
    p.inOcean = !onRailOrBowsprit && !isInsideShipFootprint(p.x, p.z) && p.y < oceanThreshold;

    if (p.inOcean) {
      if (!wasInOcean) {
        s.splashFlash = 0.72;
        this.sim.emit({ type: 'ocean_splash' });
        this.sim.emit({
          type: 'toast',
          message: '🌊 ¡Al agua! Nada a la escala, al salvavidas o pulsa [G].',
          severity: 'warn',
        });
      }
      // If a deployed lifebuoy is floating nearby, automatically hoist swimmer aboard stern!
      if (this.sim.lifebuoy.active && Math.hypot(p.x - this.sim.lifebuoy.x, p.z - this.sim.lifebuoy.z) < 3.2) {
        this.sim.boardShipFromOcean();
        this.sim.lifebuoy.active = false;
        this.sim.emit({
          type: 'board_ship',
          message: '🛟 ¡Agarraste el salvavidas y subiste a popa!',
          severity: 'good',
        });
        return;
      }
      const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      const swimSpeed = sprinting ? 4.8 : 3.6;
      p.vx += (wishX * swimSpeed - p.vx) * Math.min(1, dt * 6.5);
      p.vz += (wishZ * swimSpeed + 1.85 - p.vz) * Math.min(1, dt * 4.0); // gentle sea drift aft

      // Buoyant bobbing right at eye level above ocean surface (respects Chalupa oceanY!)
      const targetBobY = (SHIP.oceanY - 0.97) + (this.keys.has('Space') ? 0.35 : 0);
      p.vy += (targetBobY - p.y) * 14.0 * dt;
      p.vy *= Math.pow(0.12, dt);

      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.y += p.vy * dt;

      const clamped = resolvePlayerHorizontal(p, s.bulkheadOpen, s.bulkheadLowerOpen);
      p.x = clamped.clampedX;
      p.z = clamped.clampedZ;
      p.onGround = false;
      p.inWater = true;
      p.submergedCamera = false;

      // Auto-grab exterior boarding ladder when swimming forward into it
      const nearLadder = this.findNearbyBoardingLadder(p.x, p.z);
      if (nearLadder && moveZ > 0.25 && this.ladderRegrabCooldown <= 0) {
        p.onBoardingLadder = nearLadder;
        p.inOcean = false;
        p.y = Math.max(-0.25, p.y);
        return;
      }

      // Gentle stern rope catch pulls swimmer to the FOOT of the stern ladder to climb up!
      if (p.z > SHIP.deckMaxZ + 7.0 || Math.abs(p.x) > 11.2) {
        this.sim.pullToSternLadder();
        this.sim.emit({
          type: 'toast',
          message: '🛟 ¡Agarraste el cabo de popa! Sube por la escala.',
          severity: 'info',
        });
        return;
      }

      this.currentTarget = this.findOceanTarget();
      return;
    }

    // 7. Onboard FPS movement & upgraded jump physics (coyote time + jump buffer!)
    const comp = getCompartmentAt(p.z);
    const localWaterH = getWaterSurfaceY(comp, s);
    const inFloodZone = !SHIP.hasHold || p.y < SHIP.deckY - 0.55;
    p.inWater = inFloodZone && localWaterH > p.y + 0.35;
    p.submergedCamera = inFloodZone && localWaterH > p.y + SHIP.playerEyeHeight - 0.08;

    const sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && !p.carrying;
    const coffeeBoost = s.upgrades.coffeeBuff ? 1.25 : 1.0;
    const baseSpeed = (p.inWater ? 3.2 : sprinting ? 6.6 : p.carrying ? 4.3 : 5.1) * coffeeBoost;

    const accel = p.ragdollTimer > 0.35 ? 2.8 : p.onGround ? 15.0 : 9.0; // slipperier while tumbling!
    p.vx += (wishX * baseSpeed - p.vx) * Math.min(1, dt * accel);
    p.vz += (wishZ * baseSpeed - p.vz) * Math.min(1, dt * accel);
    if (p.onGround) {
      p.vx += Math.sin(s.shipRoll) * 1.15 * dt;
    }

    // Auto-grab hatch ladder from hold when pressing W near it
    if (
      SHIP.hasHold &&
      this.ladderRegrabCooldown <= 0 &&
      s.hatchOpen &&
      p.y < SHIP.deckY - 0.15 &&
      Math.abs(p.x) < 0.65 &&
      p.z < -3.15 &&
      p.z > -4.2 &&
      moveZ > 0.25
    ) {
      p.onHatchLadder = true;
      return;
    }

    // Auto-grab diagonal shroud ladder from deck when walking into it (sail ships only!)
    if (
      SHIP.hasSail &&
      this.ladderRegrabCooldown <= 0 &&
      !p.carrying &&
      p.y >= SHIP.deckY - 0.2 &&
      p.y < SHIP.deckY + 0.6 &&
      Math.abs(p.x) > 2.15 &&
      Math.abs(p.z - SHIP.shroudBottomZ) < 0.85 &&
      Math.abs(wishX) > 0.4 &&
      Math.sign(wishX) === Math.sign(p.x)
    ) {
      p.onShroudSide = p.x < 0 ? -1 : 1;
      this.shroudT = 0.06;
      return;
    }

    if (p.onGround) {
      this.coyoteTimer = 0.12;
    }

    if (p.inWater) {
      p.vy -= 4.2 * dt;
      if (this.keys.has('Space')) p.vy = 3.6;
      p.vy *= Math.pow(0.22, dt);
    } else {
      p.vy -= 18.0 * dt;
      if (this.coyoteTimer > 0 && this.jumpBufferTimer > 0) {
        p.vy = 7.45; // snappy jump that clears railings & cauldron easily!
        p.onGround = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
      }
    }

    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.y += p.vy * dt;

    const clamped = resolvePlayerHorizontal(p, s.bulkheadOpen, s.bulkheadLowerOpen);
    p.x = clamped.clampedX;
    p.z = clamped.clampedZ;

    const floorY = getSupportFloorY(p.x, p.y, p.z, SHIP.playerRadius, s.hatchOpen);
    if (p.y <= floorY) {
      p.y = floorY;
      if (p.vy < 0) p.vy = 0;
      p.onGround = true;

      // Playful slapstick bounce if landing inside the HOT tar cauldron!
      const cauldron = getStation('cauldron');
      if (
        cauldron &&
        s.cauldronHeat >= 0.3 &&
        Math.abs(floorY - (SHIP.deckY + 0.94)) < 0.05 &&
        Math.hypot(p.x - cauldron.x, p.z - cauldron.z) <= 0.56
      ) {
        p.vy = 5.6;
        p.onGround = false;
        this.sim.emit({
          type: 'cauldron_burn',
          message: '🔥 ¡AY! ¡La brea caliente quema!',
          severity: 'warn',
        });
      }
    } else if (p.y - floorY < 0.28 && p.vy <= 0 && !this.keys.has('Space')) {
      p.y = floorY;
      p.vy = 0;
      p.onGround = true;
    } else {
      p.onGround = false;
    }

    // Hold ceiling clamp (ships with hold only!)
    if (
      SHIP.hasHold &&
      p.y >= -0.45 &&
      p.y < SHIP.deckY - 0.55 &&
      !(s.hatchOpen && isInRect(p.x, p.z, SHIP.hatch, -0.25)) &&
      !(
        p.x > SHIP.stair.minX - 0.15 &&
        p.x < SHIP.stair.maxX + 0.15 &&
        p.z > SHIP.stair.openingMinZ - 0.15 &&
        p.z < SHIP.stair.openingMaxZ + 0.15
      )
    ) {
      const maxHeadY = SHIP.holdCeilingY - SHIP.playerHeight;
      if (p.y > maxHeadY) {
        p.y = maxHeadY;
        if (p.vy > 0) p.vy = 0;
      }
    }

    // Vapor engine room ceiling clamp
    if (
      SHIP.hasLowerDeck &&
      SHIP.lowerStair &&
      p.y < -0.45 &&
      !(
        p.x > SHIP.lowerStair.minX - 0.15 &&
        p.x < SHIP.lowerStair.maxX + 0.15 &&
        p.z > SHIP.lowerStair.openingMinZ - 0.15 &&
        p.z < SHIP.lowerStair.openingMaxZ + 0.15
      )
    ) {
      const maxEngY = -0.14 - SHIP.playerHeight;
      if (p.y > maxEngY) {
        p.y = maxEngY;
        if (p.vy > 0) p.vy = 0;
      }
    }

    const horizSpeed = Math.hypot(p.vx, p.vz);
    p.speedNorm = Math.min(1, horizSpeed / 6.2);
    if (p.onGround && horizSpeed > 0.3) {
      p.walkPhase += dt * (sprinting ? 12.5 : 9.0);
    }

    this.currentTarget = this.findBestTarget();
  }

  private findOceanTarget(): InteractTarget | null {
    const p = this.sim.player;
    const ladderId = this.findNearbyBoardingLadder(p.x, p.z);
    if (ladderId) {
      const l = BOARDING_LADDERS[ladderId];
      return {
        kind: 'station',
        id: 'helm',
        label: 'Escala de Abordaje',
        hint: '[E / W] Subir escalera',
        distance: 1.0,
        canAct: true,
        position: { x: l.ladderX, y: 1.2, z: l.ladderZ },
      };
    }
    return null;
  }

  private findBestTarget(): InteractTarget | null {
    const p = this.sim.player;
    const s = this.sim.ship;
    const eye = this.getEyePosition();
    const fwd = this.getForward();

    if (p.activeTool === 'bucket' && !p.carrying && !p.bucketFull && (!SHIP.hasHold || p.y < SHIP.deckY - 0.55)) {
      const comp = getCompartmentAt(p.z);
      const level = comp === 'hold_bow' ? s.waterBow : s.waterStern;
      if (level > 0.025 && fwd.y < -0.15) {
        return {
          kind: 'water',
          id: comp,
          label: 'Agua de bodega',
          hint: '[Click Izq.] Llenar cubo',
          distance: 1.4,
          canAct: true,
          position: { x: p.x, y: getWaterSurfaceY(comp, s), z: p.z },
        };
      }
    }

    if (p.activeTool === 'bucket' && !p.carrying && p.bucketFull && p.y >= SHIP.deckY - 0.35) {
      const nearSide = Math.abs(p.x) > 1.75 || p.z < -4.2;
      if (nearSide) {
        return {
          kind: 'rail',
          id: 'rail',
          label: 'Borda',
          hint: '[Click Izq. / Der.] Vaciar cubo al mar',
          distance: 1.2,
          canAct: true,
          position: { x: p.x + fwd.x, y: p.y + 1.0, z: p.z + fwd.z },
        };
      }
    }

    let best: InteractTarget | null = null;
    let bestScore = Infinity;

    const consider = (
      candidate: InteractTarget,
      maxDist: number,
      minDot: number,
      priorityBias = 0,
    ) => {
      const dx = candidate.position.x - eye.x;
      const dy = candidate.position.y - eye.y;
      const dz = candidate.position.z - eye.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > maxDist || dist < 0.001) return;
      const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist;
      if (dot < minDot) return;
      if (!hasLineOfSight(eye, candidate.position, s.hatchOpen, s.bulkheadOpen, s.bulkheadLowerOpen)) return;

      const score = (1 - dot) * 3.0 + dist * 0.42 - priorityBias;
      if (score < bestScore) {
        bestScore = score;
        candidate.distance = dist;
        best = candidate;
      }
    };

    for (const slot of this.sim.damageSlots) {
      if (slot.state === 'intact') continue;
      let label = 'Tablón dañado';
      let hint = '';
      let canAct = false;
      if (slot.state === 'crack') {
        label = 'Grieta en tablón';
        if (p.activeTool === 'tar' && p.tarCharges > 0) {
          hint = '[E / Click] Sellar con brea';
          canAct = true;
        } else if (p.activeTool === 'tar') {
          hint = '¡Sin brea! Recarga en el caldero de cubierta';
        } else {
          hint = 'Equipa la Brea [3]';
        }
      } else if (slot.state === 'rotten') {
        label = 'Tablón podrido';
        if (p.activeTool === 'crowbar') {
          hint = '[E / Click] Arrancar tablón con palanca';
          canAct = true;
        } else {
          hint = 'Equipa la Palanca [2]';
        }
      } else if (slot.state === 'hole') {
        label = '¡Hueco abierto en el casco!';
        if (p.carrying?.kind === 'plank') {
          hint = '[E / Click] Colocar tablón nuevo';
          canAct = true;
        } else {
          hint = 'Trae una tabla para tapar el hueco';
        }
      } else if (slot.state === 'plank_placed') {
        label = `Tablón nuevo (${slot.nails}/3 clavos)`;
        if (p.activeTool === 'hammer') {
          hint = '[E / Click] Clavar tablón';
          canAct = true;
        } else {
          hint = 'Equipa el Martillo [1]';
        }
      }

      consider(
        {
          kind: 'damage',
          id: slot.id,
          label,
          hint,
          distance: 0,
          canAct,
          position: { x: slot.x - slot.side * 0.14, y: slot.y, z: slot.z },
        },
        3.25,
        0.72,
        0.26,
      );
    }

    for (const ph of this.sim.portholes) {
      let label = 'Ojo de buey';
      let hint = '[E] Cerrar contraventana';
      let canAct = true;
      let bias = 0.06;

      if (ph.shutterClosed) {
        label = `Ojo de buey (${ph.shutterTimer > 0 ? Math.ceil(ph.shutterTimer) + 's' : 'cerrada'})`;
        hint = '[E] Abrir contraventana';
        bias = ph.state === 'intact' ? 0.02 : 0.14;
      } else if (ph.state === 'cracked') {
        label = '¡Ojo de buey agrietado!';
        bias = 0.24;
        hint =
          p.activeTool === 'tar' && p.tarCharges > 0
            ? '[E / Click] Sellar cristal con brea'
            : '[E] Cerrar contraventana · o Brea [3]';
      } else if (ph.state === 'shattered') {
        label = '¡Ojo de buey roto!';
        bias = 0.28;
        hint =
          p.carrying?.kind === 'plank'
            ? '[E / Click] Tapar con tabla'
            : '[E] Cerrar contraventana · o trae tabla';
      } else if (ph.state === 'plank_placed') {
        label = `Ventana entablada (${ph.nails}/3 clavos)`;
        bias = 0.24;
        hint =
          p.activeTool === 'hammer'
            ? '[E / Click] Clavar tabla'
            : 'Equipa Martillo [1] · o [E] contraventana';
      }

      consider(
        {
          kind: 'porthole',
          id: ph.id,
          label,
          hint,
          distance: 0,
          canAct,
          position: { x: ph.x - ph.side * 0.14, y: ph.y, z: ph.z },
        },
        3.25,
        0.72,
        bias,
      );
    }

    for (const st of STATIONS) {
      let label = st.label;
      let hint = '[E] Usar';
      let canAct = true;
      let pos: Vec3 = { x: st.x, y: st.y + 0.75, z: st.z };
      let bias = 0.18;

      if (st.id === 'helm') {
        label = s.ropeAutopilotTimer > 0 ? `Timón (atado ${Math.ceil(s.ropeAutopilotTimer)}s)` : 'Timón';
        hint = p.carrying ? 'Suelta lo que llevas [Q]' : '[E] Agarrar timón';
        canAct = !p.carrying;
        pos = { x: st.x, y: st.y + 0.9, z: st.z };
      } else if (st.id === 'sail') {
        const eff = Math.round(s.windEfficiency * 100);
        label = `Vela (${eff}% viento · ${Math.round(s.sailIntegrity * 100)}%)`;
        hint = p.carrying ? 'Suelta lo que llevas [Q]' : '[E] Orientar vela / Aparejos';
        canAct = !p.carrying;
        pos = { x: st.x, y: st.y + 1.0, z: st.z };
      } else if (st.id === 'ship_bell') {
        label = this.sim.diveGull.active ? '¡Campana (ESPANTA GAVIOTA)!' : 'Campana del Barco';
        hint = '[E] Tocar campana';
        pos = { x: 0, y: 4.35, z: 0.08 };
        bias = this.sim.diveGull.active ? 0.35 : 0.22;
      } else if (st.id === 'shroud_port' || st.id === 'shroud_starboard') {
        const side = st.id === 'shroud_port' ? -1 : 1;
        const upHigh = p.y >= SHIP.crowsNestY - 0.8;
        label = 'Obenques (Cuerda pirata)';
        hint = p.carrying
          ? 'Suelta lo que llevas [Q]'
          : upHigh
            ? '[E] Bajar a cubierta por obenques'
            : '[E / W] Trepar a la Cofa de Vigía';
        canAct = !p.carrying;
        pos = upHigh
          ? { x: side * SHIP.shroudTopX, y: SHIP.crowsNestY + 0.25, z: SHIP.shroudTopZ }
          : { x: side * 2.55, y: SHIP.deckY + 1.15, z: SHIP.shroudBottomZ };
        bias = 0.22;
      } else if (st.id === 'hatch_ladder') {
        if (!s.hatchOpen) continue;
        label = 'Escalera de Mano';
        hint = '[E / W] Subir a cubierta';
        pos = { x: 0, y: 1.5, z: -3.86 };
        bias = 0.24;
      } else if (st.id === 'crows_nest_sail') {
        const stitchesLeft = Math.ceil((1 - s.sailIntegrity) / 0.1);
        label =
          s.sailIntegrity < 0.99
            ? `Coser vela (${Math.round(s.sailIntegrity * 100)}%)`
            : `Vela intacta (100%)`;
        hint =
          s.sailIntegrity < 0.99
            ? `[E / Click] Dar puntada (faltan ${stitchesLeft})`
            : '[Click Der.] Catalejo';
        canAct = s.sailIntegrity < 0.99;
        pos = { x: st.x, y: st.y + 0.65, z: st.z };
      } else if (st.id === 'cauldron') {
        if (s.cauldronHeat < 0.3) {
          label = 'Caldero de Brea (¡FRÍO!)';
          hint = p.carrying ? 'Manos libres' : '[E] Avivar brasas del caldero';
        } else {
          label = `Caldero de Brea (${Math.round(s.cauldronHeat * 100)}%)`;
          hint = p.carrying ? 'Manos libres' : '[E] Recargar brea (3/3)';
        }
        canAct = !p.carrying;
        pos = { x: st.x, y: st.y + 0.65, z: st.z };
      } else if (st.id === 'plank_rack_deck') {
        label = `Tablas (${Math.floor(s.deckPlankStock)})`;
        hint = p.carrying ? 'Manos ocupadas' : '[E] Coger tabla';
        canAct = !p.carrying && s.deckPlankStock >= 1;
        pos = { x: st.x, y: st.y + 0.55, z: st.z };
      } else if (st.id === 'plank_rack_hold') {
        label = `Tablas (${Math.floor(s.holdPlankStock)})`;
        hint = p.carrying ? 'Manos ocupadas' : '[E] Coger tabla';
        canAct = !p.carrying && s.holdPlankStock >= 1;
        pos = { x: st.x, y: st.y + 0.55, z: st.z };
      } else if (st.id === 'bilge_pump') {
        label = s.pumpJammed ? 'Bomba (¡ATASCADA!)' : 'Bomba de Achique (Popa)';
        hint = p.carrying
          ? 'Manos ocupadas'
          : s.pumpJammed
            ? '[E / Click] Golpear para desatascar'
            : '[E / Click] Bombear agua';
        canAct = !p.carrying && s.pumpCooldown <= 0;
        pos = { x: st.x, y: st.y + 0.85, z: st.z };
      } else if (st.id === 'bulkhead_door') {
        label = s.bulkheadOpen ? 'Puerta Estanca (ABIERTA)' : 'Puerta Estanca (CERRADA)';
        hint = s.bulkheadOpen ? '[E] Cerrar mamparo' : '[E] Abrir mamparo';
        pos = { x: st.x, y: 1.25, z: st.z };
        bias = 0.1;
      } else if (st.id === 'bow_hatch') {
        label = s.hatchOpen ? 'Trampilla de Proa (ABIERTA)' : 'Trampilla de Proa (CERRADA)';
        hint = s.hatchOpen ? '[E] Cerrar trampilla' : '[E] Abrir trampilla';
        pos = { x: 0, y: SHIP.deckY + 0.15, z: s.hatchOpen ? -2.42 : -3.15 };
        bias = 0.1;
      } else if (st.id === 'cargo_hoist') {
        label = s.hoistTarget > 0.5 ? 'Polea de Carga (ARRIBA)' : 'Polea de Carga (ABAJO)';
        hint = s.hoistTarget > 0.5 ? '[E] Bajar cesta a la bodega' : '[E] Subir cesta a cubierta';
        pos = { x: st.x, y: SHIP.deckY + 0.95, z: st.z };
        bias = 0.2;
      } else if (st.id === 'coal_pile') {
        label = 'Pila de Carbón';
        hint = p.carrying ? 'Manos ocupadas' : p.carryingCoal ? 'Ya llevas carbón' : '[E] Palear carbón';
        canAct = !p.carrying && !p.carryingCoal;
        pos = { x: st.x, y: st.y + 0.55, z: st.z };
      } else if (st.id === 'coal_boiler') {
        label = `Caldera (${Math.round(s.boilerFuel * 100)}% · ${Math.round(s.boilerPressure * 100)}% pres.)`;
        hint = p.carryingCoal ? '[E] Echar carbón (+35% vel.)' : 'Trae carbón de la pila';
        canAct = p.carryingCoal;
        pos = { x: st.x, y: st.y + 1.0, z: st.z + 0.45 };
        bias = 0.25;
      } else if (st.id === 'steam_valve') {
        label = `Válvula de Vapor (${Math.round(s.boilerPressure * 100)}%)`;
        hint = '[E] Liberar presión de vapor';
        canAct = s.boilerPressure > 0.15;
        pos = { x: st.x, y: st.y + 1.0, z: st.z };
        bias = s.boilerPressure > 0.72 ? 0.35 : 0.18;
      } else if (st.id === 'bulkhead_lower') {
        label = s.bulkheadLowerOpen ? 'Puerta Máquinas (ABIERTA)' : 'Puerta Máquinas (CERRADA)';
        hint = s.bulkheadLowerOpen ? '[E] Cerrar puerta' : '[E] Abrir puerta';
        pos = { x: st.x, y: st.y, z: st.z };
        bias = 0.16;
      } else if (st.id === 'lifebuoy_rack') {
        label = 'Salvavidas con Cuerda';
        hint = '[E / G] Lanzar salvavidas al mar';
        pos = { x: st.x, y: st.y + 0.65, z: st.z };
        bias = 0.12;
      } else if (st.id === 'lifeboat') {
        const cargoItem = p.carrying?.kind === 'cargo' && p.carrying.cargoId
          ? this.sim.cargo.find((c) => c.id === p.carrying!.cargoId)
          : undefined;
        if (cargoItem) {
          label = `Bote Salvavidas ($${s.lifeboatCargoValue} a bordo)`;
          hint = `[E] Meter ${cargoItem.name} ($${Math.round(cargoItem.value)})`;
          canAct = true;
        } else if (s.lifeboatConfirmTimer > 0) {
          label = `¡CONFIRMAR EVACUACIÓN!`;
          hint = `[E] Abandonar barco con $${s.lifeboatCargoValue} salvados`;
          canAct = true;
        } else {
          label = `Bote Salvavidas (${s.lifeboatCargoCount} cajas · $${s.lifeboatCargoValue})`;
          hint = p.carrying ? 'Solo acepta cajas de carga' : '[E] Armar evacuación de emergencia';
          canAct = !p.carrying;
        }
        pos = { x: st.x, y: st.y + 0.55, z: st.z };
        bias = cargoItem ? 0.34 : 0.16;
      } else if (st.id === 'salvage_port' || st.id === 'salvage_starboard') {
        const busy = (st.id === 'salvage_port' ? s.fishingAnimPort : s.fishingAnimStbd) > 0.1;
        label = busy ? '🎣 Recogiendo madera...' : '🪝 Gancho de Pesca de Tablas';
        hint = busy ? 'Espera un momento...' : '[E] Pescar madera flotante (+2 tablas)';
        canAct = !busy;
        pos = { x: st.x, y: st.y + 0.85, z: st.z };
        bias = s.deckPlankStock < 3 ? 0.3 : 0.16;
      } else if (st.id === 'cannon_port' || st.id === 'cannon_starboard') {
        const side: -1 | 1 = st.id === 'cannon_port' ? -1 : 1;
        const cd = side < 0 ? s.cannonCooldownPort : s.cannonCooldownStbd;
        const whaleHere = this.sim.whale.active && !this.sim.whale.diving && this.sim.whale.side === side;
        const pirateHere = this.sim.pirateShip.active && !this.sim.pirateShip.sinking && this.sim.pirateShip.side === side;
        const tgtTag = whaleHere
          ? `🐋 Ballena (${this.sim.whale.hp}/${this.sim.whale.maxHp})`
          : pirateHere
            ? `🏴‍☠️ Pirata (${this.sim.pirateShip.hp}/${this.sim.pirateShip.maxHp})`
            : '';
        label = tgtTag ? `💣 Cañón → ${tgtTag}` : `💣 Cañón (${side < 0 ? 'Babor' : 'Estribor'})`;
        hint = cd > 0 ? `Recargando (${cd.toFixed(1)}s)...` : '[E / Click] ¡FUEGO!';
        canAct = cd <= 0;
        pos = { x: st.x, y: st.y + 0.85, z: st.z };
        bias = tgtTag ? 0.42 : 0.2;
      }

      consider(
        {
          kind: 'station',
          id: st.id,
          label,
          hint,
          distance: 0,
          canAct,
          position: pos,
        },
        3.55,
        0.72,
        bias,
      );
    }

    // Chaos targets: Rats, Kraken Tentacle, Fires!
    for (const rat of this.sim.rats) {
      consider(
        {
          kind: 'rat',
          id: rat.id,
          label: '¡Rata roe-tablas!',
          hint: '[E / Click] Espantar rata',
          distance: 0,
          canAct: true,
          position: { x: rat.x, y: rat.y + 0.22, z: rat.z },
        },
        3.2,
        0.7,
        0.34,
      );
    }

    if (this.sim.tentacle.active) {
      const t = this.sim.tentacle;
      consider(
        {
          kind: 'tentacle',
          id: 'kraken_tentacle',
          label: `¡Tentáculo de Kraken! (${t.hp}/${t.maxHp})`,
          hint: '[E / Click] Golpear tentáculo',
          distance: 0,
          canAct: true,
          position: { x: t.x, y: t.y + 0.65, z: t.z },
        },
        3.8,
        0.68,
        0.38,
      );
    }

    for (const f of this.sim.fires) {
      const hasWater = p.activeTool === 'bucket' && p.bucketFull;
      consider(
        {
          kind: 'fire',
          id: f.id,
          label: `¡Fuego! (${f.hits}/${f.maxHits})`,
          hint: hasWater ? '[E / Click] Apagar con cubo lleno' : '[E / Click] Sofocar llamas (o Cubo [4] lleno)',
          distance: 0,
          canAct: true,
          position: { x: f.x, y: f.y + 0.45, z: f.z },
        },
        3.4,
        0.68,
        0.4,
      );
    }

    // Swordfish attacking hull side
    if (
      this.sim.swordfish.active &&
      !this.sim.swordfish.repelled &&
      (this.sim.swordfish.progress >= 0.32 || this.sim.swordfish.stuckTimer > 0)
    ) {
      const sw = this.sim.swordfish;
      consider(
        {
          kind: 'swordfish',
          id: 'swordfish',
          label: '🐟 ¡PEZ ESPADA!',
          hint: '[E / Click] Golpear y espantar (+$45)',
          distance: 0,
          canAct: true,
          position: { x: sw.side * (SHIP.deckMaxX - 0.1), y: SHIP.deckY + 0.65, z: sw.z },
        },
        3.8,
        0.65,
        0.44,
      );
    }

    // Over-pressured bolt / rivet about to pop
    if (this.sim.boltPop.active) {
      const bp = this.sim.boltPop;
      consider(
        {
          kind: 'bolt',
          id: 'bolt_pop',
          label: `🔩 ¡Remache suelto! (${Math.ceil(bp.timer)}s)`,
          hint: '[E / Click] Apretar antes de que reviente (+$35)',
          distance: 0,
          canAct: true,
          position: { x: bp.x, y: bp.y, z: bp.z },
        },
        3.6,
        0.68,
        0.46,
      );
    }

    // Giant saboteur crab on helm or pump
    if (this.sim.crab.active) {
      const cr = this.sim.crab;
      consider(
        {
          kind: 'crab',
          id: 'crab',
          label: `🦀 ¡Cangrejo saboteador! (${cr.hp}/${cr.maxHp})`,
          hint: '[E / Click] Golpear cangrejo (+$40)',
          distance: 0,
          canAct: true,
          position: { x: cr.x, y: cr.y + 0.25, z: cr.z },
        },
        3.5,
        0.68,
        0.44,
      );
    }

    if (!p.carrying) {
      for (const prop of this.sim.props) {
        consider(
          {
            kind: 'prop',
            id: prop.id,
            label: 'Tabla suelta',
            hint: '[E] Recoger tabla',
            distance: 0,
            canAct: true,
            position: { x: prop.x, y: prop.y + 0.18, z: prop.z },
          },
          2.9,
          0.76,
          0.08,
        );
      }

      for (const c of this.sim.cargo) {
        if (c.held) continue;
        consider(
          {
            kind: 'cargo',
            id: c.id,
            label: `${c.name} ($${Math.round(c.value)})`,
            hint: c.wet ? '¡Se está mojando! [E] Subir a cubierta' : '[E] Coger carga',
            distance: 0,
            canAct: true,
            position: { x: c.x, y: c.y + 0.35, z: c.z },
          },
          2.95,
          0.74,
          c.wet ? 0.14 : 0.05,
        );
      }
    }

    return best;
  }
}
