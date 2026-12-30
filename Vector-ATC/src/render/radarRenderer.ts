import type {
  Aircraft,
  Airport,
  AirportSimMode,
  CustomRoute,
  GroundNode,
  GroundSnapMode,
  HoldingState,
  LayerVisibility,
  NavFix,
  Runway,
  StagedOrder,
  Vec2,
  VisualFxEvent,
  WakeCategory,
  WorldPopupEvent,
} from '../types';
import type { SimulationEngine } from '../sim/engine';
import {
  RAPID_EXIT_COST_EUR,
  RUNWAY_BUILD_SPECS,
  STAND_COSTS,
  TAXIWAY_COSTS,
  TERMINAL_COSTS,
} from '../ground/groundNetwork';
import {
  bearingDeg,
  clamp,
  DEG_TO_RAD,
  distanceNm,
  formatHeading,
  headingToVec,
  normalizeHeading,
  runwayRelativeCoords,
} from '../sim/math';

interface ScopeTheme {
  bgRadar: string;
  bgAirport: string;
  sea: string;
  land: string;
  coast: string;
  ring: string;
  tmaStroke: string;
  sweepRgb: string;
}

const SCOPE_THEMES: Record<AirportSimMode, ScopeTheme> = {
  classic: {
    bgRadar: '#040a07',
    bgAirport: '#09100d',
    sea: '#05110d',
    land: '#07120e',
    coast: 'rgba(52, 211, 153, 0.3)',
    ring: 'rgba(52, 211, 153, 0.11)',
    tmaStroke: 'rgba(74, 222, 128, 0.42)',
    sweepRgb: '74, 222, 128',
  },
  simple: {
    bgRadar: '#050b14',
    bgAirport: '#091018',
    sea: '#071320',
    land: '#0b1420',
    coast: 'rgba(56, 189, 248, 0.36)',
    ring: 'rgba(56, 189, 248, 0.1)',
    tmaStroke: 'rgba(56, 189, 248, 0.42)',
    sweepRgb: '56, 189, 248',
  },
  advanced: {
    bgRadar: '#060c13',
    bgAirport: '#0a1118',
    sea: '#08121c',
    land: '#0c141d',
    coast: 'rgba(45, 212, 191, 0.34)',
    ring: 'rgba(148, 163, 184, 0.085)',
    tmaStroke: 'rgba(45, 212, 191, 0.4)',
    sweepRgb: '45, 212, 191',
  },
};

interface ActiveWorldPopup extends WorldPopupEvent {
  createdMs: number;
  durationMs: number;
}

interface FxParticle {
  active: boolean;
  kind: 'smoke' | 'exhaust' | 'ils_diamond';
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: string;
}

export interface CameraState {
  centerX: number;
  centerY: number;
  pxPerNm: number;
}

export interface DragVectorState {
  aircraftId: string;
  currentWorld: Vec2;
  headingDeg: number;
  distNm: number;
  snappedFix: NavFix | null;
  snappedRunway?: Runway | null;
}

export type RadarToolMode =
  | 'normal'
  | 'dct_pick'
  | 'hold_pick'
  | 'place_waypoint'
  | 'place_airport'
  | 'place_simple_runway'
  | 'route_pick'
  | 'ground_taxiway'
  | 'ground_rapid_exit'
  | 'ground_stand'
  | 'ground_terminal'
  | 'ground_runway'
  | 'ground_route'
  | 'ground_flip'
  | 'ground_delete';

export interface DraftRoutePreview {
  kind: 'STAR' | 'SID';
  runwayId: string;
  legs: { fixId: string; altitudeFt?: number; speedKt?: number }[];
}

export interface GroundBuildConfig {
  taxiCategory: WakeCategory;
  taxiOneWay: boolean;
  standCategory: WakeCategory;
  terminalTier: 'regional' | 'main';
  runwayCategory: WakeCategory;
  placementHeadingDeg: number;
  snapMode: GroundSnapMode;
  snapToRunwayAxis: boolean;
}

export class RadarRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private engine: SimulationEngine;
  public camera: CameraState = {
    centerX: 1.5,
    centerY: 1.0,
    pxPerNm: 10,
  };
  public layers: LayerVisibility = {
    geo: true,
    terrain: true,
    restricted: true,
    fixes: true,
    rings: true,
    ptl: true,
    routes: true,
    weather: true,
  };

  public stagedOrder: StagedOrder | null = null;
  public toolMode: RadarToolMode = 'normal';
  public draftRoute: DraftRoutePreview | null = null;
  public placeAirportHeadingDeg = 245;
  public simpleRunwayHeadingDeg = 245;
  public simpleRunwaySide: 1 | -1 = 1;

  // Phase 4: Ground Builder interactive state (defaults to coherent 90° runway-aligned CAD snap!)
  public groundConfig: GroundBuildConfig = {
    taxiCategory: 'MEDIUM',
    taxiOneWay: true,
    standCategory: 'MEDIUM',
    terminalTier: 'regional',
    runwayCategory: 'MEDIUM',
    placementHeadingDeg: 245,
    snapMode: '90',
    snapToRunwayAxis: true,
  };
  public taxiAnchorPos: Vec2 | null = null;
  public draftGroundRouteNodeIds: string[] = [];

  private labelBoxes = new Map<string, { x: number; y: number; w: number; h: number }>();
  private placedTagRects: { x: number; y: number; w: number; h: number }[] = [];
  private hexRgbCache = new Map<string, [number, number, number]>();
  private worldPopups: ActiveWorldPopup[] = [];
  private fxPool: FxParticle[] = Array.from({ length: 128 }, () => ({
    active: false,
    kind: 'smoke',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    age: 0,
    life: 1,
    size: 4,
    color: '#e2e8f0',
  }));
  private fxCursor = 0;
  private ilsFlashByRunway = new Map<string, number>();
  private vignetteCanvas: HTMLCanvasElement | null = null;
  private targetCamera: CameraState | null = null;
  private lastRenderMs = performance.now();

  private isPanning = false;
  private panButton = 0;
  private panStartScreen = { x: 0, y: 0 };
  private panStartCam = { x: 0, y: 0 };
  public dragVector: DragVectorState | null = null;
  private hoveredAircraftId: string | null = null;
  private hoveredFixId: string | null = null;
  private cursorScreen: { x: number; y: number } | null = null;

  private onSelectionChange?: (id: string | null) => void;
  private onInteractionCommand?: () => void;
  private onFixPickedForDct?: (fix: NavFix) => void;
  private onFixPickedForHold?: (fix: NavFix) => void;
  private onFixPickedForRoute?: (fix: NavFix) => void;
  private onWaypointPlaced?: (worldPos: Vec2) => void;
  private onAirportPlaced?: (worldPos: Vec2, headingDeg: number) => void;
  private onGroundClick?: (worldPos: Vec2, snappedNode: GroundNode | null) => void;
  private onDragHeadingPreview?: (headingDeg: number, snappedFix: NavFix | null) => void;
  private onDragIlsClear?: (aircraftId: string, runwayId: string) => void;

  private dpr = window.devicePixelRatio || 1;
  private width = 1000;
  private height = 700;

  constructor(
    canvas: HTMLCanvasElement,
    engine: SimulationEngine,
    hooks: {
      onSelectionChange?: (id: string | null) => void;
      onInteractionCommand?: () => void;
      onFixPickedForDct?: (fix: NavFix) => void;
      onFixPickedForHold?: (fix: NavFix) => void;
      onFixPickedForRoute?: (fix: NavFix) => void;
      onWaypointPlaced?: (worldPos: Vec2) => void;
      onAirportPlaced?: (worldPos: Vec2, headingDeg: number) => void;
      onGroundClick?: (worldPos: Vec2, snappedNode: GroundNode | null) => void;
      onDragHeadingPreview?: (headingDeg: number, snappedFix: NavFix | null) => void;
      onDragIlsClear?: (aircraftId: string, runwayId: string) => void;
    } = {}
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D canvas context');
    this.ctx = ctx;
    this.engine = engine;
    this.onSelectionChange = hooks.onSelectionChange;
    this.onInteractionCommand = hooks.onInteractionCommand;
    this.onFixPickedForDct = hooks.onFixPickedForDct;
    this.onFixPickedForHold = hooks.onFixPickedForHold;
    this.onFixPickedForRoute = hooks.onFixPickedForRoute;
    this.onWaypointPlaced = hooks.onWaypointPlaced;
    this.onAirportPlaced = hooks.onAirportPlaced;
    this.onGroundClick = hooks.onGroundClick;
    this.onDragHeadingPreview = hooks.onDragHeadingPreview;
    this.onDragIlsClear = hooks.onDragIlsClear;

    this.resize();
    this.fitAirspace(true);
    this.bindEvents();
  }

  public spawnWorldPopup(evt: WorldPopupEvent): void {
    this.worldPopups.push({
      ...evt,
      createdMs: performance.now(),
      durationMs: evt.kind === 'ripple' ? 2100 : 1750,
    });
    if (this.worldPopups.length > 24) {
      this.worldPopups.shift();
    }
  }

  private pushParticle(p: Omit<FxParticle, 'active'>): void {
    const slot = this.fxPool[this.fxCursor];
    this.fxCursor = (this.fxCursor + 1) % this.fxPool.length;
    slot.active = true;
    slot.kind = p.kind;
    slot.x = p.x;
    slot.y = p.y;
    slot.vx = p.vx;
    slot.vy = p.vy;
    slot.age = p.age;
    slot.life = p.life;
    slot.size = p.size;
    slot.color = p.color;
  }

  public spawnVisualFx(evt: VisualFxEvent): void {
    if (evt.kind === 'ils_capture') {
      if (evt.runwayId) this.ilsFlashByRunway.set(evt.runwayId, performance.now() + 750);
      this.pushParticle({
        kind: 'ils_diamond',
        x: evt.pos.x,
        y: evt.pos.y,
        vx: 0,
        vy: 0,
        age: 0,
        life: 0.9,
        size: 6,
        color: '#4ade80',
      });
    } else if (evt.kind === 'touchdown') {
      const windTo = headingToVec(normalizeHeading(this.engine.wind.fromDeg + 180));
      const hdg = evt.headingDeg ?? 0;
      const perp = headingToVec(normalizeHeading(hdg + 90));
      for (let i = 0; i < 8; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        this.pushParticle({
          kind: 'smoke',
          x: evt.pos.x + perp.x * side * 0.012,
          y: evt.pos.y + perp.y * side * 0.012,
          vx: windTo.x * 0.018 + (Math.random() - 0.5) * 0.016,
          vy: windTo.y * 0.018 + (Math.random() - 0.5) * 0.016,
          age: 0,
          life: 1.1 + Math.random() * 0.55,
          size: 3 + Math.random() * 3,
          color: '#e2e8f0',
        });
      }
    } else if (evt.kind === 'takeoff') {
      const back = headingToVec(normalizeHeading((evt.headingDeg ?? 0) + 180));
      this.pushParticle({
        kind: 'exhaust',
        x: evt.pos.x + back.x * 0.025,
        y: evt.pos.y + back.y * 0.025,
        vx: back.x * 0.04 + (Math.random() - 0.5) * 0.012,
        vy: back.y * 0.04 + (Math.random() - 0.5) * 0.012,
        age: 0,
        life: 0.45 + Math.random() * 0.25,
        size: 2.2,
        color: '#fbbf24',
      });
    }
  }

  private rebuildVignetteCache(): void {
    const off = document.createElement('canvas');
    off.width = Math.max(1, this.width);
    off.height = Math.max(1, this.height);
    const octx = off.getContext('2d');
    if (!octx) return;

    // Subtle CRT glass edge vignette
    const cx = this.width / 2;
    const cy = this.height / 2;
    const rOuter = Math.hypot(cx, cy);
    const grad = octx.createRadialGradient(cx, cy, rOuter * 0.48, cx, cy, rOuter);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(0.82, 'rgba(2, 6, 12, 0.22)');
    grad.addColorStop(1, 'rgba(2, 6, 12, 0.52)');
    octx.fillStyle = grad;
    octx.fillRect(0, 0, this.width, this.height);

    // Ultra-subtle horizontal glass scanlines
    octx.fillStyle = 'rgba(148, 163, 184, 0.022)';
    for (let y = 0; y < this.height; y += 3) {
      octx.fillRect(0, y, this.width, 1);
    }
    this.vignetteCanvas = off;
  }

  public resize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    this.width = Math.max(320, Math.floor(rect?.width ?? window.innerWidth));
    this.height = Math.max(240, Math.floor(rect?.height ?? window.innerHeight));
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.rebuildVignetteCache();
  }

  private clampCameraCenter(cam: CameraState): void {
    const bound = Math.max(36, this.engine.map.previewRadiusNm * 1.35);
    cam.centerX = clamp(cam.centerX, -bound, bound);
    cam.centerY = clamp(cam.centerY, -bound, bound);
  }

  public fitAirspace(instant = false): void {
    const minDim = Math.min(this.width, this.height);
    const viewRadiusNm = this.engine.map.previewRadiusNm * 0.94;
    const next: CameraState = {
      pxPerNm: clamp((minDim * 0.47) / viewRadiusNm, 5.5, 18),
      centerX: 1.5,
      centerY: 1.0,
    };
    if (instant) {
      this.camera = next;
      this.targetCamera = null;
    } else {
      this.targetCamera = next;
    }
  }

  /** Zoom smoothly straight into primary airport surface layout (Airport Surface View!) */
  public focusAirportView(): void {
    const minDim = Math.min(this.width, this.height);
    const px = clamp(minDim * 0.34, 180, 300);
    // Offset slightly east so the airport centers cleanly in the space left of the 310px ground builder drawer
    const drawerOffsetNm = 135 / px;
    this.targetCamera = {
      pxPerNm: px,
      centerX: this.engine.map.focusCenter.x + drawerOffsetNm,
      centerY: this.engine.map.focusCenter.y,
    };
  }

  public centerOnWorld(pos: Vec2): void {
    this.targetCamera = {
      centerX: pos.x,
      centerY: pos.y,
      pxPerNm: this.targetCamera ? this.targetCamera.pxPerNm : this.camera.pxPerNm,
    };
    this.clampCameraCenter(this.targetCamera);
  }

  public isAirportZoomed(): boolean {
    const effectivePx = this.targetCamera ? Math.max(this.camera.pxPerNm, this.targetCamera.pxPerNm * 0.5) : this.camera.pxPerNm;
    return this.camera.pxPerNm >= 65 || (effectivePx >= 110 && this.camera.pxPerNm >= 52);
  }

  public isGroundToolActive(): boolean {
    return this.toolMode.startsWith('ground_');
  }

  public zoomBy(factor: number, anchorScreen?: { x: number; y: number }): void {
    this.targetCamera = null;
    const sx = anchorScreen ? anchorScreen.x : this.width / 2;
    const sy = anchorScreen ? anchorScreen.y : this.height / 2;
    const before = this.screenToWorld(sx, sy);

    this.camera.pxPerNm = clamp(this.camera.pxPerNm * factor, 4.5, 560);

    const after = this.screenToWorld(sx, sy);
    this.camera.centerX += before.x - after.x;
    this.camera.centerY += before.y - after.y;
    this.clampCameraCenter(this.camera);
  }

  public rotatePlacement(deltaDeg: number): void {
    if (this.toolMode === 'place_airport') {
      this.placeAirportHeadingDeg = Math.round(normalizeHeading(this.placeAirportHeadingDeg + deltaDeg));
    } else if (this.toolMode === 'place_simple_runway') {
      this.simpleRunwayHeadingDeg = Math.round(normalizeHeading(this.simpleRunwayHeadingDeg + deltaDeg));
    } else {
      this.groundConfig.placementHeadingDeg = Math.round(
        normalizeHeading(this.groundConfig.placementHeadingDeg + deltaDeg)
      );
    }
  }

  public worldToScreen(w: Vec2): { x: number; y: number } {
    return {
      x: this.width / 2 + (w.x - this.camera.centerX) * this.camera.pxPerNm,
      y: this.height / 2 - (w.y - this.camera.centerY) * this.camera.pxPerNm,
    };
  }

  public screenToWorld(sx: number, sy: number): Vec2 {
    return {
      x: this.camera.centerX + (sx - this.width / 2) / this.camera.pxPerNm,
      y: this.camera.centerY - (sy - this.height / 2) / this.camera.pxPerNm,
    };
  }

  private getCanvasPoint(e: PointerEvent | WheelEvent | MouseEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private hitTestAircraft(sx: number, sy: number): Aircraft | null {
    let bestAc: Aircraft | null = null;
    let bestDist = 18;
    for (const ac of this.engine.aircraft) {
      if (this.engine.isGroundStatus(ac.status) && !this.isAirportZoomed()) continue;
      if (ac.status === 'PRE_ENTRY' && !this.engine.hasSsr()) continue;
      const dispPos = this.engine.getDisplayPosition(ac);
      const p = this.worldToScreen(dispPos);
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d < bestDist) {
        bestDist = d;
        bestAc = ac;
      }
    }
    if (bestAc) return bestAc;

    for (const ac of this.engine.aircraft) {
      if (ac.status === 'PRE_ENTRY' && !this.engine.hasSsr()) continue;
      const box = this.labelBoxes.get(ac.id);
      if (box && sx >= box.x && sx <= box.x + box.w && sy >= box.y && sy <= box.y + box.h) {
        return ac;
      }
    }
    return null;
  }

  private hitTestFix(sx: number, sy: number, radiusPx = 22): NavFix | null {
    const pickingFix =
      this.toolMode === 'dct_pick' || this.toolMode === 'hold_pick' || this.toolMode === 'route_pick';
    if (!this.layers.fixes && !pickingFix) return null;

    let best: NavFix | null = null;
    let bestDist = radiusPx;
    for (const fix of this.engine.getVisibleFixes()) {
      const p = this.worldToScreen(fix.pos);
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d < bestDist) {
        bestDist = d;
        best = fix;
      }
    }
    return best;
  }

  private hitTestRunwayForIls(worldPt: Vec2): Runway | null {
    const ilsRange = Math.max(6.5, this.engine.getIlsRangeNm());
    let best: Runway | null = null;
    let bestScore = 1.9;
    for (const rwy of this.engine.getActiveRunways()) {
      const role = rwy.role ?? 'BOTH';
      if (role === 'DEP' || role === 'CLOSED') continue;
      const rel = runwayRelativeCoords(worldPt, rwy.threshold, rwy.heading);
      if (rel.alongTrackNm >= -0.8 && rel.alongTrackNm <= Math.min(11, ilsRange) && Math.abs(rel.crossTrackNm) < bestScore) {
        bestScore = Math.abs(rel.crossTrackNm);
        best = rwy;
      }
    }
    return best;
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => this.resize());

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (
          e.shiftKey &&
          (this.toolMode === 'place_airport' ||
            this.toolMode === 'place_simple_runway' ||
            this.toolMode === 'ground_runway' ||
            this.toolMode === 'ground_stand' ||
            this.toolMode === 'ground_terminal')
        ) {
          this.rotatePlacement(e.deltaY < 0 ? 10 : -10);
          return;
        }
        const pt = this.getCanvasPoint(e);
        const factor = clamp(Math.exp(-e.deltaY * 0.0014), 0.78, 1.28);
        this.zoomBy(factor, pt);
      },
      { passive: false }
    );

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    this.canvas.addEventListener('pointerleave', () => {
      this.cursorScreen = null;
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      const pt = this.getCanvasPoint(e);
      this.canvas.setPointerCapture(e.pointerId);

      if (e.button === 2 || e.button === 1) {
        this.targetCamera = null;
        this.isPanning = true;
        this.panButton = e.button;
        this.panStartScreen = pt;
        this.panStartCam = { x: this.camera.centerX, y: this.camera.centerY };
        return;
      }

      if (e.button !== 0) return;

      // Phase 4: Ground Builder clicks (with precision 90°/45°/node CAD snap!)
      if (this.isGroundToolActive()) {
        const rawW = this.screenToWorld(pt.x, pt.y);
        if (this.toolMode === 'ground_taxiway') {
          const snappedRes = this.resolveGroundTaxiSnap(rawW);
          this.onGroundClick?.(snappedRes.pos, snappedRes.snappedNode);
          return;
        }
        if (this.toolMode === 'ground_stand' || this.toolMode === 'ground_terminal') {
          const snappedPos = this.resolveStandOrTerminalSnap(rawW);
          this.onGroundClick?.(snappedPos, null);
          return;
        }
        const snapNm = Math.max(0.055, 18 / this.camera.pxPerNm);
        const snapped = this.engine.ground.findNearestNode(rawW, snapNm);
        this.onGroundClick?.(rawW, snapped);
        return;
      }

      if (this.toolMode === 'place_waypoint') {
        this.onWaypointPlaced?.(this.screenToWorld(pt.x, pt.y));
        return;
      }

      if (this.toolMode === 'place_airport') {
        this.onAirportPlaced?.(this.screenToWorld(pt.x, pt.y), this.placeAirportHeadingDeg);
        return;
      }

      if (this.toolMode === 'route_pick') {
        const fix = this.hitTestFix(pt.x, pt.y, 26);
        if (fix) { this.onFixPickedForRoute?.(fix); return; }
        this.isPanning = true;
        this.panStartScreen = pt;
        this.panStartCam = { x: this.camera.centerX, y: this.camera.centerY };
        return;
      }

      if (this.toolMode === 'dct_pick') {
        const fix = this.hitTestFix(pt.x, pt.y, 26);
        if (fix) { this.onFixPickedForDct?.(fix); return; }
      }

      if (this.toolMode === 'hold_pick') {
        const fix = this.hitTestFix(pt.x, pt.y, 26);
        if (fix) { this.onFixPickedForHold?.(fix); return; }
      }

      const hitAc = this.hitTestAircraft(pt.x, pt.y);
      if (hitAc) {
        this.engine.selectAircraft(hitAc.id);
        this.onSelectionChange?.(hitAc.id);

        if (this.engine.isControllable(hitAc)) {
          const w = this.screenToWorld(pt.x, pt.y);
          this.dragVector = {
            aircraftId: hitAc.id,
            currentWorld: w,
            headingDeg: hitAc.commandedHeading,
            distNm: 0,
            snappedFix: null,
          };
        }
        return;
      }

      if (e.shiftKey && this.engine.selectedAircraftId) {
        const fix = this.hitTestFix(pt.x, pt.y, 22);
        const ac = this.engine.getAircraftById(this.engine.selectedAircraftId);
        if (fix && ac && this.engine.isControllable(ac)) {
          this.engine.clearDirectFix(ac, fix.id);
          this.onInteractionCommand?.();
          return;
        }
      }

      this.targetCamera = null;
      this.isPanning = true;
      this.panButton = 0;
      this.panStartScreen = pt;
      this.panStartCam = { x: this.camera.centerX, y: this.camera.centerY };
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const pt = this.getCanvasPoint(e);
      this.cursorScreen = pt;

      if (this.dragVector) {
        const ac = this.engine.getAircraftById(this.dragVector.aircraftId);
        if (!ac || !this.engine.isControllable(ac)) { this.dragVector = null; return; }
        const dispPos = this.engine.getDisplayPosition(ac);
        const snappedFix = this.hitTestFix(pt.x, pt.y, 22);
        const rawWorld = this.screenToWorld(pt.x, pt.y);
        const snappedRunway =
          !snappedFix && ac.operation === 'ARR' && !this.isAirportZoomed()
            ? this.hitTestRunwayForIls(rawWorld)
            : null;
        const worldPt = snappedFix ? snappedFix.pos : snappedRunway ? snappedRunway.threshold : rawWorld;
        const distNm = distanceNm(dispPos, worldPt);
        const hdg = bearingDeg(dispPos, worldPt);

        this.dragVector.currentWorld = worldPt;
        this.dragVector.distNm = distNm;
        this.dragVector.headingDeg = Math.round(hdg);
        this.dragVector.snappedFix = snappedFix;
        this.dragVector.snappedRunway = snappedRunway;
        this.canvas.style.cursor = 'crosshair';

        const acScreen = this.worldToScreen(dispPos);
        if (Math.hypot(pt.x - acScreen.x, pt.y - acScreen.y) > 20) {
          this.onDragHeadingPreview?.(this.dragVector.headingDeg, snappedFix);
        }
        return;
      }

      if (this.isPanning) {
        const dxPx = pt.x - this.panStartScreen.x;
        const dyPx = pt.y - this.panStartScreen.y;
        this.camera.centerX = this.panStartCam.x - dxPx / this.camera.pxPerNm;
        this.camera.centerY = this.panStartCam.y + dyPx / this.camera.pxPerNm;
        this.clampCameraCenter(this.camera);
        this.canvas.style.cursor = 'grabbing';
        return;
      }

      if (this.isGroundToolActive() || this.toolMode === 'place_waypoint' || this.toolMode === 'place_airport') {
        this.canvas.style.cursor = 'crosshair';
        return;
      }

      const hoverAc = this.hitTestAircraft(pt.x, pt.y);
      this.hoveredAircraftId = hoverAc?.id ?? null;
      const hoverFix = this.hitTestFix(pt.x, pt.y, 22);
      this.hoveredFixId = hoverFix?.id ?? null;

      if (this.toolMode === 'dct_pick' || this.toolMode === 'hold_pick' || this.toolMode === 'route_pick') {
        this.canvas.style.cursor = hoverFix ? 'pointer' : 'crosshair';
      } else {
        this.canvas.style.cursor = hoverAc ? 'pointer' : 'grab';
      }
    });

    this.canvas.addEventListener('pointerup', (e) => {
      const pt = this.getCanvasPoint(e);
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }

      if (this.dragVector) {
        const ac = this.engine.getAircraftById(this.dragVector.aircraftId);
        if (ac && this.engine.isControllable(ac)) {
          const dispPos = this.engine.getDisplayPosition(ac);
          const acScreen = this.worldToScreen(dispPos);
          const dragPx = Math.hypot(pt.x - acScreen.x, pt.y - acScreen.y);

          if (this.dragVector.snappedRunway && dragPx > 22) {
            if (this.onDragIlsClear) {
              this.onDragIlsClear(ac.id, this.dragVector.snappedRunway.id);
            } else {
              this.engine.clearForIls(ac, this.dragVector.snappedRunway.id);
              this.onInteractionCommand?.();
            }
          } else if (this.dragVector.snappedFix && dragPx > 22) {
            this.engine.clearDirectFix(ac, this.dragVector.snappedFix.id);
            this.onInteractionCommand?.();
          } else if (dragPx > 24) {
            this.engine.setHeading(ac, this.dragVector.headingDeg);
            this.onInteractionCommand?.();
          }
        }
        this.dragVector = null;
        this.canvas.style.cursor = 'grab';
        return;
      }

      if (this.isPanning) {
        const movePx = Math.hypot(pt.x - this.panStartScreen.x, pt.y - this.panStartScreen.y);
        if (movePx < 5 && this.panButton === 2) {
          // Right-click cleanly cancels active tool or breaks taxiway chain!
          if (this.taxiAnchorPos) {
            this.taxiAnchorPos = null;
          } else if (this.toolMode !== 'normal') {
            this.toolMode = 'normal';
            this.draftRoute = null;
            this.draftGroundRouteNodeIds = [];
            this.onInteractionCommand?.();
          }
        } else if (movePx < 4 && e.button === 0 && this.toolMode === 'normal') {
          this.engine.selectAircraft(null);
          this.onSelectionChange?.(null);
        }
        this.isPanning = false;
        this.canvas.style.cursor = 'grab';
      }
    });

    this.canvas.addEventListener('dblclick', (e) => {
      if (this.toolMode !== 'normal') return;
      const pt = this.getCanvasPoint(e);
      const hitAc = this.hitTestAircraft(pt.x, pt.y);
      if (hitAc && hitAc.operation === 'ARR' && this.engine.isControllable(hitAc)) {
        this.engine.selectAircraft(hitAc.id);
        this.engine.clearForIls(hitAc);
        this.onSelectionChange?.(hitAc.id);
        this.onInteractionCommand?.();
      }
    });
  }

  public render(nowMs: number): void {
    const dtFrame = clamp((nowMs - this.lastRenderMs) / 1000, 0.001, 0.05);
    this.lastRenderMs = nowMs;

    // Smooth exponential camera glide
    if (this.targetCamera) {
      const t = 1 - Math.exp(-10 * dtFrame);
      this.camera.centerX += (this.targetCamera.centerX - this.camera.centerX) * t;
      this.camera.centerY += (this.targetCamera.centerY - this.camera.centerY) * t;
      this.camera.pxPerNm += (this.targetCamera.pxPerNm - this.camera.pxPerNm) * t;
      if (
        Math.abs(this.targetCamera.centerX - this.camera.centerX) < 0.01 &&
        Math.abs(this.targetCamera.centerY - this.camera.centerY) < 0.01 &&
        Math.abs(this.targetCamera.pxPerNm - this.camera.pxPerNm) < 0.2
      ) {
        this.camera = { ...this.targetCamera };
        this.targetCamera = null;
      }
    }

    const theme = SCOPE_THEMES[this.engine.airportMode] ?? SCOPE_THEMES.simple;
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    ctx.fillStyle = this.isAirportZoomed() ? theme.bgAirport : theme.bgRadar;
    ctx.fillRect(0, 0, this.width, this.height);

    if (this.layers.geo) {
      this.drawSeaAndCoast(ctx, theme, nowMs);
      this.drawRivers(ctx, nowMs);
    }

    if (this.layers.terrain) {
      this.drawTerrainZones(ctx);
    }

    if (this.layers.restricted) {
      this.drawRestrictedZones(ctx);
    }

    // In radar scale, draw weather & range rings below runways; when zoomed deeply into airport, keep weather super subtle
    if (this.layers.weather && !this.isAirportZoomed()) {
      this.drawWeatherLayer(ctx, nowMs);
    }

    if (this.layers.rings && !this.isAirportZoomed()) {
      this.drawRadarRings(ctx, nowMs, theme);
    }

    if ((this.layers.routes || this.draftRoute) && !this.isAirportZoomed()) {
      this.drawCustomRoutes(ctx);
    }

    // Detailed Airport Ground Network (Aprons, Jetbridges, Terminals, Taxiways, Painted Stands)
    if (this.engine.airportMode === 'advanced' && this.camera.pxPerNm >= 32) {
      this.drawAirportGroundInfrastructure(ctx, nowMs);
    }

    this.drawAirportsAndRunways(ctx, nowMs);

    // Draw ground nodes, hold-short bars & wig-wags on top of runways when zoomed into airport
    if (this.engine.airportMode === 'advanced' && this.camera.pxPerNm >= 55) {
      this.drawGroundNodesAndCustomRoutes(ctx, nowMs);
    }

    if (this.layers.fixes && !this.isAirportZoomed()) {
      this.drawFixes(ctx);
    }

    if (!this.isAirportZoomed()) {
      this.drawHoldingPatterns(ctx);
      this.drawStagedPreviewRay(ctx);
    }

    this.labelBoxes.clear();
    this.placedTagRects = [];
    this.drawAircraft(ctx, nowMs);
    this.updateAndDrawParticles(ctx, dtFrame);
    this.drawWorldPopups(ctx, nowMs);

    if (this.dragVector) {
      this.drawDragVector(ctx);
    }

    if (this.toolMode !== 'normal') {
      this.drawToolOverlay(ctx);
    }

    // Live circular Wind Compass & Runway Crosswind Vector Widget (radar scope)
    if (!this.isAirportZoomed()) {
      this.drawWindCompassWidget(ctx);
    }

    // Authentic Endless ATC top-left radar score/skill/wind HUD in Classic mode (below rush banner if active)
    if (this.engine.airportMode === 'classic' && !this.isAirportZoomed()) {
      this.drawClassicEndlessHud(ctx);
    }

    // Cached 1-blit CRT glass vignette & scanline finish
    if (this.vignetteCanvas) {
      ctx.drawImage(this.vignetteCanvas, 0, 0, this.width, this.height);
    }

    ctx.restore();
  }

  private updateAndDrawParticles(ctx: CanvasRenderingContext2D, dt: number): void {
    for (const p of this.fxPool) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const t = p.age / p.life;
      const scr = this.worldToScreen({ x: p.x, y: p.y });

      if (p.kind === 'ils_diamond') {
        const r = p.size + t * 24;
        ctx.beginPath();
        ctx.moveTo(scr.x, scr.y - r);
        ctx.lineTo(scr.x + r, scr.y);
        ctx.lineTo(scr.x, scr.y + r);
        ctx.lineTo(scr.x - r, scr.y);
        ctx.closePath();
        ctx.strokeStyle = this.hexToRgba(p.color, (1 - t) * 0.85);
        ctx.lineWidth = 2.0 * (1 - t * 0.5);
        ctx.stroke();
      } else if (p.kind === 'smoke') {
        const r = p.size + t * 11;
        ctx.beginPath();
        ctx.arc(scr.x, scr.y, r, 0, Math.PI * 2);
        ctx.fillStyle = this.hexToRgba(p.color, (1 - t) * 0.34);
        ctx.fill();
      } else {
        const r = p.size * (1 - t * 0.6);
        ctx.beginPath();
        ctx.arc(scr.x, scr.y, Math.max(0.8, r), 0, Math.PI * 2);
        ctx.fillStyle = this.hexToRgba(p.color, (1 - t) * 0.72);
        ctx.fill();
      }
    }
  }

  /** Crisp circular Wind Compass & Primary Runway Alignment Widget (bottom-left of radar) */
  private drawWindCompassWidget(ctx: CanvasRenderingContext2D): void {
    const cx = 46;
    const cy = this.height - 134;
    if (cy < 110) return;
    const r = 24;
    const w = this.engine.wind;
    const primRwy = this.engine.getActiveRunway();
    const rwWind = this.engine.weather.evaluateRunwayWind(primRwy.heading);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(7, 12, 20, 0.82)';
    ctx.fill();
    ctx.strokeStyle = rwWind.tailwindKt > 10 ? 'rgba(248, 113, 113, 0.65)' : 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Primary runway axis silhouette inside compass
    const rwyVec = headingToVec(primRwy.heading);
    ctx.beginPath();
    ctx.moveTo(cx - rwyVec.x * (r - 6), cy + rwyVec.y * (r - 6));
    ctx.lineTo(cx + rwyVec.x * (r - 6), cy - rwyVec.y * (r - 6));
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Wind arrow pointing FROM wind direction toward center
    const wVec = headingToVec(w.fromDeg);
    const tipX = cx + wVec.x * (r - 2);
    const tipY = cy - wVec.y * (r - 2);
    const tailX = cx - wVec.x * (r - 12);
    const tailY = cy + wVec.y * (r - 12);
    const arrowCol = rwWind.tailwindKt > 10 ? '#f87171' : rwWind.optimal ? '#4ade80' : '#38bdf8';

    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tailX, tailY);
    ctx.strokeStyle = arrowCol;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Wind arrowhead pointing inward (direction wind blows)
    const headAngle = Math.atan2(tailY - tipY, tailX - tipX);
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(tailX - Math.cos(headAngle - 0.5) * 6, tailY - Math.sin(headAngle - 0.5) * 6);
    ctx.lineTo(tailX - Math.cos(headAngle + 0.5) * 6, tailY - Math.sin(headAngle + 0.5) * 6);
    ctx.closePath();
    ctx.fillStyle = arrowCol;
    ctx.fill();

    // Cardinal N marker + wind readout
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.font = '700 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, cy - r + 4);

    ctx.fillStyle = arrowCol;
    ctx.font = '700 8.5px "JetBrains Mono", monospace';
    ctx.fillText(`${formatHeading(w.fromDeg)}°/${Math.round(w.speedKt)}kt`, cx, cy + r + 15);
    const compTxt =
      rwWind.tailwindKt > 4
        ? `COLA ${Math.round(rwWind.tailwindKt)}kt`
        : rwWind.crosswindKt > 12
          ? `X-WND ${Math.round(rwWind.crosswindKt)}kt`
          : `CARA ${Math.round(rwWind.headwindKt)}kt`;
    ctx.fillStyle = rwWind.tailwindKt > 10 ? '#fca5a5' : rwWind.optimal ? '#86efac' : '#94a3b8';
    ctx.font = '600 7.5px "JetBrains Mono", monospace';
    ctx.fillText(compTxt, cx, cy + r + 24);
    ctx.restore();
  }

  private drawWorldPopups(ctx: CanvasRenderingContext2D, nowMs: number): void {
    if (this.worldPopups.length === 0) return;
    const alive: ActiveWorldPopup[] = [];
    ctx.save();
    for (const pop of this.worldPopups) {
      const elapsed = nowMs - pop.createdMs;
      if (elapsed >= pop.durationMs) continue;
      alive.push(pop);
      const t = clamp(elapsed / pop.durationMs, 0, 1);
      const easeOut = 1 - (1 - t) * (1 - t);
      const alpha = t < 0.72 ? 1 : 1 - (t - 0.72) / 0.28;
      const scr = this.worldToScreen(pop.pos);

      if (pop.kind === 'ripple') {
        const ringR = 8 + easeOut * 34;
        ctx.beginPath();
        ctx.arc(scr.x, scr.y, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = this.hexToRgba(pop.color, (1 - t) * 0.75);
        ctx.lineWidth = 2.0 * (1 - t * 0.5);
        ctx.stroke();
      }

      const fy = scr.y - 12 - easeOut * 28;
      ctx.font = '700 10.5px "JetBrains Mono", monospace';
      const tw = ctx.measureText(pop.text).width;
      const bw = tw + 12;
      ctx.fillStyle = `rgba(7, 12, 20, ${alpha * 0.88})`;
      ctx.fillRect(scr.x - bw / 2, fy - 11, bw, 17);
      ctx.strokeStyle = this.hexToRgba(pop.color, alpha * 0.85);
      ctx.lineWidth = 1;
      ctx.strokeRect(scr.x - bw / 2, fy - 11, bw, 17);
      ctx.fillStyle = this.hexToRgba(pop.color, alpha);
      ctx.textAlign = 'center';
      ctx.fillText(pop.text, scr.x, fy + 1);
    }
    ctx.restore();
    this.worldPopups = alive;
  }

  private drawClassicEndlessHud(ctx: CanvasRenderingContext2D): void {
    const cs = this.engine.classicScore;
    const w = this.engine.wind;
    const x = 14;
    const y = this.engine.rushWave.phase === 'CALM' ? 14 : 44;
    ctx.save();
    ctx.fillStyle = 'rgba(4, 10, 7, 0.78)';
    ctx.fillRect(x - 6, y - 4, 168, 56);
    ctx.strokeStyle = 'rgba(94, 240, 53, 0.34)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 6, y - 4, 168, 56);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#a3e635';
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillText(`score ${cs.score.toFixed(1)}`, x + 2, y + 12);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText(`skill ${cs.skill.toFixed(1)}`, x + 2, y + 29);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 10.5px "JetBrains Mono", monospace';
    ctx.fillText(`wind ${formatHeading(w.fromDeg)}/${String(Math.round(w.speedKt)).padStart(2, '0')}KT`, x + 2, y + 45);
    ctx.restore();
  }

  // ================= PRECISION CAD SNAP HELPERS (90° / 45° / RUNWAY-ALIGNED) =================
  private getGroundBaseAxisDeg(): number {
    if (!this.groundConfig.snapToRunwayAxis) return 0;
    return this.engine.map.airports[0]?.runways[0]?.heading ?? 0;
  }

  private resolveGroundTaxiSnap(rawWorld: Vec2): {
    pos: Vec2;
    snappedNode: GroundNode | null;
    angleTag: string;
    guideFrom?: Vec2;
    guideTo?: Vec2;
  } {
    const snapNm = Math.max(0.048, 16 / this.camera.pxPerNm);
    const directNode = this.engine.ground.findNearestNode(rawWorld, snapNm);
    if (directNode) {
      return { pos: { ...directNode.pos }, snappedNode: directNode, angleTag: `NODO ${directNode.label}` };
    }

    const mode = this.groundConfig.snapMode;
    const baseDeg = this.getGroundBaseAxisDeg();
    let pos = { ...rawWorld };
    let angleTag = 'LIBRE';
    let guideFrom: Vec2 | undefined;
    let guideTo: Vec2 | undefined;

    if (this.taxiAnchorPos && mode !== 'free') {
      const stepDeg = mode === '90' ? 90 : 45;
      const rawDist = distanceNm(this.taxiAnchorPos, rawWorld);
      if (rawDist > 0.015) {
        const rawHdg = bearingDeg(this.taxiAnchorPos, rawWorld);
        const rel = normalizeHeading(rawHdg - baseDeg);
        const snappedRel = Math.round(rel / stepDeg) * stepDeg % 360;
        const lockedHdg = normalizeHeading(baseDeg + snappedRel);
        const dir = headingToVec(lockedHdg);

        // Project rawWorld cleanly onto the locked ray
        const projLen = Math.max(
          0.03,
          (rawWorld.x - this.taxiAnchorPos.x) * dir.x + (rawWorld.y - this.taxiAnchorPos.y) * dir.y
        );
        pos = {
          x: this.taxiAnchorPos.x + dir.x * projLen,
          y: this.taxiAnchorPos.y + dir.y * projLen,
        };

        // Orthogonal alignment snap to nearby existing nodes so parallel rows line up flush!
        const perp = headingToVec(normalizeHeading(lockedHdg + 90));
        let bestAlignDiff = 0.042;
        let alignedNode: GroundNode | null = null;
        for (const n of this.engine.ground.nodes) {
          if (distanceNm(n.pos, this.taxiAnchorPos) < 0.04) continue;
          const dxN = n.pos.x - pos.x;
          const dyN = n.pos.y - pos.y;
          const alongDiff = dxN * dir.x + dyN * dir.y;
          const perpDist = Math.abs(dxN * perp.x + dyN * perp.y);
          if (Math.abs(alongDiff) < bestAlignDiff && perpDist < 1.6) {
            bestAlignDiff = Math.abs(alongDiff);
            alignedNode = n;
          }
        }
        if (alignedNode) {
          const alongToNode =
            (alignedNode.pos.x - this.taxiAnchorPos.x) * dir.x +
            (alignedNode.pos.y - this.taxiAnchorPos.y) * dir.y;
          if (alongToNode > 0.03) {
            pos = {
              x: this.taxiAnchorPos.x + dir.x * alongToNode,
              y: this.taxiAnchorPos.y + dir.y * alongToNode,
            };
            guideFrom = alignedNode.pos;
            guideTo = pos;
          }
        }

        // Check if snapped point lands directly onto an existing node!
        const postNode = this.engine.ground.findNearestNode(pos, 0.045);
        if (postNode) {
          return {
            pos: { ...postNode.pos },
            snappedNode: postNode,
            angleTag: `${snappedRel}° · ${postNode.label}`,
            guideFrom,
            guideTo,
          };
        }

        // Or snap onto an existing taxiway edge for a clean 90° T-junction!
        const nearEdge = this.engine.ground.findEdgeNear(pos, 0.038);
        if (nearEdge) {
          const na = this.engine.ground.getNodeById(nearEdge.fromNodeId);
          const nb = this.engine.ground.getNodeById(nearEdge.toNodeId);
          if (na && nb) {
            const edx = nb.pos.x - na.pos.x;
            const edy = nb.pos.y - na.pos.y;
            const lenSq = edx * edx + edy * edy;
            if (lenSq > 1e-6) {
              const u = clamp(((pos.x - na.pos.x) * edx + (pos.y - na.pos.y) * edy) / lenSq, 0.08, 0.92);
              pos = { x: na.pos.x + edx * u, y: na.pos.y + edy * u };
            }
          }
        }

        angleTag =
          snappedRel === 0 || snappedRel === 180
            ? '0° PARALELA'
            : snappedRel === 90 || snappedRel === 270
              ? '90° PERP'
              : `${snappedRel}° DIAG`;
      }
    } else if (!this.taxiAnchorPos) {
      // Snap start point onto existing taxiway edge if hovering close
      const nearEdge = this.engine.ground.findEdgeNear(rawWorld, 0.038);
      if (nearEdge) {
        const na = this.engine.ground.getNodeById(nearEdge.fromNodeId);
        const nb = this.engine.ground.getNodeById(nearEdge.toNodeId);
        if (na && nb) {
          const edx = nb.pos.x - na.pos.x;
          const edy = nb.pos.y - na.pos.y;
          const lenSq = edx * edx + edy * edy;
          if (lenSq > 1e-6) {
            const u = clamp(((rawWorld.x - na.pos.x) * edx + (rawWorld.y - na.pos.y) * edy) / lenSq, 0.08, 0.92);
            pos = { x: na.pos.x + edx * u, y: na.pos.y + edy * u };
            angleTag = 'EMPALME T';
          }
        }
      }
    }

    return { pos, snappedNode: null, angleTag, guideFrom, guideTo };
  }

  private resolveStandOrTerminalSnap(rawWorld: Vec2): Vec2 {
    if (this.groundConfig.snapMode === 'free') return rawWorld;
    const primaryRwy = this.engine.map.airports[0]?.runways[0];
    if (!primaryRwy) return rawWorld;
    const baseDeg = this.getGroundBaseAxisDeg();
    // Keep stand/terminal oriented cleanly relative to runway unless player explicitly rotated
    const fwd = headingToVec(baseDeg);
    const perp = headingToVec(normalizeHeading(baseDeg + 90));
    const dx = rawWorld.x - primaryRwy.threshold.x;
    const dy = rawWorld.y - primaryRwy.threshold.y;
    const gridNm = 0.035;
    const u = Math.round((dx * fwd.x + dy * fwd.y) / gridNm) * gridNm;
    const v = Math.round((dx * perp.x + dy * perp.y) / gridNm) * gridNm;
    return {
      x: primaryRwy.threshold.x + fwd.x * u + perp.x * v,
      y: primaryRwy.threshold.y + fwd.y * u + perp.y * v,
    };
  }

  // ================= AIRPORT SURFACE REALISM RENDERER (ICAO ANNEX 14) =================
  private drawAirportGroundInfrastructure(ctx: CanvasRenderingContext2D, nowMs: number): void {
    const g = this.engine.ground;
    const px = this.camera.pxPerNm;
    const primary = this.engine.map.airports[0];

    // -1. Graded Airfield Safety Strip & Mowed Turf Pad around active runways (no lonely black void!)
    if (px >= 55 && primary) {
      for (const rwy of primary.runways) {
        if (!rwy.active) continue;
        const pStart = this.worldToScreen(rwy.threshold);
        const pEnd = this.worldToScreen(rwy.oppositeEnd);
        const dx = pEnd.x - pStart.x;
        const dy = pEnd.y - pStart.y;
        const lenPx = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const stripHalfW = Math.max(24, 0.145 * px);
        const padExt = Math.max(18, 0.095 * px);

        ctx.save();
        ctx.translate(pStart.x, pStart.y);
        ctx.rotate(angle);
        ctx.fillStyle = '#0c1813';
        ctx.fillRect(-padExt, -stripHalfW, lenPx + padExt * 2, stripHalfW * 2);

        // Subtle mowed airfield grass bands
        ctx.fillStyle = 'rgba(28, 72, 48, 0.13)';
        const stripeW = Math.max(14, px * 0.08);
        for (let sx = -padExt; sx < lenPx + padExt; sx += stripeW * 2) {
          ctx.fillRect(sx, -stripHalfW, stripeW, stripHalfW * 2);
        }
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.11)';
        ctx.lineWidth = 1;
        ctx.strokeRect(-padExt, -stripHalfW, lenPx + padExt * 2, stripHalfW * 2);
        ctx.restore();
      }
    }

    // Subtle runway-aligned CAD construction grid when zoomed in & building!
    if (px >= 100 && (this.isGroundToolActive() || px >= 150)) {
      const refRwy = primary?.runways[0];
      const origin = this.worldToScreen(refRwy ? refRwy.threshold : { x: 0, y: 0 });
      const gridAngle = this.groundConfig.snapToRunwayAxis && refRwy ? (refRwy.heading - 90) * DEG_TO_RAD : 0;
      ctx.save();
      ctx.translate(origin.x, origin.y);
      ctx.rotate(gridAngle);
      ctx.strokeStyle = this.isGroundToolActive() ? 'rgba(56, 189, 248, 0.075)' : 'rgba(148, 163, 184, 0.035)';
      ctx.lineWidth = 1;
      const stepPx = Math.max(18, 0.14 * px);
      const span = Math.max(this.width, this.height) * 1.4;
      ctx.beginPath();
      for (let x = -span; x <= span; x += stepPx) {
        ctx.moveTo(x, -span);
        ctx.lineTo(x, span);
      }
      for (let y = -span; y <= span; y += stepPx) {
        ctx.moveTo(-span, y);
        ctx.lineTo(span, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 0. Concrete Apron Pads around terminals + stands (LOD >= 65)
    if (px >= 65) {
      for (const term of g.terminals) {
        const p = this.worldToScreen(term.pos);
        const wPx = (term.widthNm + 0.28) * px;
        const hPx = (term.heightNm + 0.34) * px;
        const angleRad = (term.rotationDeg - 90) * DEG_TO_RAD;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(angleRad);
        ctx.fillStyle = 'rgba(42, 54, 68, 0.56)';
        ctx.fillRect(-wPx / 2, -hPx / 2, wPx, hPx);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = 1;
        ctx.strokeRect(-wPx / 2, -hPx / 2, wPx, hPx);
        ctx.restore();
      }
    }

    // 1. Unified Multi-Pass Curved-Fillet Taxiways + Authentic ICAO Blue Edge & Green/Yellow Centerline Lights!
    // Build adjacency map so junctions get smooth paved fillets & curved Bézier centerlines!
    const nodeAdj = new Map<string, { edge: (typeof g.edges)[number]; other: GroundNode }[]>();
    for (const edge of g.edges) {
      const a = g.getNodeById(edge.fromNodeId);
      const b = g.getNodeById(edge.toNodeId);
      if (!a || !b) continue;
      if (!nodeAdj.has(a.id)) nodeAdj.set(a.id, []);
      if (!nodeAdj.has(b.id)) nodeAdj.set(b.id, []);
      nodeAdj.get(a.id)!.push({ edge, other: b });
      nodeAdj.get(b.id)!.push({ edge, other: a });
    }

    const edgeWidthPx = (cat: WakeCategory): number =>
      Math.max(6, (cat === 'HEAVY' ? 0.056 : cat === 'MEDIUM' ? 0.042 : 0.03) * px);

    // PASS 1A: Outer paved asphalt shoulder (unified dark border with rounded junctions)
    for (const edge of g.edges) {
      const a = g.getNodeById(edge.fromNodeId);
      const b = g.getNodeById(edge.toNodeId);
      if (!a || !b) continue;
      const pa = this.worldToScreen(a.pos);
      const pb = this.worldToScreen(b.pos);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.strokeStyle = '#131c26';
      ctx.lineWidth = edgeWidthPx(edge.maxCategory) + Math.max(4, px * 0.022);
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // PASS 1B: Curved paved corner fillets at every junction (swept wide apron flares!)
    if (px >= 75) {
      for (const [nodeId, adj] of nodeAdj.entries()) {
        if (adj.length < 2) continue;
        const centerNode = g.getNodeById(nodeId);
        if (!centerNode) continue;
        const pc = this.worldToScreen(centerNode.pos);
        const maxW = Math.max(...adj.map((item) => edgeWidthPx(item.edge.maxCategory)));
        const filletPx = clamp(maxW * 1.15, 8, 28);

        for (let i = 0; i < adj.length; i++) {
          for (let j = i + 1; j < adj.length; j++) {
            const p1 = this.worldToScreen(adj[i].other.pos);
            const p2 = this.worldToScreen(adj[j].other.pos);
            const d1 = Math.hypot(p1.x - pc.x, p1.y - pc.y);
            const d2 = Math.hypot(p2.x - pc.x, p2.y - pc.y);
            if (d1 < 8 || d2 < 8) continue;
            const f1 = Math.min(0.45, filletPx / d1);
            const f2 = Math.min(0.45, filletPx / d2);
            const q1x = pc.x + (p1.x - pc.x) * f1;
            const q1y = pc.y + (p1.y - pc.y) * f1;
            const q2x = pc.x + (p2.x - pc.x) * f2;
            const q2y = pc.y + (p2.y - pc.y) * f2;
            ctx.beginPath();
            ctx.moveTo(q1x, q1y);
            ctx.quadraticCurveTo(pc.x, pc.y, q2x, q2y);
            ctx.strokeStyle = '#212e3e';
            ctx.lineWidth = maxW * 0.96;
            ctx.lineCap = 'round';
            ctx.stroke();
          }
        }
      }
    }

    // PASS 2: Inner taxiway asphalt surface + ICAO double-yellow edge stripes + cobalt blue edge lights!
    for (const edge of g.edges) {
      const a = g.getNodeById(edge.fromNodeId);
      const b = g.getNodeById(edge.toNodeId);
      if (!a || !b) continue;
      const pa = this.worldToScreen(a.pos);
      const pb = this.worldToScreen(b.pos);
      const wPx = edgeWidthPx(edge.maxCategory);

      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.strokeStyle =
        edge.maxCategory === 'HEAVY'
          ? '#273647'
          : edge.maxCategory === 'MEDIUM'
            ? '#212e3e'
            : '#1c2836';
      ctx.lineWidth = wPx;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Double-yellow taxiway edge markings + ICAO Cobalt Blue Edge Lights (LOD >= 90)
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const segPx = Math.hypot(dx, dy);
      if (px >= 90 && segPx > 14) {
        const nx = -dy / segPx;
        const ny = dx / segPx;
        const trim = Math.min(segPx * 0.25, wPx * 0.65);
        const sx = pa.x + (dx / segPx) * trim;
        const sy = pa.y + (dy / segPx) * trim;
        const ex = pb.x - (dx / segPx) * trim;
        const ey = pb.y - (dy / segPx) * trim;
        const edgeOff = wPx * 0.43;

        // Subtle continuous yellow taxiway edge lines
        ctx.strokeStyle = edge.maxCategory === 'HEAVY' ? 'rgba(250, 204, 21, 0.5)' : 'rgba(234, 179, 8, 0.34)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(sx + nx * edgeOff, sy + ny * edgeOff);
        ctx.lineTo(ex + nx * edgeOff, ey + ny * edgeOff);
        ctx.moveTo(sx - nx * edgeOff, sy - ny * edgeOff);
        ctx.lineTo(ex - nx * edgeOff, ey - ny * edgeOff);
        ctx.stroke();

        // Authentic ICAO Cobalt Blue Taxiway Edge Lights on both outer shoulders!
        const lightOff = wPx * 0.54;
        const lightStep = clamp(px * 0.085, 16, 30);
        const count = Math.max(1, Math.floor((segPx - trim * 2) / lightStep));
        for (let k = 0; k <= count; k++) {
          const frac = count === 0 ? 0.5 : k / count;
          const bx = sx + (ex - sx) * frac;
          const by = sy + (ey - sy) * frac;
          for (const side of [-1, 1]) {
            const lx = bx + nx * lightOff * side;
            const ly = by + ny * lightOff * side;
            ctx.fillStyle = 'rgba(59, 130, 246, 0.32)';
            ctx.beginPath();
            ctx.arc(lx, ly, 2.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#93c5fd';
            ctx.beginPath();
            ctx.arc(lx, ly, 1.0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // PASS 3: Smooth Curved Yellow Centerlines (Quadratic Bézier fillets through junctions) + ICAO Centerline Lights!
    for (const edge of g.edges) {
      const a = g.getNodeById(edge.fromNodeId);
      const b = g.getNodeById(edge.toNodeId);
      if (!a || !b) continue;
      const pa = this.worldToScreen(a.pos);
      const pb = this.worldToScreen(b.pos);
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const segPx = Math.hypot(dx, dy);
      if (segPx < 2) continue;

      const trimA = (nodeAdj.get(a.id)?.length ?? 0) >= 2 ? Math.min(segPx * 0.35, Math.max(7, px * 0.032)) : 0;
      const trimB = (nodeAdj.get(b.id)?.length ?? 0) >= 2 ? Math.min(segPx * 0.35, Math.max(7, px * 0.032)) : 0;
      const sx = pa.x + (dx / segPx) * trimA;
      const sy = pa.y + (dy / segPx) * trimA;
      const ex = pb.x - (dx / segPx) * trimB;
      const ey = pb.y - (dy / segPx) * trimB;

      // Yellow taxiway centerline paint
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.strokeStyle = edge.isRapidExit
        ? '#facc15'
        : edge.maxCategory === 'LIGHT'
          ? 'rgba(250, 204, 21, 0.78)'
          : '#eab308';
      ctx.lineWidth = edge.maxCategory === 'HEAVY' ? 1.8 : 1.3;
      if (!edge.oneWay) ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      // ICAO Centerline Lights: Alternating GREEN/YELLOW for 30° Rapid Exit Taxiways, steady GREEN for normal taxiways!
      if (px >= 85 && segPx > 14) {
        const lStep = edge.isRapidExit ? clamp(px * 0.042, 8, 15) : clamp(px * 0.075, 14, 24);
        const count = Math.max(2, Math.floor(segPx / lStep));
        for (let k = 1; k < count; k++) {
          const t = k / count;
          const lx = pa.x + dx * t;
          const ly = pa.y + dy * t;
          // ICAO Annex 14 RET Rule: first light green (near runway), alternating green/yellow, last light yellow!
          const isYellow = edge.isRapidExit ? (k === count - 1 ? true : k % 2 === 0) : false;
          ctx.fillStyle = isYellow ? 'rgba(250, 204, 21, 0.34)' : 'rgba(34, 197, 94, 0.28)';
          ctx.beginPath();
          ctx.arc(lx, ly, edge.isRapidExit ? 2.6 : 2.0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = isYellow ? '#fef08a' : '#4ade80';
          ctx.beginPath();
          ctx.arc(lx, ly, edge.isRapidExit ? 1.2 : 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Subtle, tasteful unidirectional chevron indicators (cleaner & more realistic than big cartoon arrows)
      if (edge.oneWay && px >= 95 && segPx > 32) {
        const ang = Math.atan2(dy, dx);
        const mx = (pa.x + pb.x) / 2;
        const my = (pa.y + pb.y) / 2;
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(ang);
        ctx.strokeStyle = edge.isRapidExit ? 'rgba(134, 239, 172, 0.85)' : 'rgba(254, 240, 138, 0.52)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(-3.2, -2.8);
        ctx.lineTo(2.4, 0);
        ctx.lineTo(-3.2, 2.8);
        ctx.stroke();
        ctx.restore();
      }
    }

    // PASS 3B: Smooth Quadratic Bézier Centerline Arcs through every junction (ZERO sharp corners!)
    for (const [nodeId, adj] of nodeAdj.entries()) {
      if (adj.length < 2) continue;
      const centerNode = g.getNodeById(nodeId);
      if (!centerNode) continue;
      const pc = this.worldToScreen(centerNode.pos);
      const trimPx = Math.max(7, px * 0.032);

      for (let i = 0; i < adj.length; i++) {
        for (let j = i + 1; j < adj.length; j++) {
          const p1 = this.worldToScreen(adj[i].other.pos);
          const p2 = this.worldToScreen(adj[j].other.pos);
          const d1 = Math.hypot(p1.x - pc.x, p1.y - pc.y);
          const d2 = Math.hypot(p2.x - pc.x, p2.y - pc.y);
          if (d1 < 6 || d2 < 6) continue;
          const f1 = Math.min(0.35, trimPx / d1);
          const f2 = Math.min(0.35, trimPx / d2);
          ctx.beginPath();
          ctx.moveTo(pc.x + (p1.x - pc.x) * f1, pc.y + (p1.y - pc.y) * f1);
          ctx.quadraticCurveTo(pc.x, pc.y, pc.x + (p2.x - pc.x) * f2, pc.y + (p2.y - pc.y) * f2);
          ctx.strokeStyle = '#eab308';
          ctx.lineWidth = 1.3;
          ctx.stroke();
        }
      }
    }

    // 2. Terminals (exterior architecture + roof skylights + telescoping jetbridges + rotating tower beacon!)
    for (const term of g.terminals) {
      const p = this.worldToScreen(term.pos);
      const wPx = term.widthNm * px;
      const hPx = term.heightNm * px;
      const angleRad = (term.rotationDeg - 90) * DEG_TO_RAD;

      // Procedural Telescoping Jetbridges from terminal to nearby stands (LOD >= 85)
      if (px >= 85) {
        for (const stand of g.stands) {
          if (!stand.nearTerminal) continue;
          if (distanceNm(term.pos, stand.pos) > Math.max(term.widthNm, term.heightNm) * 0.95 + 0.14) continue;
          const sp = this.worldToScreen(stand.pos);
          const isOcc = Boolean(stand.occupiedByAircraftId);
          const ux = Math.cos(angleRad);
          const uy = Math.sin(angleRad);
          const relX = sp.x - p.x;
          const relY = sp.y - p.y;
          const proj = clamp(relX * ux + relY * uy, -wPx * 0.42, wPx * 0.42);
          const rootX = p.x + ux * proj;
          const rootY = p.y + uy * proj;
          const dx = sp.x - rootX;
          const dy = sp.y - rootY;
          const distPx = Math.hypot(dx, dy);
          if (distPx < 8) continue;
          const endFrac = isOcc ? 0.78 : 0.52;
          const tipX = rootX + dx * endFrac;
          const tipY = rootY + dy * endFrac;

          ctx.beginPath();
          ctx.moveTo(rootX, rootY);
          ctx.lineTo(tipX, tipY);
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
          ctx.lineWidth = Math.max(3.5, px * 0.022) + 2;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(rootX, rootY);
          ctx.lineTo(tipX, tipY);
          ctx.strokeStyle = isOcc ? '#38bdf8' : '#64748b';
          ctx.lineWidth = Math.max(2.6, px * 0.017);
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(tipX, tipY, Math.max(2.4, px * 0.012), 0, Math.PI * 2);
          ctx.fillStyle = isOcc ? '#e0f2fe' : '#94a3b8';
          ctx.fill();
        }
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angleRad);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.fillRect(-wPx / 2 + 4, -hPx / 2 + 4, wPx, hPx);

      ctx.fillStyle = '#1b2636';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-wPx / 2, -hPx / 2, wPx, hPx);
      ctx.strokeRect(-wPx / 2, -hPx / 2, wPx, hPx);

      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.fillRect(-wPx / 2 + 5, -hPx / 2 + 4, wPx - 10, hPx * 0.3);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.1)';
      ctx.fillRect(-wPx / 2 + 5, hPx * 0.12, wPx - 10, hPx * 0.24);

      ctx.fillStyle = '#f8fafc';
      ctx.font = `700 ${clamp(px * 0.038, 9, 13)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (Math.cos(angleRad) < 0) ctx.rotate(Math.PI);
      ctx.fillText(term.name, 0, -hPx * 0.14);
      ctx.restore();
    }

    // Rotating Dual-Beam Airport Control Tower Beacon atop primary terminal (LOD >= 75)
    if (px >= 75 && g.terminals.length > 0) {
      const tp = this.worldToScreen(g.terminals[0].pos);
      const beaconAng = (nowMs * 0.0022) % (Math.PI * 2);
      const beamLen = clamp(px * 0.24, 24, 64);
      ctx.save();
      ctx.translate(tp.x, tp.y);
      ctx.rotate(beaconAng);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, beamLen, -0.22, 0.22);
      ctx.closePath();
      ctx.fillStyle = 'rgba(74, 222, 128, 0.13)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, beamLen, Math.PI - 0.22, Math.PI + 0.22);
      ctx.closePath();
      ctx.fillStyle = 'rgba(248, 250, 252, 0.11)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#4ade80';
      ctx.fill();
      ctx.restore();
    }

    // 3. Painted Parking Stand Bays (chamfered safety box + yellow lead-in & T-stop bar + turnaround ring!)
    for (const stand of g.stands) {
      const p = this.worldToScreen(stand.pos);
      const rNm = stand.maxCategory === 'HEAVY' ? 0.044 : stand.maxCategory === 'MEDIUM' ? 0.034 : 0.025;
      const rPx = Math.max(6, rNm * px);
      const connected = g.isStandConnected(stand);

      const isOcc = Boolean(stand.occupiedByAircraftId);
      const isRes = Boolean(stand.reservedByAircraftId);

      const bayStroke = !connected
        ? '#f87171'
        : isOcc
          ? '#38bdf8'
          : isRes
            ? '#facc15'
            : '#34d399';
      const bayFill = !connected
        ? 'rgba(127, 29, 29, 0.3)'
        : isOcc
          ? 'rgba(14, 116, 144, 0.34)'
          : isRes
            ? 'rgba(202, 138, 4, 0.26)'
            : 'rgba(16, 185, 129, 0.14)';

      if (px >= 70) {
        // Painted chamfered safety bay + yellow lead-in line + T-stop bar
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(stand.headingDeg * DEG_TO_RAD);
        const bw = rPx * 1.05;
        const bh = rPx * 1.12;
        const cut = rPx * 0.3;
        ctx.beginPath();
        ctx.moveTo(-bw + cut, -bh);
        ctx.lineTo(bw - cut, -bh);
        ctx.lineTo(bw, -bh + cut);
        ctx.lineTo(bw, bh);
        ctx.lineTo(-bw, bh);
        ctx.lineTo(-bw, -bh + cut);
        ctx.closePath();
        ctx.fillStyle = bayFill;
        ctx.fill();
        ctx.strokeStyle = bayStroke;
        ctx.lineWidth = 1.4;
        if (!connected) ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Yellow nosewheel lead-in centerline & T-stop bar
        ctx.beginPath();
        ctx.moveTo(0, bh * 0.92);
        ctx.lineTo(0, -bh * 0.42);
        ctx.moveTo(-bw * 0.36, -bh * 0.42);
        ctx.lineTo(bw * 0.36, -bh * 0.42);
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, rPx, 0, Math.PI * 2);
        ctx.fillStyle = bayFill;
        ctx.fill();
        ctx.strokeStyle = bayStroke;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      // Turnaround progress ring + animated ground service vehicles (fuel truck + catering tug) when occupied!
      if (isOcc) {
        const occAc = this.engine.getAircraftById(stand.occupiedByAircraftId);
        if (occAc?.ground && occAc.ground.turnaroundTotalSec > 0) {
          const frac = clamp(
            1 - occAc.ground.turnaroundRemainingSec / occAc.ground.turnaroundTotalSec,
            0,
            1
          );
          ctx.beginPath();
          ctx.arc(p.x, p.y, rPx + 4, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
          ctx.strokeStyle = '#4ade80';
          ctx.lineWidth = 2.4;
          ctx.stroke();

          if (px >= 100) {
            const phase = (nowMs * 0.0011 + stand.pos.x * 9) % (Math.PI * 2);
            const orbitR = rPx * 0.78;
            // Yellow fuel truck
            const fx = p.x + Math.cos(phase) * orbitR;
            const fy = p.y + Math.sin(phase) * orbitR;
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            ctx.fillRect(fx - 2.2, fy - 1.2, 5.2, 3.2);
            ctx.fillStyle = '#facc15';
            ctx.fillRect(fx - 3, fy - 2, 5, 3);
            // White catering / pushback tug opposite side
            const cx2 = p.x + Math.cos(phase + Math.PI * 0.85) * orbitR;
            const cy2 = p.y + Math.sin(phase + Math.PI * 0.85) * orbitR;
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            ctx.fillRect(cx2 - 2.2, cy2 - 1.2, 5.2, 3.2);
            ctx.fillStyle = '#e2e8f0';
            ctx.fillRect(cx2 - 3, cy2 - 2, 5, 3);
          }
        }
      }

      if (px >= 95) {
        const catShort = stand.maxCategory[0];
        ctx.fillStyle = !connected ? '#fca5a5' : '#e2e8f0';
        ctx.font = '700 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${stand.name}(${catShort})`, p.x, p.y + rPx + 12);
      }
    }
  }

  private drawGroundNodesAndCustomRoutes(ctx: CanvasRenderingContext2D, nowMs: number): void {
    const g = this.engine.ground;
    const wigWagPhase = Math.floor(nowMs / 480) % 2;

    // Draw saved custom ground routes (subtle teal/amber) and draft ground route (vivid yellow)
    const drawNodeChain = (nodeIds: string[], color: string, width: number) => {
      if (nodeIds.length < 2) return;
      ctx.beginPath();
      let started = false;
      for (const nid of nodeIds) {
        const n = g.getNodeById(nid);
        if (!n) continue;
        const s = this.worldToScreen(n.pos);
        if (!started) { ctx.moveTo(s.x, s.y); started = true; }
        else ctx.lineTo(s.x, s.y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    };

    for (const gr of g.customGroundRoutes) {
      drawNodeChain(
        gr.nodeIds,
        gr.kind === 'ARR_EXIT' ? 'rgba(56, 189, 248, 0.5)' : 'rgba(232, 121, 249, 0.5)',
        2.5
      );
    }
    if (this.draftGroundRouteNodeIds.length > 0) {
      drawNodeChain(this.draftGroundRouteNodeIds, '#facc15', 3.2);
    }

    // Pulsing Green Centerline Lead-On Lights chasing along active TAXI_IN / TAXI_OUT aircraft paths!
    if (this.camera.pxPerNm >= 85) {
      const pulseIdx = Math.floor(nowMs / 115) % 6;
      for (const ac of this.engine.aircraft) {
        if ((ac.status !== 'TAXI_IN' && ac.status !== 'TAXI_OUT') || !ac.ground) continue;
        const ids = ac.ground.pathNodeIds;
        let dotStep = 0;
        for (let k = Math.max(0, ac.ground.pathIndex - 1); k < ids.length - 1; k++) {
          const na = g.getNodeById(ids[k]);
          const nb = g.getNodeById(ids[k + 1]);
          if (!na || !nb) continue;
          const pa = this.worldToScreen(na.pos);
          const pb = this.worldToScreen(nb.pos);
          const segPx = Math.hypot(pb.x - pa.x, pb.y - pa.y);
          const count = Math.max(2, Math.min(12, Math.floor(segPx / 16)));
          for (let s = 1; s <= count; s++) {
            const f = s / (count + 1);
            const lx = pa.x + (pb.x - pa.x) * f;
            const ly = pa.y + (pb.y - pa.y) * f;
            const lit = (dotStep % 6) === pulseIdx;
            ctx.beginPath();
            ctx.arc(lx, ly, lit ? 2.4 : 1.4, 0, Math.PI * 2);
            ctx.fillStyle = lit ? '#86efac' : 'rgba(74, 222, 128, 0.36)';
            ctx.fill();
            dotStep++;
          }
        }
      }
    }

    // Draw Properly Offset ICAO Pattern-A Hold-Short Bars + Wig-Wags + Red Stop Bars + Airfield Signage!
    // (Stepped off the runway shoulder along the connecting taxiway — NEVER covering runway numbers!)
    const buildingNow = this.isGroundToolActive();
    for (const node of g.nodes) {
      if (node.kind === 'stand') continue;
      if (node.kind === 'taxi' && !buildingNow) continue;
      const p = this.worldToScreen(node.pos);

      if (node.kind === 'runway_entry' || node.kind === 'runway_exit') {
        const isEntry = node.kind === 'runway_entry';
        const isRapid = node.exitType === 'rapid';
        // Find connected taxiway direction so we place Hold-Short markings & ICAO sign cleanly OFF the runway pavement!
        const connEdge = g.edges.find((e) => e.fromNodeId === node.id || e.toNodeId === node.id);
        const otherNode = connEdge
          ? g.getNodeById(connEdge.fromNodeId === node.id ? connEdge.toNodeId : connEdge.fromNodeId)
          : null;

        if (otherNode && this.camera.pxPerNm >= 85) {
          const po = this.worldToScreen(otherNode.pos);
          const dtx = po.x - p.x;
          const dty = po.y - p.y;
          const distPx = Math.hypot(dtx, dty);
          if (distPx > 10) {
            const ux = dtx / distPx;
            const uy = dty / distPx;
            // Offset clear of runway pavement & shoulder!
            const holdOffPx = Math.min(distPx * 0.45, Math.max(14, 0.068 * this.camera.pxPerNm));
            const hx = p.x + ux * holdOffPx;
            const hy = p.y + uy * holdOffPx;
            const ang = Math.atan2(uy, ux);
            const rwyBusy = node.runwayId ? this.engine.isRunwayOccupied(node.runwayId) : false;

            ctx.save();
            ctx.translate(hx, hy);
            ctx.rotate(ang);
            // ICAO Pattern A Holding Position Marking:
            // 2 solid yellow lines on RUNWAY side (-x) + 2 dashed yellow lines on TAXIWAY side (+x)
            ctx.strokeStyle = '#facc15';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(-2.6, -7); ctx.lineTo(-2.6, 7);
            ctx.moveTo(-0.8, -7); ctx.lineTo(-0.8, 7);
            ctx.stroke();

            ctx.setLineDash([2.4, 2.2]);
            ctx.beginPath();
            ctx.moveTo(1.2, -7); ctx.lineTo(1.2, 7);
            ctx.moveTo(3.0, -7); ctx.lineTo(3.0, 7);
            ctx.stroke();
            ctx.setLineDash([]);

            // Alternating Amber Wig-Wag Runway Guard Lights on both shoulders (on runway entries)
            if (isEntry) {
              ctx.beginPath();
              ctx.arc(0, -9.5, 2.2, 0, Math.PI * 2);
              ctx.fillStyle = wigWagPhase === 0 ? '#fbbf24' : 'rgba(180, 83, 9, 0.35)';
              ctx.fill();
              ctx.beginPath();
              ctx.arc(0, 9.5, 2.2, 0, Math.PI * 2);
              ctx.fillStyle = wigWagPhase === 1 ? '#fbbf24' : 'rgba(180, 83, 9, 0.35)';
              ctx.fill();

              // Glowing Red ICAO Stop Bar across taxiway whenever runway is occupied!
              if (rwyBusy) {
                for (let sy = -5; sy <= 5; sy += 2.5) {
                  ctx.fillStyle = 'rgba(239, 68, 68, 0.42)';
                  ctx.beginPath(); ctx.arc(4.8, sy, 2.4, 0, Math.PI * 2); ctx.fill();
                  ctx.fillStyle = '#f87171';
                  ctx.beginPath(); ctx.arc(4.8, sy, 1.1, 0, Math.PI * 2); ctx.fill();
                }
              }
            }
            ctx.restore();

            // Crisp miniature ICAO Airfield Sign (White-on-Red mandatory runway sign for entry, Yellow-on-Black for exit/RET)
            if (this.camera.pxPerNm >= 115) {
              const signX = hx - uy * 14;
              const signY = hy + ux * 14;
              const tag = isRapid ? `RET` : node.label.split('-')[1] ?? node.label;
              ctx.font = '700 7.5px "JetBrains Mono", monospace';
              const tw = ctx.measureText(tag).width;
              ctx.fillStyle = isEntry ? '#b91c1c' : isRapid ? '#14532d' : '#111827';
              ctx.fillRect(signX - tw / 2 - 3, signY - 5.5, tw + 6, 10.5);
              ctx.strokeStyle = isEntry ? '#fca5a5' : isRapid ? '#4ade80' : '#facc15';
              ctx.lineWidth = 0.85;
              ctx.strokeRect(signX - tw / 2 - 3, signY - 5.5, tw + 6, 10.5);
              ctx.fillStyle = isEntry ? '#ffffff' : isRapid ? '#bbf7d0' : '#fde047';
              ctx.textAlign = 'center';
              ctx.fillText(tag, signX, signY + 2.5);
            }
          }
        }

        // Only draw explicit node snap target dots when actively using a ground building tool!
        if (buildingNow) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = isEntry ? 'rgba(34, 197, 94, 0.85)' : isRapid ? 'rgba(74, 222, 128, 0.85)' : 'rgba(56, 189, 248, 0.85)';
          ctx.fill();
          ctx.strokeStyle = '#070b0f';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = isEntry ? '#86efac' : isRapid ? '#bbf7d0' : '#bae6fd';
          ctx.font = '700 8px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(node.label, p.x, p.y - 8);
        }
      } else if (buildingNow) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.8, 0, Math.PI * 2);
        ctx.fillStyle = '#facc15';
        ctx.fill();
        ctx.strokeStyle = '#070b0f';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  /** Detailed top-down airliner with AGL shadow, engine pods, windshield, nav/beacon/strobe & headlights */
  private drawTopDownAirplane(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    headingDeg: number,
    category: WakeCategory,
    color: string,
    selected: boolean,
    nowMs: number,
    aglFt: number,
    movingOrFinal: boolean
  ): void {
    const scale = category === 'HEAVY' ? 1.4 : category === 'MEDIUM' ? 1.08 : 0.82;
    const shadowOff = clamp(2 + aglFt * 0.012, 2, 16);
    const shadowAlpha = clamp(0.42 - aglFt * 0.00025, 0.14, 0.42);

    const traceAirframe = () => {
      ctx.beginPath();
      ctx.moveTo(0, -10.5);
      ctx.lineTo(1.9, -4.5);
      ctx.lineTo(10.2, 1.2);
      ctx.lineTo(10.2, 3.1);
      ctx.lineTo(2, 1.6);
      ctx.lineTo(1.5, 7.2);
      ctx.lineTo(5.2, 9.8);
      ctx.lineTo(5.2, 11.2);
      ctx.lineTo(0, 9.6);
      ctx.lineTo(-5.2, 11.2);
      ctx.lineTo(-5.2, 9.8);
      ctx.lineTo(-1.5, 7.2);
      ctx.lineTo(-2, 1.6);
      ctx.lineTo(-10.2, 3.1);
      ctx.lineTo(-10.2, 1.2);
      ctx.lineTo(-1.9, -4.5);
      ctx.closePath();
    };

    // 1. Dynamic AGL ground shadow (offset, no shadowBlur!)
    ctx.save();
    ctx.translate(x + shadowOff, y + shadowOff);
    ctx.rotate(headingDeg * DEG_TO_RAD);
    ctx.scale(scale, scale);
    ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha.toFixed(2)})`;
    traceAirframe();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(headingDeg * DEG_TO_RAD);
    ctx.scale(scale, scale);

    // 2. Translucent taxi / landing headlight cone when moving or on final
    if (movingOrFinal) {
      const grad = ctx.createLinearGradient(0, -10, 0, -28);
      grad.addColorStop(0, 'rgba(254, 249, 195, 0.28)');
      grad.addColorStop(1, 'rgba(254, 249, 195, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-1.2, -10);
      ctx.lineTo(-6.5, -28);
      ctx.lineTo(6.5, -28);
      ctx.lineTo(1.2, -10);
      ctx.closePath();
      ctx.fill();
    }

    // 3. Engine nacelles under wings
    ctx.fillStyle = '#0f172a';
    if (category === 'HEAVY') {
      ctx.fillRect(-7.2, -1.6, 1.7, 3.1);
      ctx.fillRect(-4.3, -2.6, 1.8, 3.4);
      ctx.fillRect(2.5, -2.6, 1.8, 3.4);
      ctx.fillRect(5.5, -1.6, 1.7, 3.1);
    } else if (category === 'MEDIUM') {
      ctx.fillRect(-4.8, -2.1, 1.6, 3.0);
      ctx.fillRect(3.2, -2.1, 1.6, 3.0);
    }

    // 4. Airframe fuselage & wings
    ctx.fillStyle = selected ? '#facc15' : color;
    ctx.strokeStyle = '#070b0f';
    ctx.lineWidth = 0.9;
    traceAirframe();
    ctx.fill();
    ctx.stroke();

    // 5. Cockpit windshield glint
    ctx.fillStyle = '#0c1824';
    ctx.beginPath();
    ctx.arc(0, -7.8, 1.15, Math.PI, 0);
    ctx.fill();

    // 6. Wingtip nav lights (red port, green starboard) + beacon + double-flash white strobes
    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.arc(-10, 2.0, 1.05, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath(); ctx.arc(10, 2.0, 1.05, 0, Math.PI * 2); ctx.fill();

    const beaconOn = (nowMs % 1300) < 160;
    if (beaconOn) {
      ctx.fillStyle = '#ff3b3b';
      ctx.beginPath(); ctx.arc(0, 0.5, 1.5, 0, Math.PI * 2); ctx.fill();
    }
    const strobeCycle = nowMs % 1600;
    if ((strobeCycle < 75) || (strobeCycle > 160 && strobeCycle < 235)) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(-10.3, 2.4, 1.7, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(10.3, 2.4, 1.7, 0, Math.PI * 2); ctx.fill();
    }

    ctx.restore();
  }

  // ================= STANDARD MAP & RADAR LAYERS =================
  private tracePolygon(ctx: CanvasRenderingContext2D, points: Vec2[], close = true): void {
    if (points.length === 0) return;
    const p0 = this.worldToScreen(points[0]);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < points.length; i++) {
      const p = this.worldToScreen(points[i]);
      ctx.lineTo(p.x, p.y);
    }
    if (close) ctx.closePath();
  }

  private drawSeaAndCoast(ctx: CanvasRenderingContext2D, theme: ScopeTheme, nowMs: number): void {
    const map = this.engine.map;
    const surfDashOff = -(nowMs * 0.012) % 30;
    if (map.isIsland && map.landPolygon && map.landPolygon.length >= 3) {
      ctx.fillStyle = theme.sea;
      ctx.fillRect(0, 0, this.width, this.height);

      this.tracePolygon(ctx, map.landPolygon, true);
      ctx.fillStyle = theme.land;
      ctx.fill();
      ctx.strokeStyle = theme.coast;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([12, 18]);
      ctx.lineDashOffset = surfDashOff;
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
      ctx.lineWidth = 1.0;
      ctx.stroke();
      ctx.restore();
    } else if (map.seaPolygon.length >= 3) {
      this.tracePolygon(ctx, map.seaPolygon, true);
      ctx.fillStyle = theme.sea;
      ctx.fill();

      this.tracePolygon(ctx, map.coastline, false);
      ctx.strokeStyle = theme.coast;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([12, 18]);
      ctx.lineDashOffset = surfDashOff;
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.restore();
    } else if (map.sectorPolylines && map.sectorPolylines.length > 0) {
      for (const line of map.sectorPolylines) {
        this.tracePolygon(ctx, line, false);
        ctx.strokeStyle = theme.coast;
        ctx.lineWidth = 1.15;
        ctx.stroke();
      }
    }

    if (!this.isAirportZoomed() && map.seaLabelPos && map.seaLabelText) {
      const seaLabel = this.worldToScreen(map.seaLabelPos);
      ctx.fillStyle = 'rgba(74, 134, 179, 0.2)';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(map.seaLabelText, seaLabel.x, seaLabel.y);
    }
  }

  private drawRivers(ctx: CanvasRenderingContext2D, nowMs: number): void {
    const majorLbl = this.engine.map.majorRiverLabel;
    const flowOff = -(nowMs * 0.016) % 24;
    for (const river of this.engine.map.rivers) {
      this.tracePolygon(ctx, river.points, false);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.lineWidth = Math.max(1.5, river.widthNm * this.camera.pxPerNm);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([8, 16]);
      ctx.lineDashOffset = flowOff;
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.36)';
      ctx.lineWidth = 1.0;
      ctx.stroke();
      ctx.restore();

      if (majorLbl && river.id === majorLbl.riverId && this.camera.pxPerNm >= 11) {
        const labelPt = this.worldToScreen(majorLbl.pos);
        ctx.fillStyle = 'rgba(125, 211, 252, 0.65)';
        ctx.font = '600 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(majorLbl.text, labelPt.x + 12, labelPt.y);
      }
    }
  }

  private drawTerrainZones(ctx: CanvasRenderingContext2D): void {
    for (const zone of this.engine.map.terrainZones) {
      this.tracePolygon(ctx, zone.polygon, true);
      ctx.fillStyle = 'rgba(180, 120, 62, 0.075)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(217, 154, 78, 0.22)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      let cx = 0;
      let cy = 0;
      for (const p of zone.polygon) { cx += p.x; cy += p.y; }
      cx /= zone.polygon.length;
      cy /= zone.polygon.length;
      const scr = this.worldToScreen({ x: cx, y: cy });

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(245, 186, 108, 0.42)';
      ctx.font = '600 8.5px "JetBrains Mono", monospace';
      ctx.fillText(zone.name.toUpperCase(), scr.x, scr.y - 2);
      ctx.fillStyle = 'rgba(245, 186, 108, 0.34)';
      ctx.font = '500 8px "JetBrains Mono", monospace';
      ctx.fillText(`MSA ${zone.msaFt} FT`, scr.x, scr.y + 8);
    }
  }

  private drawRestrictedZones(ctx: CanvasRenderingContext2D): void {
    const showStrongRestrict = this.isGroundToolActive() || this.isAirportZoomed();
    for (const rz of this.engine.map.restrictedZones) {
      this.tracePolygon(ctx, rz.polygon, true);
      if (rz.kind === 'nature') {
        ctx.fillStyle = showStrongRestrict ? 'rgba(34, 197, 94, 0.16)' : 'rgba(34, 197, 94, 0.11)';
        ctx.strokeStyle = showStrongRestrict ? 'rgba(74, 222, 128, 0.65)' : 'rgba(74, 222, 128, 0.38)';
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.055)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      }
      ctx.fill();
      ctx.lineWidth = showStrongRestrict ? 1.4 : 1;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      if (this.camera.pxPerNm >= 15 || rz.kind === 'urban') {
        let cx = 0;
        let cy = 0;
        for (const p of rz.polygon) { cx += p.x; cy += p.y; }
        cx /= rz.polygon.length;
        cy /= rz.polygon.length;
        const scr = this.worldToScreen({ x: cx, y: cy });
        ctx.textAlign = 'center';
        ctx.font = showStrongRestrict ? '700 9.5px "JetBrains Mono", monospace' : '500 8px "JetBrains Mono", monospace';
        ctx.fillStyle = rz.kind === 'nature' ? 'rgba(74, 222, 128, 0.72)' : 'rgba(148, 163, 184, 0.36)';
        const label =
          rz.kind === 'nature'
            ? showStrongRestrict
              ? `${rz.name.toUpperCase()} (NO CONSTRUIBLE)`
              : rz.name.toUpperCase()
            : rz.name.split('·')[0].trim().toUpperCase();
        ctx.fillText(label, scr.x, scr.y);
      }
    }
  }

  private drawWeatherLayer(ctx: CanvasRenderingContext2D, nowMs: number): void {
    const hasWxRadar = this.engine.hasWeatherRadar();
    const driftT = nowMs * 0.00035;

    for (const fog of this.engine.weather.fogBanks) {
      const c = this.worldToScreen(fog.center);
      const rPx = fog.radiusNm * this.camera.pxPerNm;

      if (fog.widespread) {
        ctx.fillStyle = 'rgba(203, 213, 225, 0.085)';
        ctx.fillRect(0, 0, this.width, this.height);
        const banner = hasWxRadar
          ? `NIEBLA GENERALIZADA · RVR ${fog.visibilityM}m (REQ CAT III)`
          : 'NIEBLA GENERALIZADA · VISIBILIDAD MUY REDUCIDA';
        ctx.fillStyle = 'rgba(248, 113, 113, 0.78)';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(banner, this.width / 2, this.height - 96);
        continue;
      }

      // Wind-drifting soft atmospheric fog bank puffs
      const driftX = Math.sin(driftT) * 5;
      const driftY = Math.cos(driftT * 0.8) * 4;
      const grad = ctx.createRadialGradient(c.x + driftX, c.y + driftY, rPx * 0.15, c.x, c.y, rPx);
      grad.addColorStop(0, 'rgba(226, 232, 240, 0.22)');
      grad.addColorStop(0.65, 'rgba(203, 213, 225, 0.12)');
      grad.addColorStop(1, 'rgba(148, 163, 184, 0)');
      ctx.beginPath();
      ctx.arc(c.x, c.y, rPx, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(hasWxRadar ? `NIEBLA · RVR ${fog.visibilityM}m` : 'BANCO DE NIEBLA', c.x, c.y - rPx + 14);
    }

    const blockPx = Math.max(5, 1.55 * this.camera.pxPerNm);
    for (let ci = 0; ci < this.engine.weather.stormCells.length; ci++) {
      const cell = this.engine.weather.stormCells[ci];
      // 2-pass feathered NEXRAD storm cell blobs (soft outer precipitation + intense inner core)
      for (const b of cell.blocks) {
        const s = this.worldToScreen({ x: cell.center.x + b.dx, y: cell.center.y + b.dy });
        ctx.beginPath();
        ctx.arc(s.x, s.y, blockPx * 0.78, 0, Math.PI * 2);
        if (b.level === 3) ctx.fillStyle = hasWxRadar ? 'rgba(239, 68, 68, 0.26)' : 'rgba(217, 119, 6, 0.22)';
        else if (b.level === 2) ctx.fillStyle = 'rgba(234, 88, 12, 0.22)';
        else ctx.fillStyle = 'rgba(217, 119, 6, 0.14)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(s.x, s.y, blockPx * 0.46, 0, Math.PI * 2);
        if (b.level === 3) ctx.fillStyle = hasWxRadar ? 'rgba(239, 68, 68, 0.56)' : 'rgba(217, 119, 6, 0.42)';
        else if (b.level === 2) ctx.fillStyle = 'rgba(234, 88, 12, 0.4)';
        else ctx.fillStyle = 'rgba(180, 83, 9, 0.25)';
        ctx.fill();
      }

      const c = this.worldToScreen(cell.center);

      // Occasional procedural jagged lightning bolt flash inside active storm core!
      const boltSlot = Math.floor((nowMs + ci * 1370) / 140);
      const hash = Math.sin(boltSlot * 91.7 + ci * 17.3) * 43758.5453;
      const frac = hash - Math.floor(hash);
      if (frac > 0.945) {
        ctx.beginPath();
        ctx.moveTo(c.x - 2, c.y - 11);
        ctx.lineTo(c.x + 5, c.y - 2);
        ctx.lineTo(c.x - 1, c.y + 1);
        ctx.lineTo(c.x + 4, c.y + 12);
        ctx.strokeStyle = 'rgba(254, 249, 195, 0.92)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      ctx.fillStyle = '#fdba74';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(hasWxRadar ? `CB LVL ${cell.intensity}` : 'TORMENTA CB', c.x, c.y + 3);

      if (hasWxRadar) {
        const arrowEnd = this.worldToScreen({
          x: cell.center.x + cell.vel.x * 1200,
          y: cell.center.y + cell.vel.y * 1200,
        });
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(arrowEnd.x, arrowEnd.y);
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.72)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  private drawRadarRings(ctx: CanvasRenderingContext2D, nowMs: number, theme: ScopeTheme): void {
    const center = this.worldToScreen({ x: 0, y: 0 });
    const tmaR = this.engine.map.airspaceRadiusNm;
    const prevR = this.engine.map.previewRadiusNm;
    const radarRange = this.engine.getRadarRangeNm();
    const isShortRadar = !this.engine.hasTech('radar_primary');

    // Live rotating phosphor radar sweep beam (5.2s period)
    const sweepRadiusPx = Math.min(radarRange, tmaR) * this.camera.pxPerNm;
    const sweepAngle = ((nowMs / 5200) * Math.PI * 2) % (Math.PI * 2);
    if (sweepRadiusPx > 30 && typeof ctx.createConicGradient === 'function') {
      ctx.save();
      const grad = ctx.createConicGradient(sweepAngle - Math.PI / 2, center.x, center.y);
      grad.addColorStop(0, `rgba(${theme.sweepRgb}, 0.12)`);
      grad.addColorStop(0.14, `rgba(${theme.sweepRgb}, 0.025)`);
      grad.addColorStop(0.22, `rgba(${theme.sweepRgb}, 0)`);
      grad.addColorStop(1, `rgba(${theme.sweepRgb}, 0)`);
      ctx.beginPath();
      ctx.arc(center.x, center.y, sweepRadiusPx, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    }

    if (isShortRadar) {
      const livePx = radarRange * this.camera.pxPerNm;
      ctx.beginPath();
      ctx.arc(center.x, center.y, livePx, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(34, 197, 94, 0.032)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.52)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(center.x, center.y);
      ctx.lineTo(center.x + Math.sin(sweepAngle) * livePx, center.y - Math.cos(sweepAngle) * livePx);
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = 'rgba(74, 222, 128, 0.72)';
      ctx.font = '600 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`RADAR CORTO · ${radarRange} NM (EN VIVO)`, center.x, center.y + livePx - 5);
    }

    for (const rNm of [10, 20, 30]) {
      const rPx = rNm * this.camera.pxPerNm;
      ctx.beginPath();
      ctx.arc(center.x, center.y, rPx, 0, Math.PI * 2);
      ctx.strokeStyle = theme.ring;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (rPx > 45 && !(isShortRadar && rNm === 10)) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.26)';
        ctx.font = '500 8.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${rNm} NM`, center.x, center.y + rPx - 4);
      }
    }

    const tmaPx = tmaR * this.camera.pxPerNm;
    ctx.beginPath();
    ctx.arc(center.x, center.y, tmaPx, 0, Math.PI * 2);
    ctx.strokeStyle = isShortRadar ? 'rgba(148, 163, 184, 0.28)' : theme.tmaStroke;
    ctx.lineWidth = 1.4;
    if (isShortRadar) ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = isShortRadar ? 'rgba(148, 163, 184, 0.55)' : theme.tmaStroke;
    ctx.font = '600 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    const icao = this.engine.map.icao;
    ctx.fillText(
      isShortRadar ? `SECTOR ${icao} · ${tmaR} NM (REPORTES RADIO)` : `SECTOR ${icao} · ${tmaR} NM`,
      center.x,
      center.y + tmaPx - 5
    );

    if (this.engine.hasSsr()) {
      const prevPx = prevR * this.camera.pxPerNm;
      ctx.beginPath();
      ctx.arc(center.x, center.y, prevPx, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 7]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Batched 72-tick 5°/10°/30° peripheral compass rose (single stroke call!)
    ctx.strokeStyle = theme.tmaStroke;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let deg = 0; deg < 360; deg += 5) {
      const v = headingToVec(deg);
      const tickLen = deg % 30 === 0 ? 7 : deg % 10 === 0 ? 4.5 : 2.2;
      ctx.moveTo(center.x + v.x * tmaPx, center.y - v.y * tmaPx);
      ctx.lineTo(center.x + v.x * (tmaPx + tickLen), center.y - v.y * (tmaPx + tickLen));
    }
    ctx.stroke();

    ctx.fillStyle = 'rgba(148, 163, 184, 0.38)';
    ctx.font = '500 8.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let deg = 0; deg < 360; deg += 30) {
      const v = headingToVec(deg);
      ctx.fillText(formatHeading(deg), center.x + v.x * (tmaPx + 16), center.y - v.y * (tmaPx + 16));
    }
    ctx.textBaseline = 'alphabetic';
  }

  private drawCustomRoutes(ctx: CanvasRenderingContext2D): void {
    const selectedAc = this.engine.getAircraftById(this.engine.selectedAircraftId);
    const activeSelectedRouteId =
      selectedAc?.activeRouteId ?? selectedAc?.commandedRouteId ?? this.stagedOrder?.routeId ?? null;

    if (this.layers.routes) {
      for (const route of this.engine.customRoutes) {
        this.drawRoutePolyline(ctx, route, route.id === activeSelectedRouteId, false);
      }
    }

    if (this.draftRoute && this.draftRoute.legs.length > 0) {
      const fakeRoute: CustomRoute = {
        id: '__draft__',
        name: 'BORRADOR',
        kind: this.draftRoute.kind,
        runwayId: this.draftRoute.runwayId,
        legs: this.draftRoute.legs,
      };
      this.drawRoutePolyline(ctx, fakeRoute, true, true);
    }
  }

  private drawRoutePolyline(
    ctx: CanvasRenderingContext2D,
    route: CustomRoute,
    highlight: boolean,
    isDraft: boolean
  ): void {
    const rwy = this.engine.getRunwayById(route.runwayId);
    const pts: { pos: Vec2; label?: string; alt?: number }[] = [];

    if (route.kind === 'SID') pts.push({ pos: rwy.oppositeEnd });
    for (let i = 0; i < route.legs.length; i++) {
      const leg = route.legs[i];
      const fix = this.engine.getFixById(leg.fixId);
      if (fix) pts.push({ pos: fix.pos, label: String(i + 1), alt: leg.altitudeFt });
    }
    if (route.kind === 'STAR') {
      const outDir = headingToVec(normalizeHeading(rwy.heading + 180));
      pts.push({ pos: { x: rwy.threshold.x + outDir.x * 9, y: rwy.threshold.y + outDir.y * 9 } });
    }
    if (pts.length < 2) return;

    const baseColor = isDraft ? '#facc15' : route.kind === 'STAR' ? '#38bdf8' : '#e879f9';

    ctx.beginPath();
    const p0 = this.worldToScreen(pts[0].pos);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < pts.length; i++) {
      const pi = this.worldToScreen(pts[i].pos);
      ctx.lineTo(pi.x, pi.y);
    }
    ctx.strokeStyle = this.hexToRgba(baseColor, isDraft ? 0.9 : highlight ? 0.78 : 0.24);
    ctx.lineWidth = isDraft ? 2.2 : highlight ? 1.8 : 1.1;
    ctx.setLineDash(isDraft ? [7, 4] : [5, 5]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (isDraft || highlight) {
      for (const pt of pts) {
        if (!pt.label) continue;
        const s = this.worldToScreen(pt.pos);
        ctx.beginPath();
        ctx.arc(s.x, s.y - 12, 7.5, 0, Math.PI * 2);
        ctx.fillStyle = baseColor;
        ctx.fill();
        ctx.fillStyle = '#070b0f';
        ctx.font = '700 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pt.label, s.x, s.y - 12);
        ctx.textBaseline = 'alphabetic';
        if (pt.alt) {
          ctx.fillStyle = baseColor;
          ctx.font = '600 8.5px "JetBrains Mono", monospace';
          ctx.fillText(`${pt.alt}'`, s.x, s.y - 23);
        }
      }
    }
  }

  private drawHoldingPatterns(ctx: CanvasRenderingContext2D): void {
    for (const ac of this.engine.aircraft) {
      if (ac.status !== 'HOLDING' || !ac.hold) continue;
      this.drawRacetrack(ctx, ac.hold, ac.id === this.engine.selectedAircraftId);
    }
  }

  private drawRacetrack(ctx: CanvasRenderingContext2D, hold: HoldingState, selected: boolean): void {
    const inboundDir = headingToVec(hold.inboundHeading);
    const rightDir = headingToVec(normalizeHeading(hold.inboundHeading + 90));
    const fixPt = hold.anchorPos;
    const startInbound = { x: fixPt.x - inboundDir.x * 2.6, y: fixPt.y - inboundDir.y * 2.6 };
    const startOutbound = { x: fixPt.x + rightDir.x * 1.45, y: fixPt.y + rightDir.y * 1.45 };
    const endOutbound = { x: startInbound.x + rightDir.x * 1.45, y: startInbound.y + rightDir.y * 1.45 };

    const sFix = this.worldToScreen(fixPt);
    const sStartIn = this.worldToScreen(startInbound);
    const sStartOut = this.worldToScreen(startOutbound);
    const sEndOut = this.worldToScreen(endOutbound);
    const turnMid1 = this.worldToScreen({
      x: (fixPt.x + startOutbound.x) / 2 + inboundDir.x * 0.75,
      y: (fixPt.y + startOutbound.y) / 2 + inboundDir.y * 0.75,
    });
    const turnMid2 = this.worldToScreen({
      x: (startInbound.x + endOutbound.x) / 2 - inboundDir.x * 0.75,
      y: (startInbound.y + endOutbound.y) / 2 - inboundDir.y * 0.75,
    });

    ctx.beginPath();
    ctx.moveTo(sFix.x, sFix.y);
    ctx.quadraticCurveTo(turnMid1.x, turnMid1.y, sStartOut.x, sStartOut.y);
    ctx.lineTo(sEndOut.x, sEndOut.y);
    ctx.quadraticCurveTo(turnMid2.x, turnMid2.y, sStartIn.x, sStartIn.y);
    ctx.closePath();

    ctx.strokeStyle = selected ? 'rgba(250, 204, 21, 0.82)' : 'rgba(192, 132, 252, 0.55)';
    ctx.lineWidth = selected ? 1.6 : 1.15;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = selected ? '#facc15' : '#c084fc';
    ctx.font = '700 8.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      hold.anchorFixId ? `HOLD ${hold.anchorFixId}` : 'HOLD',
      (sFix.x + sEndOut.x) / 2,
      (sFix.y + sEndOut.y) / 2
    );
  }

  private drawAirportsAndRunways(ctx: CanvasRenderingContext2D, nowMs: number): void {
    const ilsRange = this.engine.getIlsRangeNm();
    for (const ap of this.engine.getAllAirports()) {
      const wxStatus = this.engine.getAirportWeatherStatus(ap);
      const sortedRunways = [...ap.runways].sort((a, b) => Number(a.active) - Number(b.active));
      for (const rwy of sortedRunways) {
        this.drawRunway(ctx, rwy, ap, ilsRange, wxStatus.canLand, nowMs);
      }

      if (!this.isAirportZoomed() && (ap.isSecondary || !wxStatus.canLand)) {
        const s = this.worldToScreen(ap.position);
        const label = !wxStatus.canLand
          ? `${ap.icao} · BAJO MÍNIMOS (${wxStatus.visibilityM}m)`
          : `${ap.icao} (SEC) · OPEN`;
        ctx.font = '700 9px "JetBrains Mono", monospace';
        const tw = ctx.measureText(label).width;
        const bx = s.x - tw / 2 - 5;
        const by = s.y + 16;

        ctx.fillStyle = !wxStatus.canLand ? 'rgba(127, 29, 29, 0.88)' : 'rgba(6, 78, 59, 0.85)';
        ctx.fillRect(bx, by, tw + 10, 16);
        ctx.strokeStyle = !wxStatus.canLand ? '#f87171' : '#34d399';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, by, tw + 10, 16);

        ctx.fillStyle = !wxStatus.canLand ? '#fecaca' : '#a7f3d0';
        ctx.textAlign = 'center';
        ctx.fillText(label, s.x, by + 11);
      }
    }
  }

  private drawRunway(
    ctx: CanvasRenderingContext2D,
    rwy: Runway,
    ap: Airport,
    ilsRangeNm: number,
    airportOpen: boolean,
    nowMs: number
  ): void {
    const pStart = this.worldToScreen(rwy.threshold);
    const pEnd = this.worldToScreen(rwy.oppositeEnd);
    const role = rwy.role ?? 'BOTH';
    const isClosedRole = role === 'CLOSED';
    const acceptsArr = role === 'BOTH' || role === 'ARR';
    const hasIls = this.engine.hasIls();
    const isDragSnapped = this.dragVector?.snappedRunway?.id === rwy.id;

    if (rwy.active && !isClosedRole) {
      if (!this.isAirportZoomed() && acceptsArr) {
        const outDir = headingToVec(normalizeHeading(rwy.heading + 180));
        if (hasIls) {
          // Full blue/emerald ILS localizer feather + 3 NM distance ticks + animated ALSF-2 rabbit lights!
          const featherLen = ap.isSecondary ? Math.min(ilsRangeNm, 14) : ilsRangeNm;
          const featherEnd = this.worldToScreen({
            x: rwy.threshold.x + outDir.x * featherLen,
            y: rwy.threshold.y + outDir.y * featherLen,
          });
          const leftEdge = headingToVec(normalizeHeading(rwy.heading + 180 - 2.3));
          const rightEdge = headingToVec(normalizeHeading(rwy.heading + 180 + 2.3));
          const coneL = this.worldToScreen({
            x: rwy.threshold.x + leftEdge.x * featherLen,
            y: rwy.threshold.y + leftEdge.y * featherLen,
          });
          const coneR = this.worldToScreen({
            x: rwy.threshold.x + rightEdge.x * featherLen,
            y: rwy.threshold.y + rightEdge.y * featherLen,
          });

          const ilsFlashUntil = this.ilsFlashByRunway.get(rwy.id) ?? 0;
          const isFlashing = nowMs < ilsFlashUntil;
          const locColor = isDragSnapped || isFlashing
            ? '#4ade80'
            : !airportOpen
              ? 'rgba(248, 113, 113, 0.5)'
              : ap.isSecondary
                ? 'rgba(52, 211, 153, 0.65)'
                : 'rgba(56, 189, 248, 0.65)';

          ctx.beginPath();
          ctx.moveTo(pStart.x, pStart.y);
          ctx.lineTo(coneL.x, coneL.y);
          ctx.lineTo(coneR.x, coneR.y);
          ctx.closePath();
          ctx.fillStyle = isDragSnapped || isFlashing
            ? 'rgba(74, 222, 128, 0.16)'
            : !airportOpen
              ? 'rgba(248, 113, 113, 0.06)'
              : ap.isSecondary
                ? 'rgba(52, 211, 153, 0.065)'
                : 'rgba(56, 189, 248, 0.065)';
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(pStart.x, pStart.y);
          ctx.lineTo(featherEnd.x, featherEnd.y);
          ctx.strokeStyle = locColor;
          ctx.lineWidth = isDragSnapped || isFlashing ? 2.4 : 1.25;
          ctx.stroke();

          // Animated ALSF-2 sequenced "rabbit" approach lights gliding toward threshold!
          if (airportOpen) {
            const cycle = (nowMs % 1200) / 1200;
            for (let k = 0; k < 3; k++) {
              const frac = (1 - ((cycle + k * 0.33) % 1));
              const dNm = 0.25 + frac * 2.1;
              const lp = this.worldToScreen({
                x: rwy.threshold.x + outDir.x * dNm,
                y: rwy.threshold.y + outDir.y * dNm,
              });
              ctx.beginPath();
              ctx.arc(lp.x, lp.y, 1.8, 0, Math.PI * 2);
              ctx.fillStyle = `rgba(224, 242, 254, ${(0.35 + (1 - frac) * 0.65).toFixed(2)})`;
              ctx.fill();
            }
          }

          const perp = headingToVec(normalizeHeading(rwy.heading + 90));
          for (let dNm = 3; dNm <= featherLen; dNm += 3) {
            const pt = this.worldToScreen({
              x: rwy.threshold.x + outDir.x * dNm,
              y: rwy.threshold.y + outDir.y * dNm,
            });
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 2.0, 0, Math.PI * 2);
            ctx.fillStyle = '#070b0f';
            ctx.fill();
            ctx.strokeStyle = locColor;
            ctx.lineWidth = 1;
            ctx.stroke();

            if (this.camera.pxPerNm >= 12 && rwy.id === ap.runways[0]?.id) {
              const gsFeet = Math.round((rwy.elevationFt + dNm * 318.4) / 100) * 100;
              ctx.fillStyle = 'rgba(125, 211, 252, 0.46)';
              ctx.font = '500 8px "JetBrains Mono", monospace';
              ctx.textAlign = 'left';
              ctx.fillText(`${dNm}NM ${gsFeet}'`, pt.x + perp.x * 7 + 5, pt.y - perp.y * 7 + 3);
            }
          }
        } else {
          // Bare Career Start (NO ILS yet!): clear 6.5 NM dashed visual approach funnel so onboarding is crystal clear!
          const funnelLen = 6.5;
          const leftVis = headingToVec(normalizeHeading(rwy.heading + 180 - 11));
          const rightVis = headingToVec(normalizeHeading(rwy.heading + 180 + 11));
          const visEnd = this.worldToScreen({ x: rwy.threshold.x + outDir.x * funnelLen, y: rwy.threshold.y + outDir.y * funnelLen });
          const visL = this.worldToScreen({ x: rwy.threshold.x + leftVis.x * funnelLen, y: rwy.threshold.y + leftVis.y * funnelLen });
          const visR = this.worldToScreen({ x: rwy.threshold.x + rightVis.x * funnelLen, y: rwy.threshold.y + rightVis.y * funnelLen });

          ctx.beginPath();
          ctx.moveTo(pStart.x, pStart.y);
          ctx.lineTo(visL.x, visL.y);
          ctx.lineTo(visR.x, visR.y);
          ctx.closePath();
          ctx.fillStyle = isDragSnapped ? 'rgba(74, 222, 128, 0.16)' : 'rgba(251, 191, 36, 0.065)';
          ctx.fill();
          ctx.strokeStyle = isDragSnapped ? '#4ade80' : 'rgba(251, 191, 36, 0.34)';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(pStart.x, pStart.y);
          ctx.lineTo(visEnd.x, visEnd.y);
          ctx.strokeStyle = isDragSnapped ? '#4ade80' : 'rgba(251, 191, 36, 0.65)';
          ctx.lineWidth = 1.25;
          ctx.stroke();
          ctx.setLineDash([]);

          for (const dNm of [3, 6]) {
            const pt = this.worldToScreen({ x: rwy.threshold.x + outDir.x * dNm, y: rwy.threshold.y + outDir.y * dNm });
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 2, 0, Math.PI * 2);
            ctx.fillStyle = '#fbbf24';
            ctx.fill();
          }
          ctx.fillStyle = 'rgba(251, 191, 36, 0.72)';
          ctx.font = '700 8px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText('VISUAL 6.5NM', visEnd.x, visEnd.y - 6);
        }
      }

      // Photoreal ICAO Annex 14 Runway Surface & Lighting when zoomed into Airport View (LOD >= 65)!
      if (this.isAirportZoomed()) {
        const dx = pEnd.x - pStart.x;
        const dy = pEnd.y - pStart.y;
        const lenPx = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const wPx = Math.max(12, 0.06 * this.camera.pxPerNm);
        const blastLen = clamp(lenPx * 0.045, 10, 26);

        ctx.save();
        ctx.translate(pStart.x, pStart.y);
        ctx.rotate(angle);

        // 1. Blast Pads / Stopways with ICAO Yellow Chevrons (>>>) at both ends!
        ctx.fillStyle = '#141e2a';
        ctx.fillRect(-blastLen, -wPx * 0.5, blastLen, wPx);
        ctx.fillRect(lenPx, -wPx * 0.5, blastLen, wPx);
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
        ctx.lineWidth = 1.1;
        for (let c = 0; c < 2; c++) {
          const cxL = -blastLen * (0.3 + c * 0.36);
          ctx.beginPath();
          ctx.moveTo(cxL - 4, -wPx * 0.36); ctx.lineTo(cxL + 3, 0); ctx.lineTo(cxL - 4, wPx * 0.36);
          ctx.stroke();
          const cxR = lenPx + blastLen * (0.3 + c * 0.36);
          ctx.beginPath();
          ctx.moveTo(cxR + 4, -wPx * 0.36); ctx.lineTo(cxR - 3, 0); ctx.lineTo(cxR + 4, wPx * 0.36);
          ctx.stroke();
        }

        // 2. Paved Asphalt Shoulders + Yellow Diagonal Shoulder Markings + Main Runway Tarmac
        ctx.fillStyle = '#1d2938';
        ctx.fillRect(0, -wPx * 0.68, lenPx, wPx * 1.36);
        if (this.camera.pxPerNm >= 110) {
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.24)';
          ctx.lineWidth = 1.0;
          const shStep = clamp(lenPx / 22, 12, 26);
          ctx.beginPath();
          for (let sx = shStep; sx < lenPx - shStep; sx += shStep) {
            ctx.moveTo(sx, -wPx * 0.5); ctx.lineTo(sx - 4, -wPx * 0.66);
            ctx.moveTo(sx, wPx * 0.5); ctx.lineTo(sx - 4, wPx * 0.66);
          }
          ctx.stroke();
        }

        ctx.fillStyle = '#0e1622';
        ctx.fillRect(0, -wPx * 0.5, lenPx, wPx);

        // 3. White Side Edge Stripes
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.78)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(2, -wPx * 0.45); ctx.lineTo(lenPx - 2, -wPx * 0.45);
        ctx.moveTo(2, wPx * 0.45); ctx.lineTo(lenPx - 2, wPx * 0.45);
        ctx.stroke();

        // 4. Touchdown Zone Rubber Skid Marks
        ctx.fillStyle = 'rgba(2, 6, 16, 0.62)';
        ctx.fillRect(lenPx * 0.1, -wPx * 0.26, lenPx * 0.17, wPx * 0.52);
        ctx.fillRect(lenPx * 0.73, -wPx * 0.26, lenPx * 0.17, wPx * 0.52);

        // 5. ICAO 8-Bar Piano-Key Threshold Stripes
        const barCount = 8;
        const barLen = clamp(lenPx * 0.032, 7, 19);
        const barH = (wPx * 0.8) / (barCount * 2 - 1);
        ctx.fillStyle = '#e2e8f0';
        for (let i = 0; i < barCount; i++) {
          const yPos = -wPx * 0.4 + i * barH * 2;
          ctx.fillRect(3.5, yPos, barLen, barH);
          ctx.fillRect(lenPx - 3.5 - barLen, yPos, barLen, barH);
        }

        // 6. ICAO Touchdown Zone (TDZ) Paired Bars + 1000ft Aiming Point Blocks!
        const aimW = clamp(lenPx * 0.042, 9, 24);
        const aimH = wPx * 0.15;
        ctx.fillStyle = '#e2e8f0';
        // Aiming points (both ends)
        ctx.fillRect(lenPx * 0.155, -wPx * 0.32, aimW, aimH);
        ctx.fillRect(lenPx * 0.155, wPx * 0.32 - aimH, aimW, aimH);
        ctx.fillRect(lenPx * 0.845 - aimW, -wPx * 0.32, aimW, aimH);
        ctx.fillRect(lenPx * 0.845 - aimW, wPx * 0.32 - aimH, aimW, aimH);

        // TDZ distance stripes (3-bar, 2-bar, 1-bar on landing end)
        if (this.camera.pxPerNm >= 110) {
          const tdzMarks = [
            { f: 0.11, bars: 3 },
            { f: 0.22, bars: 2 },
            { f: 0.275, bars: 1 },
          ];
          const tdzLen = clamp(lenPx * 0.02, 4, 11);
          for (const tm of tdzMarks) {
            for (const endSide of [1, -1]) {
              const xBase = endSide === 1 ? lenPx * tm.f : lenPx * (1 - tm.f) - tdzLen;
              for (const side of [-1, 1]) {
                for (let b = 0; b < tm.bars; b++) {
                  const yOff = side * (wPx * 0.16 + b * 2.3);
                  ctx.fillRect(xBase, yOff - 0.7, tdzLen, 1.3);
                }
              }
            }
          }
        }

        // 7. Uniform Dashed White Runway Centerline
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([10, 9]);
        ctx.beginPath();
        ctx.moveTo(barLen + 28, 0);
        ctx.lineTo(lenPx - barLen - 28, 0);
        ctx.stroke();
        ctx.setLineDash([]);

        // 8. Painted Runway Designator Numbers (24R / 06L) — 100% unobstructed!
        if (this.camera.pxPerNm >= 85) {
          ctx.fillStyle = '#f8fafc';
          ctx.font = `700 ${clamp(wPx * 0.44, 8, 15)}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          ctx.save();
          ctx.translate(barLen + 15, 0);
          ctx.rotate(Math.PI / 2);
          ctx.fillText(rwy.name, 0, 0);
          ctx.restore();

          ctx.save();
          ctx.translate(lenPx - barLen - 15, 0);
          ctx.rotate(-Math.PI / 2);
          ctx.fillText(rwy.oppositeName, 0, 0);
          ctx.restore();
        }

        // 9. AUTHENTIC ICAO ANNEX 14 RUNWAY LIGHTING!
        //    a) Runway Edge Lights: WHITE first 2/3 -> AMBER/YELLOW caution zone final 1/3 (last 600 m)!
        const edgeStep = clamp(lenPx / 18, 14, 28);
        for (let lx = 6; lx < lenPx - 4; lx += edgeStep) {
          const isCautionZone = lx >= lenPx * 0.67;
          const halo = isCautionZone ? 'rgba(251, 191, 36, 0.34)' : 'rgba(248, 250, 252, 0.28)';
          const core = isCautionZone ? '#fde047' : '#ffffff';
          for (const sy of [-wPx * 0.52, wPx * 0.52]) {
            ctx.fillStyle = halo;
            ctx.beginPath(); ctx.arc(lx, sy, 2.3, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = core;
            ctx.beginPath(); ctx.arc(lx, sy, 1.0, 0, Math.PI * 2); ctx.fill();
          }
        }

        //    b) Runway Centerline Lights (white -> alternating red/white -> red last 300 m) when ILS is installed!
        if (hasIls && this.camera.pxPerNm >= 100) {
          const clStep = clamp(lenPx / 26, 10, 20);
          let clIdx = 0;
          for (let lx = barLen + 22; lx < lenPx - 12; lx += clStep) {
            const frac = lx / lenPx;
            const isRed = frac >= 0.88 || (frac >= 0.66 && clIdx % 2 === 1);
            ctx.fillStyle = isRed ? '#f87171' : 'rgba(248, 250, 252, 0.85)';
            ctx.beginPath();
            ctx.arc(lx, 0, 1.0, 0, Math.PI * 2);
            ctx.fill();
            clIdx++;
          }
        }

        //    c) TDZ White Light Bar Pairs in Touchdown Zone (when ILS CAT II/III)
        if (this.engine.hasTech('ils_cat2') && this.camera.pxPerNm >= 115) {
          ctx.fillStyle = 'rgba(254, 249, 195, 0.85)';
          for (let t = 0.08; t <= 0.28; t += 0.04) {
            const lx = lenPx * t;
            ctx.fillRect(lx, -wPx * 0.23, 2.5, 1.1);
            ctx.fillRect(lx, wPx * 0.23 - 1.1, 2.5, 1.1);
          }
        }

        //    d) RETILs (Rapid Exit Taxiway Indicator Lights: 3-2-1 yellow lights approaching each Rapid Exit!)
        const rapidExits = this.engine.ground.nodes.filter(
          (n) => n.runwayId === rwy.id && n.kind === 'runway_exit' && n.exitType === 'rapid'
        );
        for (const ret of rapidExits) {
          const retDistNm = distanceNm(rwy.threshold, ret.pos);
          const retX = (retDistNm / Math.max(0.5, rwy.lengthNm)) * lenPx;
          // Draw 3-2-1 yellow RETIL light groups at 300m, 200m, 100m prior to rapid exit!
          const groups = [
            { backPx: Math.min(retX - 18, 0.16 * this.camera.pxPerNm), dots: 3 },
            { backPx: Math.min(retX - 12, 0.105 * this.camera.pxPerNm), dots: 2 },
            { backPx: Math.min(retX - 6, 0.052 * this.camera.pxPerNm), dots: 1 },
          ];
          for (const grp of groups) {
            const gx = retX - grp.backPx;
            if (gx < barLen + 20) continue;
            for (let d = 0; d < grp.dots; d++) {
              ctx.fillStyle = '#fde047';
              ctx.beginPath();
              ctx.arc(gx, -wPx * 0.14 - d * 2.2, 1.15, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        //    e) Green Threshold Wingbars & Red Runway End Lights + 4-dot PAPI (2 White / 2 Red)
        for (let i = -3; i <= 3; i++) {
          const ly = (i / 3.4) * (wPx * 0.48);
          ctx.fillStyle = 'rgba(74, 222, 128, 0.35)';
          ctx.beginPath(); ctx.arc(1, ly, 2.4, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#4ade80';
          ctx.beginPath(); ctx.arc(1, ly, 1.15, 0, Math.PI * 2); ctx.fill();

          ctx.fillStyle = 'rgba(248, 113, 113, 0.35)';
          ctx.beginPath(); ctx.arc(lenPx - 1, ly, 2.4, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#f87171';
          ctx.beginPath(); ctx.arc(lenPx - 1, ly, 1.15, 0, Math.PI * 2); ctx.fill();
        }
        if (acceptsArr && this.camera.pxPerNm >= 95) {
          const papiX = lenPx * 0.145;
          const papiBaseY = -wPx * 0.85;
          for (let pIdx = 0; pIdx < 4; pIdx++) {
            const isW = pIdx < 2;
            ctx.fillStyle = isW ? 'rgba(248,250,252,0.3)' : 'rgba(239,68,68,0.35)';
            ctx.beginPath(); ctx.arc(papiX, papiBaseY - pIdx * 3.8, 2.6, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = isW ? '#f8fafc' : '#ef4444';
            ctx.beginPath(); ctx.arc(papiX, papiBaseY - pIdx * 3.8, 1.3, 0, Math.PI * 2); ctx.fill();
          }
        }

        ctx.restore();
      } else {
        const rwyPxW = Math.max(3.4, 0.048 * this.camera.pxPerNm);
        ctx.beginPath();
        ctx.moveTo(pStart.x, pStart.y);
        ctx.lineTo(pEnd.x, pEnd.y);
        ctx.strokeStyle = isDragSnapped
          ? '#4ade80'
          : !airportOpen
            ? '#fca5a5'
            : role === 'DEP'
              ? '#f0abfc'
              : ap.isSecondary
                ? '#6ee7b7'
                : '#e2e8f0';
        ctx.lineWidth = rwyPxW;
        ctx.lineCap = 'butt';
        ctx.stroke();
      }

      ctx.fillStyle = !airportOpen
        ? '#f87171'
        : role === 'DEP'
          ? '#e879f9'
          : ap.isSecondary
            ? '#34d399'
            : '#38bdf8';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      const labelOffsetY = rwy.id === ap.runways[1]?.id ? 14 : -8;
      const catTag = this.isAirportZoomed() && rwy.maxCategory ? ` (${rwy.maxCategory[0]})` : '';
      const roleTag = role === 'ARR' ? ' [ARR]' : role === 'DEP' ? ' [DEP]' : '';
      const rwyTxt = ap.isSecondary ? `${ap.icao} ${rwy.name}` : `RWY ${rwy.name}${roleTag}${catTag}`;
      ctx.fillText(rwyTxt, pStart.x + 8, pStart.y + labelOffsetY);
    } else {
      ctx.beginPath();
      ctx.moveTo(pStart.x, pStart.y);
      ctx.lineTo(pEnd.x, pEnd.y);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.lineWidth = Math.max(1.8, 0.042 * this.camera.pxPerNm);
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      if (this.camera.pxPerNm >= 18 || isClosedRole) {
        const mid = { x: (pStart.x + pEnd.x) / 2, y: (pStart.y + pEnd.y) / 2 };
        ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.font = '500 8.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(
          isClosedRole ? `${rwy.name} [OFF]` : `${rwy.name}/${rwy.oppositeName} (inactiva)`,
          mid.x,
          mid.y + 12
        );
      }
    }
  }

  private drawFixes(ctx: CanvasRenderingContext2D): void {
    const selectedAc = this.engine.getAircraftById(this.engine.selectedAircraftId);
    const pickingFix =
      this.toolMode === 'dct_pick' || this.toolMode === 'hold_pick' || this.toolMode === 'route_pick';

    for (const fix of this.engine.getVisibleFixes()) {
      const p = this.worldToScreen(fix.pos);
      const isTargetExit = selectedAc?.exitFixId === fix.id;
      const isDirect =
        selectedAc?.directFixId === fix.id ||
        selectedAc?.commandedDirectFixId === fix.id ||
        this.stagedOrder?.directFixId === fix.id;
      const isHovered = this.hoveredFixId === fix.id || this.dragVector?.snappedFix?.id === fix.id;

      let color = 'rgba(148, 163, 184, 0.5)';
      if (fix.kind === 'CUSTOM') color = '#fbbf24';
      else if (fix.kind === 'EXIT') color = 'rgba(232, 121, 249, 0.72)';
      else if (fix.kind === 'ENTRY') color = 'rgba(56, 189, 248, 0.55)';
      else if (fix.kind === 'IAF') color = 'rgba(250, 204, 21, 0.7)';
      if (pickingFix) color = 'rgba(250, 204, 21, 0.88)';
      if (isTargetExit || isDirect || isHovered) color = '#ffffff';

      if (isTargetExit || isHovered || pickingFix) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, isTargetExit ? 12 : 9, 0, Math.PI * 2);
        ctx.strokeStyle = isTargetExit
          ? 'rgba(232, 121, 249, 0.65)'
          : isHovered
            ? '#facc15'
            : 'rgba(250, 204, 21, 0.28)';
        ctx.lineWidth = isHovered ? 1.5 : 1;
        ctx.stroke();
      }

      if (fix.kind === 'CUSTOM') {
        const r = 5;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - r);
        ctx.lineTo(p.x + r, p.y);
        ctx.lineTo(p.x, p.y + r);
        ctx.lineTo(p.x - r, p.y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else {
        const r = 4;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - r);
        ctx.lineTo(p.x + r, p.y + r * 0.8);
        ctx.lineTo(p.x - r, p.y + r * 0.8);
        ctx.closePath();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      ctx.fillStyle = color;
      ctx.font =
        isTargetExit || isHovered || isDirect || fix.kind === 'CUSTOM'
          ? '700 9.5px "JetBrains Mono", monospace'
          : '500 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(fix.id, p.x, p.y + 14);
    }
  }

  private drawStagedPreviewRay(ctx: CanvasRenderingContext2D): void {
    if (this.dragVector || !this.stagedOrder) return;
    const ac = this.engine.getAircraftById(this.stagedOrder.aircraftId);
    if (!ac || !this.engine.isControllable(ac)) return;

    const dispPos = this.engine.getDisplayPosition(ac);
    const start = this.worldToScreen(dispPos);

    if (
      this.stagedOrder.directFixId &&
      (this.stagedOrder.dirtyDirect || ac.commandedDirectFixId === this.stagedOrder.directFixId)
    ) {
      const fix = this.engine.getFixById(this.stagedOrder.directFixId);
      if (fix) {
        const end = this.worldToScreen(fix.pos);
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.strokeStyle = this.stagedOrder.dirtyDirect ? 'rgba(250, 204, 21, 0.82)' : 'rgba(250, 204, 21, 0.35)';
        ctx.lineWidth = this.stagedOrder.dirtyDirect ? 1.3 : 1;
        ctx.stroke();
        return;
      }
    }

    const vec = headingToVec(this.stagedOrder.heading);
    const rayNm = this.stagedOrder.dirtyHeading ? 70 : 45;
    const end = this.worldToScreen({ x: dispPos.x + vec.x * rayNm, y: dispPos.y + vec.y * rayNm });

    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.strokeStyle = this.stagedOrder.dirtyHeading ? 'rgba(250, 204, 21, 0.78)' : 'rgba(250, 204, 21, 0.28)';
    ctx.lineWidth = this.stagedOrder.dirtyHeading ? 1.25 : 0.9;
    ctx.stroke();
  }

  private drawAircraft(ctx: CanvasRenderingContext2D, nowMs: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(nowMs / 180);
    const selectedAc = this.engine.getAircraftById(this.engine.selectedAircraftId);
    const hasSsr = this.engine.hasSsr();
    const airportZoom = this.isAirportZoomed();

    for (const ac of this.engine.aircraft) {
      const onGround = this.engine.isGroundStatus(ac.status);
      if (onGround && !airportZoom) continue;
      if (ac.status === 'PRE_ENTRY' && !hasSsr) continue;

      const isPreEntry = ac.status === 'PRE_ENTRY';
      const inLiveRadar = this.engine.isAircraftInLiveRadar(ac);
      const dispPos = this.engine.getDisplayPosition(ac);
      const p = this.worldToScreen(dispPos);
      const isSelected = ac.id === this.engine.selectedAircraftId;
      const isHovered = ac.id === this.hoveredAircraftId;

      let color: string;
      if (isPreEntry) color = '#7f8c9a';
      else if (ac.conflict || ac.terrainWarning || ac.stormWarning) color = '#f87171';
      else if (ac.status === 'AT_STAND') color = '#4ade80';
      else if (ac.status === 'TAXI_OUT' || ac.status === 'READY_DEP' || ac.operation === 'DEP') color = '#e879f9';
      else if (ac.status === 'TAXI_IN' || ac.status === 'LANDING_ROLL') color = '#38bdf8';
      else if (ac.status === 'DIVERTING_EXT') color = '#fb923c';
      else if (ac.status === 'HOLDING') color = '#c084fc';
      else if (ac.status === 'ILS_LOC' || ac.status === 'ILS_FINAL') color = '#60d6ff';
      else color = '#38bdf8';

      // When zoomed into Airport View, render ground aircraft as detailed lit top-down airplanes!
      if (airportZoom && (onGround || ac.status === 'TAKEOFF_ROLL')) {
        this.drawTopDownAirplane(
          ctx,
          p.x,
          p.y,
          ac.heading,
          ac.category,
          color,
          isSelected,
          nowMs,
          0,
          ac.speed > 2
        );
        const statusTxt =
          ac.status === 'AT_STAND'
            ? `${ac.callsign} (${Math.ceil(ac.ground?.turnaroundRemainingSec ?? 0)}s)`
            : ac.status === 'READY_DEP'
              ? `${ac.callsign} [LISTO]`
              : ac.ground?.waitingReason
                ? `${ac.callsign} [ESP]`
                : ac.callsign;
        const lblY = ac.status === 'AT_STAND' ? p.y + 23 : p.y - 16;
        ctx.font = '700 8.5px "JetBrains Mono", monospace';
        const tw = ctx.measureText(statusTxt).width;
        ctx.fillStyle = 'rgba(7, 11, 16, 0.82)';
        ctx.fillRect(p.x - tw / 2 - 4, lblY - 8.5, tw + 8, 12);
        ctx.fillStyle = isSelected ? '#facc15' : '#f8fafc';
        ctx.textAlign = 'center';
        ctx.fillText(statusTxt, p.x, lblY);
        continue;
      }

      if (!inLiveRadar && !isPreEntry) {
        const reportAge = Math.max(0, Math.round(this.engine.simTimeSec - ac.lastReportTimeSec));
        const fade = clamp(1 - reportAge / 22, 0.35, 1);

        ctx.beginPath();
        ctx.arc(p.x, p.y, 11, 0, Math.PI * 2);
        ctx.strokeStyle = this.hexToRgba(isSelected ? '#facc15' : color, fade * 0.75);
        ctx.lineWidth = isSelected ? 1.5 : 1.1;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.moveTo(p.x - 4, p.y);
        ctx.lineTo(p.x + 4, p.y);
        ctx.moveTo(p.x, p.y - 4);
        ctx.lineTo(p.x, p.y + 4);
        ctx.strokeStyle = isSelected ? '#facc15' : color;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        this.drawProceduralTag(ctx, ac, p, color, isSelected, reportAge);
        continue;
      }

      if (!isPreEntry && ac.highlightTimer > 2.5) {
        const frac = (ac.highlightTimer - 2.5) / 3.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 10 + (1 - frac) * 18, 0, Math.PI * 2);
        ctx.strokeStyle = this.hexToRgba(color, frac * 0.6);
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      if (!isPreEntry && !airportZoom) {
        const nearSelected =
          selectedAc &&
          selectedAc.id !== ac.id &&
          selectedAc.status !== 'PRE_ENTRY' &&
          this.engine.isAircraftInLiveRadar(selectedAc) &&
          distanceNm(selectedAc.pos, ac.pos) < 8.5 &&
          Math.abs(selectedAc.altitude - ac.altitude) < 2200;

        if (isSelected || ac.conflict || ac.wakeWarning || ac.proximityAlert || Boolean(nearSelected)) {
          const ringNm = ac.wakeWarning && ac.wakeRequiredNm ? ac.wakeRequiredNm * 0.5 : 1.5;
          const r15Px = ringNm * this.camera.pxPerNm;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r15Px, 0, Math.PI * 2);
          if (ac.conflict) {
            ctx.fillStyle = `rgba(248, 113, 113, ${0.1 + pulse * 0.14})`;
            ctx.fill();
            ctx.strokeStyle = `rgba(248, 113, 113, ${0.65 + pulse * 0.35})`;
            ctx.lineWidth = 1.6;
          } else if (ac.wakeWarning) {
            ctx.strokeStyle = `rgba(192, 132, 252, ${0.55 + pulse * 0.4})`;
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 3]);
          } else if (ac.proximityCaution) {
            ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
            ctx.lineWidth = 1.25;
          } else if (ac.proximityAlert) {
            ctx.strokeStyle = 'rgba(74, 222, 128, 0.58)';
            ctx.lineWidth = 1.1;
          } else if (isSelected) {
            ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
            ctx.lineWidth = 1.1;
          } else {
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
            ctx.lineWidth = 0.9;
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Visible Wake Turbulence Vortex Ribbons + 5 NM Wake Arc behind HEAVY aircraft!
        if (ac.category === 'HEAVY' && ac.trail.length >= 3) {
          const perp = headingToVec(normalizeHeading(ac.heading + 90));
          for (const side of [-1, 1]) {
            ctx.beginPath();
            for (let ti = 0; ti < ac.trail.length; ti++) {
              const tp = this.worldToScreen(ac.trail[ti]);
              const osc = Math.sin(ti * 0.95 - nowMs * 0.007) * 2.4;
              const offPx = side * 4.5 + osc;
              const vx = tp.x + perp.x * offPx;
              const vy = tp.y - perp.y * offPx;
              if (ti === 0) ctx.moveTo(vx, vy);
              else ctx.lineTo(vx, vy);
            }
            ctx.strokeStyle = 'rgba(192, 132, 252, 0.26)';
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }

          if (ac.status === 'ILS_LOC' || ac.status === 'ILS_FINAL' || ac.status === 'APPROACH_CLEARED') {
            const wakeLenPx = 5.0 * this.camera.pxPerNm;
            const backAngle = (ac.heading + 180 - 90) * DEG_TO_RAD;
            ctx.beginPath();
            ctx.arc(p.x, p.y, wakeLenPx, backAngle - 0.24, backAngle + 0.24);
            ctx.strokeStyle = 'rgba(192, 132, 252, 0.48)';
            ctx.lineWidth = 1.3;
            ctx.setLineDash([4, 3]);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }

      // Priority / Emergency Flight pulsing beacon ring!
      if (!isPreEntry && ac.priority && !airportZoom) {
        const prioColor =
          ac.priority === 'MEDEVAC' ? '#ef4444' : ac.priority === 'LOW_FUEL' ? '#f59e0b' : '#facc15';
        const ringR = 9 + pulse * 7;
        ctx.beginPath();
        ctx.arc(p.x, p.y, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = this.hexToRgba(prioColor, 0.55 + pulse * 0.4);
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      for (let i = 0; i < ac.trail.length; i++) {
        const tp = this.worldToScreen(ac.trail[i]);
        const frac = (i + 1) / (ac.trail.length + 1);
        const alpha = frac * (isPreEntry ? 0.3 : 0.58);
        ctx.fillStyle = this.hexToRgba(color, alpha);
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 0.8 + frac * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!isPreEntry && ac.directFixId && !airportZoom) {
        const fix = this.engine.getFixById(ac.directFixId);
        if (fix) {
          const fp = this.worldToScreen(fix.pos);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(fp.x, fp.y);
          ctx.strokeStyle = this.hexToRgba(color, 0.28);
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 5]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      const allowPtl = this.layers.ptl && !airportZoom && this.engine.hasPtlVectors();
      if (allowPtl && ac.speed > 40) {
        const trackVec = headingToVec(ac.track);
        const dist1MinNm = ac.speed / 60;
        const ptlEnd = this.worldToScreen({
          x: ac.pos.x + trackVec.x * dist1MinNm,
          y: ac.pos.y + trackVec.y * dist1MinNm,
        });
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(ptlEnd.x, ptlEnd.y);
        ctx.strokeStyle = this.hexToRgba(color, isPreEntry ? 0.35 : isSelected ? 0.88 : 0.52);
        ctx.lineWidth = isSelected ? 1.4 : 1.0;
        ctx.stroke();
      }

      if (airportZoom) {
        const rwyElev = this.engine.map.airports[0]?.elevationFt ?? 0;
        this.drawTopDownAirplane(
          ctx,
          p.x,
          p.y,
          ac.heading,
          ac.category,
          color,
          isSelected,
          nowMs,
          Math.max(0, ac.altitude - rwyElev),
          ac.status === 'ILS_FINAL' || ac.altitude - rwyElev < 1500
        );
      } else {
        const sz = isSelected ? 4.0 : 3.4;
        if (isSelected) {
          // Crisp 4-corner yellow targeting reticle
          const b = 8.5;
          const arm = 3.5;
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(p.x - b, p.y - b + arm); ctx.lineTo(p.x - b, p.y - b); ctx.lineTo(p.x - b + arm, p.y - b);
          ctx.moveTo(p.x + b - arm, p.y - b); ctx.lineTo(p.x + b, p.y - b); ctx.lineTo(p.x + b, p.y - b + arm);
          ctx.moveTo(p.x + b, p.y + b - arm); ctx.lineTo(p.x + b, p.y + b); ctx.lineTo(p.x + b - arm, p.y + b);
          ctx.moveTo(p.x - b + arm, p.y + b); ctx.lineTo(p.x - b, p.y + b); ctx.lineTo(p.x - b, p.y + b - arm);
          ctx.stroke();
        } else if (isHovered) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Nose heading tick on radar blip
        const hv = headingToVec(ac.heading);
        ctx.beginPath();
        ctx.moveTo(p.x + hv.x * (sz + 1), p.y - hv.y * (sz + 1));
        ctx.lineTo(p.x + hv.x * (sz + 5.5), p.y - hv.y * (sz + 5.5));
        ctx.strokeStyle = isSelected ? '#facc15' : color;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = isSelected ? '#facc15' : '#070b0f';
        ctx.fillRect(p.x - sz, p.y - sz, sz * 2, sz * 2);
        ctx.strokeStyle = isSelected ? '#facc15' : color;
        ctx.lineWidth = isSelected ? 1.8 : 1.5;
        ctx.strokeRect(p.x - sz, p.y - sz, sz * 2, sz * 2);
      }

      this.drawDataTag(ctx, ac, p, color, isSelected, isPreEntry, hasSsr);
    }

    // Pulsing STCA Conflict Link Line + Midpoint Separation Pill
    if (!airportZoom) {
      const drawnPairs = new Set<string>();
      for (const a of this.engine.aircraft) {
        if (!a.conflict || a.conflictWith.length === 0) continue;
        for (const otherCs of a.conflictWith) {
          const b = this.engine.aircraft.find((x) => x.callsign === otherCs);
          if (!b) continue;
          const pairKey = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
          if (drawnPairs.has(pairKey)) continue;
          drawnPairs.add(pairKey);

          const pa = this.worldToScreen(a.pos);
          const pb = this.worldToScreen(b.pos);
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.strokeStyle = `rgba(239, 68, 68, ${(0.55 + pulse * 0.45).toFixed(2)})`;
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          ctx.stroke();
          ctx.setLineDash([]);

          const mx = (pa.x + pb.x) / 2;
          const my = (pa.y + pb.y) / 2;
          const dHoriz = distanceNm(a.pos, b.pos);
          const dVert = Math.round(Math.abs(a.altitude - b.altitude) / 100) * 100;
          const pill = `${dHoriz.toFixed(1)}NM/${dVert}ft`;
          ctx.font = '700 8.5px "JetBrains Mono", monospace';
          const tw = ctx.measureText(pill).width;
          ctx.fillStyle = 'rgba(127, 29, 29, 0.94)';
          ctx.fillRect(mx - tw / 2 - 4, my - 7, tw + 8, 14);
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1;
          ctx.strokeRect(mx - tw / 2 - 4, my - 7, tw + 8, 14);
          ctx.fillStyle = '#fee2e2';
          ctx.textAlign = 'center';
          ctx.fillText(pill, mx, my + 3);
        }
      }
    }
  }

  private drawProceduralTag(
    ctx: CanvasRenderingContext2D,
    ac: Aircraft,
    p: { x: number; y: number },
    color: string,
    isSelected: boolean,
    reportAgeSec: number
  ): void {
    const boxX = p.x + 12;
    const boxY = p.y - 24;
    const line1 = `${ac.callsign} [RPT]`;
    const curH = String(Math.round(ac.lastReportAlt / 100)).padStart(2, '0');
    const cmdH = String(Math.round(ac.commandedAltitude / 100)).padStart(2, '0');
    const line2 = `${curH}→${cmdH} · H${formatHeading(ac.lastReportHeading)}`;
    const line3 = `hace ${reportAgeSec}s`;

    ctx.font = '700 9px "JetBrains Mono", monospace';
    const w1 = ctx.measureText(line1).width;
    ctx.font = '500 8.5px "JetBrains Mono", monospace';
    const w2 = ctx.measureText(line2).width;
    const boxW = Math.max(w1, w2) + 8;
    const boxH = 33;

    if (isSelected) {
      ctx.fillStyle = 'rgba(12, 20, 30, 0.88)';
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(boxX, boxY, boxW, boxH);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = isSelected ? '#fef08a' : this.hexToRgba(color, 0.85);
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.fillText(line1, boxX + 4, boxY + 10);
    ctx.font = '500 8.5px "JetBrains Mono", monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(line2, boxX + 4, boxY + 20);
    ctx.fillStyle = '#64748b';
    ctx.fillText(line3, boxX + 4, boxY + 30);
    this.labelBoxes.set(ac.id, { x: boxX, y: boxY, w: boxW, h: boxH });
  }

  private drawDataTag(
    ctx: CanvasRenderingContext2D,
    ac: Aircraft,
    p: { x: number; y: number },
    color: string,
    isSelected: boolean,
    isPreEntry: boolean,
    hasSsr: boolean
  ): void {
    const heavyTag = ac.category === 'HEAVY' ? ' H' : '';
    const pendingMark = ac.pendingOrders.length > 0 ? ' •' : '';
    const prioPrefix =
      ac.priority === 'MEDEVAC'
        ? '🚑 '
        : ac.priority === 'LOW_FUEL'
          ? '⛽ '
          : ac.priority === 'VIP'
            ? '👑 '
            : '';
    const prioRem =
      ac.priority && ac.priorityDeadlineSec
        ? ` ${Math.max(0, Math.ceil(ac.priorityDeadlineSec - this.engine.simTimeSec))}s`
        : '';
    const line1 = `${prioPrefix}${ac.callsign}${heavyTag}${pendingMark}${prioRem}`;

    const curH = String(Math.round(ac.altitude / 100)).padStart(2, '0');
    const cmdH = String(Math.round(ac.commandedAltitude / 100)).padStart(2, '0');
    let trend = '=';
    if (ac.commandedAltitude > ac.altitude + 120) trend = '↑';
    else if (ac.commandedAltitude < ac.altitude - 120) trend = '↓';
    const line2 = `${curH} ${trend}${cmdH}`;

    const showFullSpeed = hasSsr || Math.hypot(ac.pos.x, ac.pos.y) <= 14;
    const spdPart = showFullSpeed ? `${Math.round(ac.speed)}` : '---';

    const rwy = this.engine.getRunwayById(ac.assignedRunwayId);
    let suffix = '';
    if (isPreEntry) suffix = ` ${ac.entryFixId ?? 'EXT'}`;
    else if (ac.conflict) suffix = ' STCA';
    else if (ac.wakeWarning) suffix = ` WAKE ${ac.wakeRequiredNm ?? 5}NM`;
    else if (ac.stormWarning) suffix = ' CB!';
    else if (ac.terrainWarning) suffix = ' MSA!';
    else if (ac.status === 'DIVERTING_EXT') suffix = ' DIV→';
    else if (ac.status === 'HOLDING') suffix = ac.hold?.anchorFixId ? ` HLD ${ac.hold.anchorFixId}` : ' HOLD';
    else if (ac.activeRouteId) {
      const rte = this.engine.getRouteById(ac.activeRouteId);
      suffix = rte ? ` ${rte.name}` : '';
    } else if (ac.status === 'ILS_FINAL') suffix = this.engine.hasIls() ? ` GS${rwy.name}` : ` VIS${rwy.name}`;
    else if (ac.status === 'ILS_LOC') suffix = this.engine.hasIls() ? ` LOC${rwy.name}` : ` VIS${rwy.name}`;
    else if (ac.clearedIls || ac.commandedIls) suffix = this.engine.hasIls() ? ` ILS${rwy.name}` : ` VIS${rwy.name}`;
    else if (ac.commandedDirectFixId) suffix = ` ${ac.commandedDirectFixId}`;
    else if (ac.operation === 'DEP' && ac.exitFixId) suffix = ` ${ac.exitFixId}`;
    else if (ac.operation === 'DEP' && ac.exitHeadingDeg !== undefined) suffix = ` →${formatHeading(ac.exitHeadingDeg)}°`;
    else suffix = ` ${formatHeading(ac.commandedHeading)}`;
    const line3 = `${spdPart}${suffix}`;

    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    const w1 = ctx.measureText(line1).width;
    ctx.font = '500 9px "JetBrains Mono", monospace';
    const w2 = ctx.measureText(line2).width;
    const w3 = ctx.measureText(line3).width;

    const padX = 4;
    const boxW = Math.max(w1, w2, w3) + padX * 2;
    const boxH = 34;

    // 4-Quadrant Tag De-Overlap (NE, SE, NW, SW) + Leader Line
    const candidates = [
      { x: p.x + 14, y: p.y - boxH - 4, anchorX: p.x + 14, anchorY: p.y - 12 },
      { x: p.x + 14, y: p.y + 8, anchorX: p.x + 14, anchorY: p.y + 18 },
      { x: p.x - boxW - 14, y: p.y - boxH - 4, anchorX: p.x - 14, anchorY: p.y - 12 },
      { x: p.x - boxW - 14, y: p.y + 8, anchorX: p.x - 14, anchorY: p.y + 18 },
    ];
    const overlaps = (c: { x: number; y: number }): boolean =>
      this.placedTagRects.some(
        (r) => c.x < r.x + r.w + 3 && c.x + boxW + 3 > r.x && c.y < r.y + r.h + 3 && c.y + boxH + 3 > r.y
      );
    const chosen = candidates.find((c) => !overlaps(c)) ?? candidates[0];
    const boxX = chosen.x;
    const boxY = chosen.y;
    this.placedTagRects.push({ x: boxX, y: boxY, w: boxW, h: boxH });

    // Thin leader line connecting blip to tag
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(chosen.anchorX, chosen.anchorY);
    ctx.strokeStyle = this.hexToRgba(isSelected ? '#facc15' : color, isPreEntry ? 0.28 : 0.45);
    ctx.lineWidth = 0.9;
    ctx.stroke();

    const isAlert = ac.conflict || ac.terrainWarning || ac.stormWarning;
    if (isSelected || isAlert || ac.priority) {
      ctx.fillStyle = isAlert
        ? 'rgba(69, 10, 10, 0.9)'
        : ac.priority && !isSelected
          ? 'rgba(66, 32, 6, 0.88)'
          : 'rgba(10, 18, 28, 0.88)';
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = isAlert
        ? '#f87171'
        : isSelected
          ? 'rgba(250, 204, 21, 0.88)'
          : ac.priority === 'MEDEVAC'
            ? '#ef4444'
            : '#facc15';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(boxX, boxY, boxW, boxH);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = isSelected ? '#fef08a' : ac.priority ? '#fde047' : color;
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    ctx.fillText(line1, boxX + padX, boxY + 10);
    ctx.fillStyle = isPreEntry ? '#7f8c9a' : isSelected ? '#f8fafc' : color;
    ctx.font = '500 9px "JetBrains Mono", monospace';
    ctx.fillText(line2, boxX + padX, boxY + 21);
    ctx.fillStyle =
      ac.status === 'ILS_FINAL' || ac.status === 'ILS_LOC'
        ? '#facc15'
        : isPreEntry
          ? '#64748b'
          : isSelected
            ? '#cbd5e1'
            : this.hexToRgba(color, 0.85);
    ctx.fillText(line3, boxX + padX, boxY + 31);
    this.labelBoxes.set(ac.id, { x: boxX, y: boxY, w: boxW, h: boxH });
  }

  private drawDragVector(ctx: CanvasRenderingContext2D): void {
    if (!this.dragVector) return;
    const ac = this.engine.getAircraftById(this.dragVector.aircraftId);
    if (!ac) return;

    const dispPos = this.engine.getDisplayPosition(ac);
    const start = this.worldToScreen(dispPos);
    const end = this.worldToScreen(this.dragVector.currentWorld);
    if (Math.hypot(end.x - start.x, end.y - start.y) < 12) return;

    const snappedFix = this.dragVector.snappedFix;
    const snappedRwy = this.dragVector.snappedRunway;
    const lineColor = snappedRwy ? '#34d399' : snappedFix ? '#4ade80' : '#facc15';
    const vec = headingToVec(this.dragVector.headingDeg);
    const farEnd =
      snappedFix || snappedRwy
        ? end
        : this.worldToScreen({ x: dispPos.x + vec.x * 65, y: dispPos.y + vec.y * 65 });

    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(farEnd.x, farEnd.y);
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = snappedRwy ? 2.0 : 1.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(end.x, end.y, 3.8, 0, Math.PI * 2);
    ctx.fillStyle = lineColor;
    ctx.fill();

    const text = snappedRwy
      ? `⚡ SOLTAR → ${this.engine.hasIls() ? 'ILS' : 'VIS'} ${this.engine.getRunwayShortLabel(snappedRwy)}`
      : snappedFix
        ? `DCT ${snappedFix.id} · ${formatHeading(this.dragVector.headingDeg)}°`
        : `HDG ${formatHeading(this.dragVector.headingDeg)}° · ${this.dragVector.distNm.toFixed(1)} NM`;
    ctx.font = '700 10.5px "JetBrains Mono", monospace';
    const tw = ctx.measureText(text).width;
    const px = end.x + 12;
    const py = end.y - 12;
    ctx.fillStyle = 'rgba(10, 15, 22, 0.94)';
    ctx.fillRect(px - 5, py - 11, tw + 10, 18);
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1.1;
    ctx.strokeRect(px - 5, py - 11, tw + 10, 18);
    ctx.fillStyle = lineColor;
    ctx.textAlign = 'left';
    ctx.fillText(text, px, py + 2);
  }

  private drawToolOverlay(ctx: CanvasRenderingContext2D): void {
    let text = '';
    let border = '#facc15';

    if (this.toolMode === 'dct_pick') {
      text = 'MODO DCT: Haz clic en un waypoint del radar (Esc cancelar)';
    } else if (this.toolMode === 'hold_pick') {
      text = 'MODO HOLD: Clic en un waypoint para esperar ahí, o pulsa OK para posición actual';
      border = '#c084fc';
    } else if (this.toolMode === 'place_waypoint') {
      const maxWp = this.engine.getMaxWaypoints();
      text = `COLOCAR WAYPOINT (${this.engine.customFixes.length}/${Number.isFinite(maxWp) ? maxWp : '∞'}): Clic en el mapa (€450) · Esc salir`;
      border = '#fbbf24';
    } else if (this.toolMode === 'place_airport') {
      text = `2º AEROPUERTO (HDG ${formatHeading(this.placeAirportHeadingDeg)}°): Clic en tierra firme · [Q/E] girar · Esc salir`;
      border = '#34d399';
      this.drawSecondaryAirportGhost(ctx);
    } else if (this.toolMode === 'place_simple_runway') {
      text = `NUEVA PISTA INDEPENDIENTE (HDG ${formatHeading(this.simpleRunwayHeadingDeg)}°): [Q/E] girar ángulo · Nunca cruza pistas`;
      border = '#34d399';
      this.drawSimpleRunwayGhost(ctx);
    } else if (this.toolMode === 'route_pick') {
      text = 'EDITOR SID/STAR: Haz clic en fijos/waypoints en orden para trazar la ruta';
      border = '#38bdf8';
    } else if (this.toolMode === 'ground_taxiway') {
      const cfg = this.groundConfig;
      const snapLbl = cfg.snapMode === 'free' ? 'LIBRE' : `${cfg.snapMode}°${cfg.snapToRunwayAxis ? ' PISTA' : ''}`;
      text = this.taxiAnchorPos
        ? `TAXIWAY ${cfg.taxiOneWay ? '→' : '↔'} (${cfg.taxiCategory} · SNAP ${snapLbl}): Clic siguiente punto · Clic dcho corta`
        : `TAXIWAY ${cfg.taxiOneWay ? '→' : '↔'} (${cfg.taxiCategory} · SNAP ${snapLbl}): Clic inicio (salidas normales solo punta ≥82%)`;
      border = '#eab308';
      this.drawGroundTaxiwayGhost(ctx);
    } else if (this.toolMode === 'ground_rapid_exit') {
      text = `⚡ SALIDA RÁPIDA RET (30° · ${this.groundConfig.taxiCategory}): Clic en zona verde central de pista (42%–78%)`;
      border = '#4ade80';
      this.drawGroundRapidExitGhost(ctx);
    } else if (this.toolMode === 'ground_stand') {
      const cat = this.groundConfig.standCategory;
      text = `CONSTRUIR STAND ${cat} (€${STAND_COSTS[cat]}): Clic en terreno válido · [Q/E] orientar · Esc salir`;
      border = '#34d399';
      this.drawGroundStandGhost(ctx);
    } else if (this.toolMode === 'ground_terminal') {
      const tier = this.groundConfig.terminalTier;
      text = `CONSTRUIR TERMINAL ${tier === 'main' ? 'PRINCIPAL' : 'REGIONAL'} (€${TERMINAL_COSTS[tier]}): Clic para colocar · [Q/E] girar`;
      border = '#38bdf8';
      this.drawGroundTerminalGhost(ctx);
    } else if (this.toolMode === 'ground_runway') {
      const spec = RUNWAY_BUILD_SPECS[this.groundConfig.runwayCategory];
      text = `CONSTRUIR PISTA ${spec.label} (€${spec.cost.toLocaleString('es-ES')}): Clic en ${this.engine.map.icao} · [Q/E] orientar viento`;
      border = '#f8fafc';
      this.drawGroundRunwayGhost(ctx);
    } else if (this.toolMode === 'ground_route') {
      text = 'RUTA DE RODAJE: Clic en waypoint de pista y luego en nodos de taxiway';
      border = '#c084fc';
    } else if (this.toolMode === 'ground_flip') {
      text = 'INVERTIR SENTIDO TAXIWAY: Clic en una calle de rodaje para invertir →';
      border = '#facc15';
    } else if (this.toolMode === 'ground_delete') {
      text = 'DEMOLER: Clic en una taxiway o stand libre (+50% reembolso)';
      border = '#f87171';
    }

    if (!text) return;
    ctx.font = '600 10px "JetBrains Mono", monospace';
    const tw = ctx.measureText(text).width;
    const rightPanelOpen =
      this.isGroundToolActive() ||
      this.toolMode === 'route_pick' ||
      this.toolMode === 'place_waypoint' ||
      this.toolMode === 'place_airport' ||
      this.toolMode === 'place_simple_runway';
    const availW = rightPanelOpen ? Math.max(260, this.width - 324) : this.width;
    const x = Math.max(16, (availW - tw) / 2);
    const y = 24;

    ctx.fillStyle = 'rgba(13, 20, 29, 0.94)';
    ctx.fillRect(x - 10, y - 14, tw + 20, 24);
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x - 10, y - 14, tw + 20, 24);
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.fillText(text, x, y + 2);
  }

  private drawSimpleRunwayGhost(ctx: CanvasRenderingContext2D): void {
    const prev = this.engine.computeSimpleRunwayPreview(
      this.simpleRunwayHeadingDeg,
      this.simpleRunwaySide
    );
    const thr = this.worldToScreen(prev.threshold);
    const opp = this.worldToScreen(prev.oppositeEnd);
    const outDir = headingToVec(normalizeHeading(prev.heading + 180));
    const approachEnd = this.worldToScreen({
      x: prev.threshold.x + outDir.x * (this.engine.hasIls() ? 12 : 4.5),
      y: prev.threshold.y + outDir.y * (this.engine.hasIls() ? 12 : 4.5),
    });

    ctx.beginPath();
    ctx.moveTo(thr.x, thr.y);
    ctx.lineTo(approachEnd.x, approachEnd.y);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.moveTo(thr.x, thr.y);
    ctx.lineTo(opp.x, opp.y);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = Math.max(4.5, 0.05 * this.camera.pxPerNm);
    ctx.stroke();

    ctx.fillStyle = '#a7f3d0';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`NUEVA RWY ${prev.name}/${prev.oppositeName} (${formatHeading(prev.heading)}° · IND.)`, thr.x + 10, thr.y - 8);
  }

  private drawSecondaryAirportGhost(ctx: CanvasRenderingContext2D): void {
    if (!this.cursorScreen) return;
    const w = this.screenToWorld(this.cursorScreen.x, this.cursorScreen.y);
    const check = this.engine.canPlaceAirportAt(w);
    const col = check.valid ? '#34d399' : '#f87171';
    const landDir = headingToVec(this.placeAirportHeadingDeg);
    const outDir = headingToVec(normalizeHeading(this.placeAirportHeadingDeg + 180));
    const thr = this.worldToScreen({ x: w.x - landDir.x * 0.75, y: w.y - landDir.y * 0.75 });
    const opp = this.worldToScreen({ x: w.x + landDir.x * 0.75, y: w.y + landDir.y * 0.75 });
    const ilsEnd = this.worldToScreen({
      x: w.x - landDir.x * 0.75 + outDir.x * 10,
      y: w.y - landDir.y * 0.75 + outDir.y * 10,
    });

    ctx.beginPath();
    ctx.moveTo(thr.x, thr.y);
    ctx.lineTo(ilsEnd.x, ilsEnd.y);
    ctx.strokeStyle = this.hexToRgba(col, 0.55);
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.moveTo(thr.x, thr.y);
    ctx.lineTo(opp.x, opp.y);
    ctx.strokeStyle = col;
    ctx.lineWidth = 4;
    ctx.stroke();

    const tag = check.valid
      ? `VÁLIDO · RWY ${String(Math.round(this.placeAirportHeadingDeg / 10) || 36).padStart(2, '0')} (${formatHeading(this.placeAirportHeadingDeg)}°)`
      : `✗ ${check.reason ?? 'No válido'}`;
    ctx.fillStyle = col;
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(tag, this.cursorScreen.x + 14, this.cursorScreen.y - 12);
  }

  private drawGroundTaxiwayGhost(ctx: CanvasRenderingContext2D): void {
    if (!this.cursorScreen) return;
    const rawW = this.screenToWorld(this.cursorScreen.x, this.cursorScreen.y);
    const snapRes = this.resolveGroundTaxiSnap(rawW);
    const targetWorld = snapRes.pos;
    const targetScr = this.worldToScreen(targetWorld);

    // Draw orthogonal CAD alignment guide line if snapped flush with an existing node!
    if (snapRes.guideFrom && snapRes.guideTo) {
      const gf = this.worldToScreen(snapRes.guideFrom);
      const gt = this.worldToScreen(snapRes.guideTo);
      ctx.beginPath();
      ctx.moveTo(gf.x, gf.y);
      ctx.lineTo(gt.x, gt.y);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Highlight snapped node / junction target
    ctx.beginPath();
    ctx.arc(targetScr.x, targetScr.y, snapRes.snappedNode ? 8 : 5.5, 0, Math.PI * 2);
    ctx.strokeStyle = snapRes.snappedNode ? '#4ade80' : '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    if (this.taxiAnchorPos) {
      const startScr = this.worldToScreen(this.taxiAnchorPos);
      const mid: Vec2 = { x: (this.taxiAnchorPos.x + targetWorld.x) / 2, y: (this.taxiAnchorPos.y + targetWorld.y) / 2 };
      const validLoc = this.engine.ground.checkBuildLocation(mid, this.engine.map);
      const rwyAttach = snapRes.snappedNode
        ? { valid: true }
        : this.engine.ground.checkNormalRunwayAttachment(targetWorld, this.engine.map.airports[0]);
      const isOk = validLoc.valid && rwyAttach.valid;
      const col = isOk ? '#facc15' : '#f87171';

      // Preview paved width + centerline!
      const wPx = Math.max(6, (this.groundConfig.taxiCategory === 'HEAVY' ? 0.056 : this.groundConfig.taxiCategory === 'MEDIUM' ? 0.042 : 0.03) * this.camera.pxPerNm);
      ctx.beginPath();
      ctx.moveTo(startScr.x, startScr.y);
      ctx.lineTo(targetScr.x, targetScr.y);
      ctx.strokeStyle = this.hexToRgba(col, 0.24);
      ctx.lineWidth = wPx;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(startScr.x, startScr.y);
      ctx.lineTo(targetScr.x, targetScr.y);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      const lenNm = distanceNm(this.taxiAnchorPos, targetWorld);
      const lenM = Math.round(lenNm * 1852);
      const cost = Math.round(TAXIWAY_COSTS[this.groundConfig.taxiCategory] * Math.max(1, lenNm / 0.25));
      const label = isOk
        ? `${snapRes.angleTag} · ${lenM}m · €${cost}`
        : `✗ ${!rwyAttach.valid ? rwyAttach.reason : validLoc.reason}`;
      ctx.font = '700 10px "JetBrains Mono", monospace';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(7, 12, 20, 0.9)';
      ctx.fillRect(targetScr.x + 10, targetScr.y - 22, tw + 10, 16);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.strokeRect(targetScr.x + 10, targetScr.y - 22, tw + 10, 16);
      ctx.fillStyle = col;
      ctx.textAlign = 'left';
      ctx.fillText(label, targetScr.x + 15, targetScr.y - 11);
    }
  }

  private drawGroundRapidExitGhost(ctx: CanvasRenderingContext2D): void {
    const primary = this.engine.map.airports[0];
    // Highlight the valid mid-runway RET zone (42%–78%) on every active runway!
    for (const rwy of primary.runways) {
      if (!rwy.active) continue;
      const z1 = this.worldToScreen({
        x: rwy.threshold.x + (rwy.oppositeEnd.x - rwy.threshold.x) * 0.42,
        y: rwy.threshold.y + (rwy.oppositeEnd.y - rwy.threshold.y) * 0.42,
      });
      const z2 = this.worldToScreen({
        x: rwy.threshold.x + (rwy.oppositeEnd.x - rwy.threshold.x) * 0.78,
        y: rwy.threshold.y + (rwy.oppositeEnd.y - rwy.threshold.y) * 0.78,
      });
      ctx.beginPath();
      ctx.moveTo(z1.x, z1.y);
      ctx.lineTo(z2.x, z2.y);
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.36)';
      ctx.lineWidth = Math.max(12, 0.068 * this.camera.pxPerNm);
      ctx.lineCap = 'butt';
      ctx.stroke();
    }

    if (!this.cursorScreen) return;
    const rawW = this.screenToWorld(this.cursorScreen.x, this.cursorScreen.y);
    const geom = this.engine.ground.computeRapidExitGeometry(rawW, primary, this.engine.map);
    const col = geom.valid ? '#4ade80' : '#f87171';

    if (geom.rwyPoint && geom.outerPoint) {
      const p1 = this.worldToScreen(geom.rwyPoint);
      const p2 = this.worldToScreen(geom.outerPoint);
      const wPx = Math.max(8, 0.044 * this.camera.pxPerNm);

      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = this.hexToRgba(col, 0.28);
      ctx.lineWidth = wPx;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Preview alternating green/yellow ICAO RET lead-off lights
      if (geom.valid) {
        for (let k = 1; k <= 5; k++) {
          const f = k / 6;
          ctx.fillStyle = k % 2 === 1 ? '#4ade80' : '#facc15';
          ctx.beginPath();
          ctx.arc(p1.x + (p2.x - p1.x) * f, p1.y + (p2.y - p1.y) * f, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const cat = this.groundConfig.taxiCategory;
    const cost = Math.round(RAPID_EXIT_COST_EUR * (cat === 'HEAVY' ? 1.45 : cat === 'LIGHT' ? 0.75 : 1.0));
    const label = geom.valid
      ? `⚡ RET 30° (${cat}) · €${cost.toLocaleString('es-ES')}${geom.snappedOuterNode || geom.splitEdge ? ' · EMPALME AUTO' : ''}`
      : `✗ ${geom.reason ?? 'Acerca a zona verde central de pista'}`;
    ctx.font = '700 10px "JetBrains Mono", monospace';
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(7, 12, 20, 0.92)';
    ctx.fillRect(this.cursorScreen.x + 12, this.cursorScreen.y - 22, tw + 10, 16);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    ctx.strokeRect(this.cursorScreen.x + 12, this.cursorScreen.y - 22, tw + 10, 16);
    ctx.fillStyle = col;
    ctx.textAlign = 'left';
    ctx.fillText(label, this.cursorScreen.x + 17, this.cursorScreen.y - 11);
  }

  private drawGroundStandGhost(ctx: CanvasRenderingContext2D): void {
    if (!this.cursorScreen) return;
    const rawW = this.screenToWorld(this.cursorScreen.x, this.cursorScreen.y);
    const w = this.resolveStandOrTerminalSnap(rawW);
    const scr = this.worldToScreen(w);
    const check = this.engine.ground.checkBuildLocation(w, this.engine.map);
    const col = check.valid ? '#34d399' : '#f87171';
    const cat = this.groundConfig.standCategory;
    const rNm = cat === 'HEAVY' ? 0.044 : cat === 'MEDIUM' ? 0.034 : 0.025;
    const rPx = Math.max(7, rNm * this.camera.pxPerNm);

    ctx.beginPath();
    ctx.arc(scr.x, scr.y, rPx, 0, Math.PI * 2);
    ctx.fillStyle = this.hexToRgba(col, 0.2);
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = col;
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(
      check.valid ? `STAND ${cat} (€${STAND_COSTS[cat]})` : `✗ ${check.reason}`,
      scr.x + rPx + 8,
      scr.y + 4
    );
  }

  private drawGroundTerminalGhost(ctx: CanvasRenderingContext2D): void {
    if (!this.cursorScreen) return;
    const rawW = this.screenToWorld(this.cursorScreen.x, this.cursorScreen.y);
    const w = this.resolveStandOrTerminalSnap(rawW);
    const scr = this.worldToScreen(w);
    const check = this.engine.ground.checkBuildLocation(w, this.engine.map);
    const col = check.valid ? '#38bdf8' : '#f87171';
    const tier = this.groundConfig.terminalTier;
    const wPx = (tier === 'main' ? 0.58 : 0.34) * this.camera.pxPerNm;
    const hPx = (tier === 'main' ? 0.14 : 0.11) * this.camera.pxPerNm;

    ctx.save();
    ctx.translate(scr.x, scr.y);
    ctx.rotate((this.groundConfig.placementHeadingDeg - 90) * DEG_TO_RAD);
    ctx.fillStyle = this.hexToRgba(col, 0.22);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.6;
    ctx.fillRect(-wPx / 2, -hPx / 2, wPx, hPx);
    ctx.strokeRect(-wPx / 2, -hPx / 2, wPx, hPx);
    ctx.restore();

    ctx.fillStyle = col;
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(
      check.valid ? `TERMINAL (€${TERMINAL_COSTS[tier]})` : `✗ ${check.reason}`,
      scr.x + 14,
      scr.y - 14
    );
  }

  private drawGroundRunwayGhost(ctx: CanvasRenderingContext2D): void {
    if (!this.cursorScreen) return;
    const w = this.screenToWorld(this.cursorScreen.x, this.cursorScreen.y);
    const spec = RUNWAY_BUILD_SPECS[this.groundConfig.runwayCategory];
    const hdg = this.groundConfig.placementHeadingDeg;
    const check = this.engine.ground.checkPhysicalRunwayBuild(
      w,
      hdg,
      spec.lengthNm,
      this.engine.map,
      this.engine.map.airports[0]
    );
    const col = check.valid ? (check.crossesRunways.length > 0 ? '#facc15' : '#4ade80') : '#f87171';

    const dir = headingToVec(hdg);
    const half = spec.lengthNm / 2;
    const thr = this.worldToScreen({ x: w.x - dir.x * half, y: w.y - dir.y * half });
    const opp = this.worldToScreen({ x: w.x + dir.x * half, y: w.y + dir.y * half });

    ctx.beginPath();
    ctx.moveTo(thr.x, thr.y);
    ctx.lineTo(opp.x, opp.y);
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(5, 0.048 * this.camera.pxPerNm);
    ctx.stroke();

    const rwyNum = String(Math.round(hdg / 10) || 36).padStart(2, '0');
    const txt = check.valid
      ? check.crossesRunways.length > 0
        ? `PISTA ${rwyNum} (CRUZA ${check.crossesRunways.join(',')}) · €${spec.cost.toLocaleString('es-ES')}`
        : `PISTA ${rwyNum} (${spec.lengthM}m) · €${spec.cost.toLocaleString('es-ES')}`
      : `✗ ${check.reason}`;
    ctx.fillStyle = col;
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(txt, this.cursorScreen.x + 14, this.cursorScreen.y - 14);
  }

  private hexToRgba(hex: string, alpha: number): string {
    let rgb = this.hexRgbCache.get(hex);
    if (!rgb) {
      const clean = hex.replace('#', '');
      const num = parseInt(clean, 16);
      rgb = [(num >> 16) & 255, (num >> 8) & 255, num & 255];
      this.hexRgbCache.set(hex, rgb);
    }
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
  }
}
