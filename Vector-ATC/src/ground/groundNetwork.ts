import type {
  Airport,
  GroundNode,
  GroundTaxiRoute,
  MapDefinition,
  ParkingStand,
  Runway,
  TaxiwayEdge,
  TerminalBuilding,
  Vec2,
  WakeCategory,
} from '../types';
import {
  distanceNm,
  headingToVec,
  normalizeHeading,
  pointInPolygon,
} from '../sim/math';
import { isPointInSea } from '../maps';

export const CATEGORY_RANK: Record<WakeCategory, number> = {
  LIGHT: 1,
  MEDIUM: 2,
  HEAVY: 3,
};

export const TAXIWAY_COSTS: Record<WakeCategory, number> = {
  LIGHT: 350,
  MEDIUM: 700,
  HEAVY: 1400,
};

export const RAPID_EXIT_COST_EUR = 1800;

export const STAND_COSTS: Record<WakeCategory, number> = {
  LIGHT: 1500,
  MEDIUM: 3000,
  HEAVY: 6000,
};

export const TERMINAL_COSTS: Record<'regional' | 'main', number> = {
  regional: 5000,
  main: 11000,
};

export const RUNWAY_BUILD_SPECS: Record<
  WakeCategory,
  { label: string; lengthM: number; lengthNm: number; cost: number }
> = {
  LIGHT: { label: 'Corta (1,800m · Light)', lengthM: 1800, lengthNm: 0.97, cost: 9000 },
  MEDIUM: { label: 'Media (2,650m · Med)', lengthM: 2650, lengthNm: 1.43, cost: 15000 },
  HEAVY: { label: 'Larga (3,400m · Heavy)', lengthM: 3400, lengthNm: 1.84, cost: 22000 },
};

export function categoryFits(aircraftCat: WakeCategory, maxAllowed: WakeCategory): boolean {
  return CATEGORY_RANK[aircraftCat] <= CATEGORY_RANK[maxAllowed];
}

export function runwayCategoryFromLength(lengthNm: number): WakeCategory {
  if (lengthNm >= 1.6) return 'HEAVY';
  if (lengthNm >= 1.2) return 'MEDIUM';
  return 'LIGHT';
}

/** Segment intersection helper in 2D */
function segmentsIntersect(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): boolean {
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const d1 = cross(a1, a2, b1);
  const d2 = cross(a1, a2, b2);
  const d3 = cross(b1, b2, a1);
  const d4 = cross(b1, b2, a2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Distance from point p to segment ab in NM */
function pointToSegmentDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return distanceNm(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Manages the primary airport's physical ground layout (Advanced Mode):
 * - Runway entry/exit waypoints & intersecting runway detection
 * - Unidirectional / bidirectional taxiways with width category
 * - Exterior terminals & parking stands
 * - Custom ground routes tied to runway waypoints + directed Dijkstra fallback
 * - Real-world geographic construction restrictions (Llobregat river, La Ricarda, sea, terrain)
 */
export class GroundManager {
  public nodes: GroundNode[] = [];
  public edges: TaxiwayEdge[] = [];
  public terminals: TerminalBuilding[] = [];
  public stands: ParkingStand[] = [];
  public customGroundRoutes: GroundTaxiRoute[] = [];

  private nextNodeNum = 1;
  private nextEdgeNum = 1;
  private nextStandNum = 1;
  private nextTermNum = 1;
  private nextRouteNum = 1;

  public resetWithStarterLayout(
    primaryAirport: Airport,
    map?: MapDefinition,
    bareCareer = false
  ): void {
    this.nodes = [];
    this.edges = [];
    this.terminals = [];
    this.stands = [];
    this.customGroundRoutes = [];
    this.nextNodeNum = 1;
    this.nextEdgeNum = 1;
    this.nextStandNum = 1;
    this.nextTermNum = 1;
    this.nextRouteNum = 1;

    // Remove any previously custom-built runways on primary airport
    primaryAirport.runways = primaryAirport.runways.filter((r) => !r.customBuilt);

    // Ensure maxCategory & crossing flags on all primary runways (only include starter RET when NOT bareCareer!)
    this.syncRunwayMetadataAndNodes(primaryAirport, !bareCareer);

    const primaryRwy = primaryAirport.runways[0];
    const side = map?.starterTerminal.side ?? 1;
    const termName = map?.starterTerminal.name ?? 'TERMINAL T1';
    const apronPerp = headingToVec(normalizeHeading(primaryRwy.heading + side * 90));

    const lerpRwy = (t: number, offsetNm: number): Vec2 => ({
      x:
        primaryRwy.threshold.x +
        (primaryRwy.oppositeEnd.x - primaryRwy.threshold.x) * t +
        apronPerp.x * offsetNm,
      y:
        primaryRwy.threshold.y +
        (primaryRwy.oppositeEnd.y - primaryRwy.threshold.y) * t +
        apronPerp.y * offsetNm,
    });

    // Find the auto-generated runway nodes for primary runway
    const nThr = this.nodes.find((n) => n.runwayId === primaryRwy.id && n.kind === 'runway_entry')!;
    const exits = this.nodes.filter((n) => n.runwayId === primaryRwy.id && n.kind === 'runway_exit');
    const nRet = exits.find((n) => n.exitType === 'rapid');
    const nExEnd = exits.find((n) => n.exitType !== 'rapid') ?? exits[exits.length - 1];

    if (bareCareer) {
      // BARE CAREER START: 100% ORTHOGONAL 90° layout!
      // 1 runway + 1 Normal End Exit (92%) + exact 90° parallel taxiway + 1 perpendicular Stand (S1), ZERO terminals!
      const twEast = this.createNode('TW-E', lerpRwy(0.04, 0.18), 'taxi');
      const twMid = this.createNode('TW-M', lerpRwy(0.50, 0.18), 'taxi');
      const twWest = this.createNode('TW-W', lerpRwy(0.92, 0.18), 'taxi');

      if (nExEnd) this.createEdge(nExEnd.id, twWest.id, true, 'MEDIUM');
      this.createEdge(twWest.id, twMid.id, true, 'MEDIUM');
      this.createEdge(twMid.id, twEast.id, true, 'MEDIUM');
      if (nThr) this.createEdge(twEast.id, nThr.id, true, 'MEDIUM');

      // Exact 90° perpendicular stand lead-in off TW-M
      const standPos = lerpRwy(0.50, 0.31);
      const stand = this.createStandInternal(standPos, normalizeHeading(primaryRwy.heading + side * 90), 'MEDIUM');
      this.createEdge(twMid.id, stand.nodeId, false, 'MEDIUM');
      this.recomputeStandTerminalProximity();
      return;
    }

    // FULL STARTER LAYOUT (No-Research / Sandbox):
    // 100% Orthogonal Parallel Taxiway + 30° Rapid Exit Taxiway (RET1) + 90° End Exit (EX1) + Rectangular Apron + 3 Perpendicular Stands!
    const tPos = lerpRwy(0.46, 0.44);
    this.terminals.push({
      id: `TERM-${this.nextTermNum++}`,
      name: termName,
      pos: tPos,
      widthNm: 0.62,
      heightNm: 0.14,
      rotationDeg: normalizeHeading(primaryRwy.heading),
      tier: 'main',
    });

    // Compute exact t along runway where a 30° RET starting at t=0.56 meets parallel taxiway at offset 0.18 NM
    const retOffsetT = Math.min(0.84, 0.56 + (0.18 / Math.tan(30 * Math.PI / 180)) / Math.max(0.8, primaryRwy.lengthNm));

    // Exact parallel taxiway spine (offset = 0.18 NM)
    const twEast = this.createNode('TW-E', lerpRwy(0.04, 0.18), 'taxi');
    const twAprE = this.createNode('TW-A', lerpRwy(0.32, 0.18), 'taxi');
    const twAprM = this.createNode('TW-B', lerpRwy(0.46, 0.18), 'taxi');
    const twAprW = this.createNode('TW-C', lerpRwy(0.60, 0.18), 'taxi');
    const twRetJ = this.createNode('TW-R', lerpRwy(retOffsetT, 0.18), 'taxi');
    const twWest = this.createNode('TW-W', lerpRwy(0.92, 0.18), 'taxi');

    // Clean parallel apron taxi-lane (offset = 0.28 NM) with exact 90° connectors!
    const apWest = this.createNode('AP-W', lerpRwy(0.60, 0.28), 'taxi');
    const apMid = this.createNode('AP-C', lerpRwy(0.46, 0.28), 'taxi');
    const apEast = this.createNode('AP-E', lerpRwy(0.32, 0.28), 'taxi');

    // Connect 30° Rapid Exit (RET1) & 90° Normal End Exit (EX1) -> Parallel Taxiway -> 90° Apron -> 90° Threshold
    if (nRet) this.createEdge(nRet.id, twRetJ.id, true, 'MEDIUM', true);
    if (nExEnd) this.createEdge(nExEnd.id, twWest.id, true, 'MEDIUM');
    this.createEdge(twWest.id, twRetJ.id, true, 'MEDIUM');
    this.createEdge(twRetJ.id, twAprW.id, true, 'MEDIUM');
    this.createEdge(twAprW.id, apWest.id, true, 'MEDIUM');
    this.createEdge(apWest.id, apMid.id, true, 'MEDIUM');
    this.createEdge(apMid.id, apEast.id, true, 'MEDIUM');
    this.createEdge(apEast.id, twAprE.id, true, 'MEDIUM');
    this.createEdge(twAprW.id, twAprM.id, true, 'MEDIUM');
    this.createEdge(twAprM.id, twAprE.id, true, 'MEDIUM');
    this.createEdge(twAprE.id, twEast.id, true, 'MEDIUM');
    if (nThr) this.createEdge(twEast.id, nThr.id, true, 'MEDIUM');

    // 3 Starter Stands at exact 90° perpendicular stubs off the apron lane!
    const standSpecs: { t: number; cat: WakeCategory; anchorNode: GroundNode }[] = [
      { t: 0.60, cat: 'MEDIUM', anchorNode: apWest },
      { t: 0.46, cat: 'MEDIUM', anchorNode: apMid },
      { t: 0.32, cat: 'LIGHT', anchorNode: apEast },
    ];

    for (const s of standSpecs) {
      const standPos = lerpRwy(s.t, 0.36);
      const stand = this.createStandInternal(standPos, normalizeHeading(primaryRwy.heading + side * 90), s.cat);
      this.createEdge(s.anchorNode.id, stand.nodeId, false, s.cat);
    }

    this.recomputeStandTerminalProximity();
  }

  public exportState(): {
    nodes: GroundNode[];
    edges: TaxiwayEdge[];
    terminals: TerminalBuilding[];
    stands: ParkingStand[];
    customGroundRoutes: GroundTaxiRoute[];
  } {
    return JSON.parse(
      JSON.stringify({
        nodes: this.nodes,
        edges: this.edges,
        terminals: this.terminals,
        stands: this.stands,
        customGroundRoutes: this.customGroundRoutes,
      })
    );
  }

  public importState(data: {
    nodes: GroundNode[];
    edges: TaxiwayEdge[];
    terminals: TerminalBuilding[];
    stands: ParkingStand[];
    customGroundRoutes: GroundTaxiRoute[];
  }): void {
    this.nodes = JSON.parse(JSON.stringify(data.nodes ?? []));
    this.edges = JSON.parse(JSON.stringify(data.edges ?? []));
    this.terminals = JSON.parse(JSON.stringify(data.terminals ?? []));
    this.stands = JSON.parse(JSON.stringify(data.stands ?? []));
    this.customGroundRoutes = JSON.parse(JSON.stringify(data.customGroundRoutes ?? []));

    const maxSuffix = (ids: string[]): number =>
      ids.reduce((acc, id) => {
        const m = id.match(/(\d+)$/);
        return m ? Math.max(acc, parseInt(m[1], 10)) : acc;
      }, 0);

    this.nextNodeNum = maxSuffix(this.nodes.map((n) => n.id)) + 1;
    this.nextEdgeNum = maxSuffix(this.edges.map((e) => e.id)) + 1;
    this.nextStandNum = maxSuffix(this.stands.map((s) => s.id)) + 1;
    this.nextTermNum = maxSuffix(this.terminals.map((t) => t.id)) + 1;
    this.nextRouteNum = maxSuffix(this.customGroundRoutes.map((r) => r.id)) + 1;
    this.recomputeStandTerminalProximity();
  }

  public syncRunwayMetadataAndNodes(primaryAirport: Airport, includeStarterRapidExit = false): void {
    // 1. Update maxCategory and detect runway crossings
    for (const r of primaryAirport.runways) {
      r.maxCategory = r.maxCategory ?? runwayCategoryFromLength(r.lengthNm);
      r.crossingRunwayIds = [];
    }
    for (let i = 0; i < primaryAirport.runways.length; i++) {
      for (let j = i + 1; j < primaryAirport.runways.length; j++) {
        const a = primaryAirport.runways[i];
        const b = primaryAirport.runways[j];
        if (!a.active || !b.active) continue;
        if (segmentsIntersect(a.threshold, a.oppositeEnd, b.threshold, b.oppositeEnd)) {
          a.crossingRunwayIds!.push(b.id);
          b.crossingRunwayIds!.push(a.id);
        }
      }
    }

    // 2. Ensure every ACTIVE runway has entry (threshold) + Normal End-of-Runway exit (tip 92%)
    //    Rapid Exit (mid-runway 30° RET) is ONLY created when includeStarterRapidExit or built via RET tool!
    for (const rwy of primaryAirport.runways) {
      if (!rwy.active) continue;
      const existing = this.nodes.filter((n) => n.runwayId === rwy.id);
      const lerp = (t: number): Vec2 => ({
        x: rwy.threshold.x + (rwy.oppositeEnd.x - rwy.threshold.x) * t,
        y: rwy.threshold.y + (rwy.oppositeEnd.y - rwy.threshold.y) * t,
      });

      if (existing.length === 0) {
        this.createNode(`${rwy.name}-THR`, lerp(0.04), 'runway_entry', rwy.id);
        if (includeStarterRapidExit) {
          this.createNode(`${rwy.name}-RET1`, lerp(0.56), 'runway_exit', rwy.id, undefined, 'rapid');
        }
        this.createNode(`${rwy.name}-EX1`, lerp(0.92), 'runway_exit', rwy.id, undefined, 'normal');
      } else {
        // Keep physical node coordinates in place (no stretched taxiways!) and re-assign THR/EX/RET roles by proximity to new threshold!
        const sortedByThr = [...existing].sort(
          (a, b) => distanceNm(a.pos, rwy.threshold) - distanceNm(b.pos, rwy.threshold)
        );
        if (sortedByThr[0]) {
          sortedByThr[0].kind = 'runway_entry';
          sortedByThr[0].label = `${rwy.name}-THR`;
          sortedByThr[0].exitType = undefined;
        }
        let normalIdx = 1;
        let rapidIdx = 1;
        for (let k = 1; k < sortedByThr.length; k++) {
          const n = sortedByThr[k];
          n.kind = 'runway_exit';
          const isRapid = n.exitType === 'rapid';
          n.label = isRapid ? `${rwy.name}-RET${rapidIdx++}` : `${rwy.name}-EX${normalIdx++}`;
        }
      }
    }
  }

  /** Compute projection of a world point onto the nearest active runway (t in [0..1], signed lateral offset in NM) */
  public projectOntoNearestRunway(
    pos: Vec2,
    primaryAirport: Airport,
    maxDistNm = 0.55
  ): { runway: Runway; t: number; onRunway: Vec2; signedOffsetNm: number; absOffsetNm: number } | null {
    let best: { runway: Runway; t: number; onRunway: Vec2; signedOffsetNm: number; absOffsetNm: number } | null = null;
    for (const rwy of primaryAirport.runways) {
      if (!rwy.active) continue;
      const dx = rwy.oppositeEnd.x - rwy.threshold.x;
      const dy = rwy.oppositeEnd.y - rwy.threshold.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-6) continue;
      const t = ((pos.x - rwy.threshold.x) * dx + (pos.y - rwy.threshold.y) * dy) / lenSq;
      if (t < -0.05 || t > 1.05) continue;
      const clampedT = Math.max(0, Math.min(1, t));
      const onRunway = {
        x: rwy.threshold.x + dx * clampedT,
        y: rwy.threshold.y + dy * clampedT,
      };
      const perp = headingToVec(normalizeHeading(rwy.heading + 90));
      const signedOffsetNm = (pos.x - onRunway.x) * perp.x + (pos.y - onRunway.y) * perp.y;
      const absOffsetNm = Math.abs(signedOffsetNm);
      if (absOffsetNm <= maxDistNm && (!best || absOffsetNm < best.absOffsetNm)) {
        best = { runway: rwy, t: clampedT, onRunway, signedOffsetNm, absOffsetNm };
      }
    }
    return best;
  }

  /**
   * Computes authentic 30° ICAO Rapid Exit Taxiway (RET) placement geometry in the mid-runway zone (42%–78%).
   * Automatically snaps the outer end onto an existing nearby taxiway node or splits a parallel taxiway edge cleanly!
   */
  public computeRapidExitGeometry(
    cursorWorld: Vec2,
    primaryAirport: Airport,
    map: MapDefinition
  ): {
    valid: boolean;
    reason?: string;
    runway?: Runway;
    rwyPoint?: Vec2;
    outerPoint?: Vec2;
    snappedOuterNode?: GroundNode | null;
    splitEdge?: TaxiwayEdge | null;
    t?: number;
    side?: 1 | -1;
  } {
    const proj = this.projectOntoNearestRunway(cursorWorld, primaryAirport, 0.48);
    if (!proj) {
      return { valid: false, reason: 'Acércate a la zona central de una pista activa' };
    }
    const { runway, t, onRunway, signedOffsetNm } = proj;
    if (t < 0.42 || t > 0.78) {
      return {
        valid: false,
        reason: t < 0.42 ? 'Demasiado cerca de la cabecera (zona RET: 42%–78%)' : 'Zona de punta de pista: ahí usa salida normal 90°',
        runway,
        rwyPoint: onRunway,
      };
    }

    // Check spacing against existing exits on this runway
    const tooClose = this.nodes.some(
      (n) => n.runwayId === runway.id && distanceNm(n.pos, onRunway) < 0.14
    );
    if (tooClose) {
      return { valid: false, reason: 'Demasiado cerca de otra salida de pista', runway, rwyPoint: onRunway };
    }

    const side: 1 | -1 = signedOffsetNm >= 0 ? 1 : -1;
    const retHeading = normalizeHeading(runway.heading + side * 30);
    const retDir = headingToVec(retHeading);
    const lateralTargetNm = Math.max(0.16, Math.min(0.24, Math.abs(signedOffsetNm) > 0.1 ? Math.abs(signedOffsetNm) : 0.18));
    // Distance along 30° vector to reach lateralTargetNm: dist = lateral / sin(30°) = 2 * lateral
    const segLen = lateralTargetNm / Math.sin(30 * Math.PI / 180);
    let outerPoint: Vec2 = {
      x: onRunway.x + retDir.x * segLen,
      y: onRunway.y + retDir.y * segLen,
    };

    const checkOuter = this.checkBuildLocation(outerPoint, map);
    if (!checkOuter.valid) {
      return { valid: false, reason: checkOuter.reason, runway, rwyPoint: onRunway, outerPoint };
    }

    // Snap cleanly to an existing taxiway node OR splice onto an existing parallel taxiway edge!
    let snappedOuterNode = this.findNearestNode(outerPoint, 0.085);
    if (snappedOuterNode && snappedOuterNode.runwayId === runway.id) snappedOuterNode = null;
    let splitEdge: TaxiwayEdge | null = null;
    if (snappedOuterNode) {
      outerPoint = { ...snappedOuterNode.pos };
    } else {
      const nearEdge = this.findEdgeNear(outerPoint, 0.07);
      if (nearEdge) {
        const na = this.getNodeById(nearEdge.fromNodeId);
        const nb = this.getNodeById(nearEdge.toNodeId);
        if (na && nb && na.runwayId !== runway.id && nb.runwayId !== runway.id) {
          const dx = nb.pos.x - na.pos.x;
          const dy = nb.pos.y - na.pos.y;
          const lenSq = dx * dx + dy * dy;
          if (lenSq > 1e-6) {
            const u = Math.max(0.12, Math.min(0.88, ((outerPoint.x - na.pos.x) * dx + (outerPoint.y - na.pos.y) * dy) / lenSq));
            outerPoint = { x: na.pos.x + dx * u, y: na.pos.y + dy * u };
            splitEdge = nearEdge;
          }
        }
      }
    }

    return {
      valid: true,
      runway,
      rwyPoint: onRunway,
      outerPoint,
      snappedOuterNode,
      splitEdge,
      t,
      side,
    };
  }

  /** Enforce that normal manual taxiway connections off a runway can ONLY be placed at the runway tips (≤12% or ≥82%) */
  public checkNormalRunwayAttachment(
    pos: Vec2,
    primaryAirport: Airport
  ): { valid: boolean; reason?: string; attachRunway?: Runway; attachKind?: 'runway_entry' | 'runway_exit'; onRunway?: Vec2 } {
    const proj = this.projectOntoNearestRunway(pos, primaryAirport, 0.055);
    if (!proj) return { valid: true };
    if (proj.t <= 0.12) {
      return { valid: true, attachRunway: proj.runway, attachKind: 'runway_entry', onRunway: proj.onRunway };
    }
    if (proj.t >= 0.82) {
      return { valid: true, attachRunway: proj.runway, attachKind: 'runway_exit', onRunway: proj.onRunway };
    }
    return {
      valid: false,
      reason: 'Salidas normales (90°) solo en la punta de pista (≥82%). Usa ⚡ Salida Rápida (RET 30°) para salidas en mitad de pista.',
    };
  }

  /** Splits an existing taxiway edge at `pos` to create a clean T-junction node */
  public splitEdgeAtPoint(edgeId: string, pos: Vec2): GroundNode | null {
    const idx = this.edges.findIndex((e) => e.id === edgeId);
    if (idx === -1) return null;
    const old = this.edges[idx];
    const midNode = this.createNode(`T${this.nodes.length + 1}`, pos, 'taxi');
    this.edges.splice(idx, 1);
    this.createEdge(old.fromNodeId, midNode.id, old.oneWay, old.maxCategory, old.isRapidExit);
    this.createEdge(midNode.id, old.toNodeId, old.oneWay, old.maxCategory, old.isRapidExit);
    return midNode;
  }

  /** Checks whether a runway has at least one connected mid-runway Rapid Exit Taxiway */
  public hasConnectedRapidExit(runwayId: string): boolean {
    return this.nodes.some(
      (n) =>
        n.runwayId === runwayId &&
        n.kind === 'runway_exit' &&
        n.exitType === 'rapid' &&
        this.edges.some((e) => e.fromNodeId === n.id || (!e.oneWay && e.toNodeId === n.id))
    );
  }

  /** Flip one-way taxiway flow cleanly when runways reverse so ground ops remain connected */
  public flipAllOneWayEdges(): void {
    for (const e of this.edges) {
      if (!e.oneWay) continue;
      const tmp = e.fromNodeId;
      e.fromNodeId = e.toNodeId;
      e.toNodeId = tmp;
    }
  }

  public getNodeById(id: string | null | undefined): GroundNode | undefined {
    if (!id) return undefined;
    return this.nodes.find((n) => n.id === id);
  }

  public getStandById(id: string | null | undefined): ParkingStand | undefined {
    if (!id) return undefined;
    return this.stands.find((s) => s.id === id);
  }

  public getRunwayEntryNode(runwayId: string): GroundNode | undefined {
    return this.nodes.find((n) => n.runwayId === runwayId && n.kind === 'runway_entry');
  }

  public getRunwayExitNodes(runwayId: string): GroundNode[] {
    return this.nodes.filter((n) => n.runwayId === runwayId && n.kind === 'runway_exit');
  }

  public findNearestNode(pos: Vec2, maxDistNm: number): GroundNode | null {
    let best: GroundNode | null = null;
    let bestD = maxDistNm;
    for (const n of this.nodes) {
      const d = distanceNm(pos, n.pos);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  public findEdgeNear(pos: Vec2, maxDistNm: number): TaxiwayEdge | null {
    let best: TaxiwayEdge | null = null;
    let bestD = maxDistNm;
    for (const e of this.edges) {
      const a = this.getNodeById(e.fromNodeId);
      const b = this.getNodeById(e.toNodeId);
      if (!a || !b) continue;
      const d = pointToSegmentDist(pos, a.pos, b.pos);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  /** Validate whether a ground point is buildable (respecting local rivers, reserves, sea, urban/mountains!) */
  public checkBuildLocation(pos: Vec2, map: MapDefinition): { valid: boolean; reason?: string } {
    if (Math.hypot(pos.x, pos.y) > 4.4) {
      return { valid: false, reason: `Fuera del perímetro del aeropuerto ${map.icao}` };
    }
    if (isPointInSea(pos, map)) {
      return { valid: false, reason: 'No construible sobre el mar' };
    }
    for (const rz of map.restrictedZones) {
      if (rz.kind === 'nature' && pointInPolygon(pos, rz.polygon)) {
        return { valid: false, reason: `Zona protegida (${rz.name})` };
      }
      if (rz.kind === 'urban' && pointInPolygon(pos, rz.polygon)) {
        return { valid: false, reason: 'Zona urbana restringida' };
      }
    }
    for (const tz of map.terrainZones) {
      if (pointInPolygon(pos, tz.polygon)) {
        return { valid: false, reason: `Terreno elevado (${tz.name})` };
      }
    }
    // Check Río Llobregat channel exclusion
    for (const river of map.rivers) {
      for (let i = 0; i < river.points.length - 1; i++) {
        const d = pointToSegmentDist(pos, river.points[i], river.points[i + 1]);
        if (d < river.widthNm * 0.85) {
          return { valid: false, reason: `Cauce protegido (${river.name})` };
        }
      }
    }
    return { valid: true };
  }

  public checkPhysicalRunwayBuild(
    center: Vec2,
    headingDeg: number,
    lengthNm: number,
    map: MapDefinition,
    primaryAirport: Airport
  ): { valid: boolean; reason?: string; crossesRunways: string[] } {
    const dir = headingToVec(headingDeg);
    const half = lengthNm / 2;
    const thr: Vec2 = { x: center.x - dir.x * half, y: center.y - dir.y * half };
    const opp: Vec2 = { x: center.x + dir.x * half, y: center.y + dir.y * half };

    // Sample 7 points along the entire runway footprint so it cannot cut into La Ricarda, sea, or Llobregat!
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const sample: Vec2 = { x: thr.x + (opp.x - thr.x) * t, y: thr.y + (opp.y - thr.y) * t };
      const check = this.checkBuildLocation(sample, map);
      if (!check.valid) {
        return { valid: false, reason: check.reason, crossesRunways: [] };
      }
    }

    // Cannot sit directly on top of a terminal
    for (const term of this.terminals) {
      if (pointToSegmentDist(term.pos, thr, opp) < 0.14) {
        return { valid: false, reason: `Colisiona con ${term.name}`, crossesRunways: [] };
      }
    }

    // Check overlap vs valid crosswind intersection with existing active runways
    const crossesRunways: string[] = [];
    for (const rwy of primaryAirport.runways) {
      if (!rwy.active) continue;
      if (segmentsIntersect(thr, opp, rwy.threshold, rwy.oppositeEnd)) {
        const angleDiff = Math.abs(((headingDeg - rwy.heading + 540) % 180) - 90);
        // If nearly parallel and overlapping, reject; if crossing at >= 20°, allow crosswind crossing!
        const minAngle = Math.min(
          Math.abs(normalizeHeading(headingDeg - rwy.heading)),
          Math.abs(normalizeHeading(headingDeg - rwy.heading - 180))
        );
        if (minAngle < 20 || minAngle > 160) {
          return { valid: false, reason: `Solapa pista ${rwy.name}`, crossesRunways: [] };
        }
        void angleDiff;
        crossesRunways.push(rwy.name);
      } else {
        // Check too close parallel spacing
        const dMid = pointToSegmentDist(center, rwy.threshold, rwy.oppositeEnd);
        if (dMid < 0.22) {
          return { valid: false, reason: `Demasiado cerca de pista ${rwy.name}`, crossesRunways: [] };
        }
      }
    }

    return { valid: true, crossesRunways };
  }

  public addCustomPhysicalRunway(
    center: Vec2,
    headingDeg: number,
    category: WakeCategory,
    primaryAirport: Airport
  ): Runway {
    const spec = RUNWAY_BUILD_SPECS[category];
    const hdg = Math.round(normalizeHeading(headingDeg));
    const oppHdg = Math.round(normalizeHeading(hdg + 180));
    const n1 = String(Math.round(hdg / 10) || 36).padStart(2, '0');
    const n2 = String(Math.round(oppHdg / 10) || 36).padStart(2, '0');

    // Disambiguate if a runway with same number exists
    const existsSame = primaryAirport.runways.some((r) => r.name.startsWith(n1));
    const name = existsSame ? `${n1}C` : n1;
    const oppName = existsSame ? `${n2}C` : n2;

    const dir = headingToVec(hdg);
    const half = spec.lengthNm / 2;

    const rwy: Runway = {
      id: `${primaryAirport.icao}-C${primaryAirport.runways.length + 1}`,
      airportIcao: primaryAirport.icao,
      name,
      oppositeName: oppName,
      threshold: { x: center.x - dir.x * half, y: center.y - dir.y * half },
      oppositeEnd: { x: center.x + dir.x * half, y: center.y + dir.y * half },
      heading: hdg,
      lengthNm: spec.lengthNm,
      ilsRangeNm: 16,
      glideslopeDeg: 3.0,
      active: true,
      elevationFt: primaryAirport.elevationFt,
      maxCategory: category,
      customBuilt: true,
    };

    primaryAirport.runways.push(rwy);
    this.syncRunwayMetadataAndNodes(primaryAirport);
    return rwy;
  }

  public createNode(
    label: string,
    pos: Vec2,
    kind: GroundNode['kind'],
    runwayId?: string,
    standId?: string,
    exitType?: 'normal' | 'rapid'
  ): GroundNode {
    const node: GroundNode = {
      id: `GN-${this.nextNodeNum++}`,
      label,
      pos: { x: Number(pos.x.toFixed(4)), y: Number(pos.y.toFixed(4)) },
      kind,
      runwayId,
      standId,
      exitType,
    };
    this.nodes.push(node);
    return node;
  }

  public createEdge(
    fromNodeId: string,
    toNodeId: string,
    oneWay: boolean,
    maxCategory: WakeCategory,
    isRapidExit = false
  ): TaxiwayEdge | null {
    if (fromNodeId === toNodeId) return null;
    // Update existing edge if same pair already connected
    const existing = this.edges.find(
      (e) =>
        (e.fromNodeId === fromNodeId && e.toNodeId === toNodeId) ||
        (e.fromNodeId === toNodeId && e.toNodeId === fromNodeId)
    );
    if (existing) {
      existing.fromNodeId = fromNodeId;
      existing.toNodeId = toNodeId;
      existing.oneWay = oneWay;
      existing.maxCategory = maxCategory;
      if (isRapidExit) existing.isRapidExit = true;
      return existing;
    }

    const edge: TaxiwayEdge = {
      id: `TW-${this.nextEdgeNum++}`,
      fromNodeId,
      toNodeId,
      oneWay,
      maxCategory,
      isRapidExit: isRapidExit || undefined,
    };
    this.edges.push(edge);
    return edge;
  }

  public flipEdgeDirection(edgeId: string): void {
    const e = this.edges.find((x) => x.id === edgeId);
    if (!e) return;
    const tmp = e.fromNodeId;
    e.fromNodeId = e.toNodeId;
    e.toNodeId = tmp;
    e.oneWay = true;
  }

  public removeEdge(edgeId: string): boolean {
    const idx = this.edges.findIndex((e) => e.id === edgeId);
    if (idx === -1) return false;
    this.edges.splice(idx, 1);
    // Clean orphan pure-taxi nodes
    this.nodes = this.nodes.filter((n) => {
      if (n.kind !== 'taxi') return true;
      return this.edges.some((e) => e.fromNodeId === n.id || e.toNodeId === n.id);
    });
    return true;
  }

  public addTerminal(pos: Vec2, tier: 'regional' | 'main', rotationDeg: number): TerminalBuilding {
    const term: TerminalBuilding = {
      id: `TERM-${this.nextTermNum++}`,
      name: `TERMINAL T${this.nextTermNum}`,
      pos: { x: Number(pos.x.toFixed(4)), y: Number(pos.y.toFixed(4)) },
      widthNm: tier === 'main' ? 0.58 : 0.34,
      heightNm: tier === 'main' ? 0.14 : 0.11,
      rotationDeg: Math.round(normalizeHeading(rotationDeg)),
      tier,
    };
    this.terminals.push(term);
    this.recomputeStandTerminalProximity();
    return term;
  }

  private createStandInternal(pos: Vec2, headingDeg: number, maxCategory: WakeCategory): ParkingStand {
    const standName = `S${this.nextStandNum++}`;
    const standId = `ST-${standName}`;
    const node = this.createNode(standName, pos, 'stand', undefined, standId);
    const stand: ParkingStand = {
      id: standId,
      name: standName,
      pos: { ...node.pos },
      headingDeg,
      maxCategory,
      nodeId: node.id,
      occupiedByAircraftId: null,
      reservedByAircraftId: null,
      nearTerminal: false,
    };
    this.stands.push(stand);
    return stand;
  }

  public addStand(pos: Vec2, headingDeg: number, maxCategory: WakeCategory): ParkingStand {
    const stand = this.createStandInternal(pos, headingDeg, maxCategory);
    // Auto-connect if placed right next to an existing taxiway node (< 0.14 NM)
    const nearby = this.nodes
      .filter((n) => n.id !== stand.nodeId && n.kind === 'taxi')
      .sort((a, b) => distanceNm(pos, a.pos) - distanceNm(pos, b.pos))[0];
    if (nearby && distanceNm(pos, nearby.pos) < 0.16) {
      this.createEdge(nearby.id, stand.nodeId, false, maxCategory);
    }
    this.recomputeStandTerminalProximity();
    return stand;
  }

  public recomputeStandTerminalProximity(): void {
    for (const s of this.stands) {
      s.nearTerminal = this.terminals.some((t) => distanceNm(s.pos, t.pos) <= t.widthNm * 0.65 + 0.16);
    }
  }

  public addCustomGroundRoute(route: Omit<GroundTaxiRoute, 'id'>): GroundTaxiRoute {
    const created: GroundTaxiRoute = {
      ...route,
      id: `GR-${this.nextRouteNum++}`,
    };
    this.customGroundRoutes.push(created);
    return created;
  }

  public removeCustomGroundRoute(routeId: string): void {
    this.customGroundRoutes = this.customGroundRoutes.filter((r) => r.id !== routeId);
  }

  /**
   * Directed shortest path between startNodeId and endNodeId respecting:
   * - edge oneWay direction
   * - edge maxCategory >= aircraftCat
   */
  public findPath(
    startNodeId: string,
    endNodeId: string,
    aircraftCat: WakeCategory
  ): string[] | null {
    if (startNodeId === endNodeId) return [startNodeId];

    const dist = new Map<string, number>();
    const prev = new Map<string, string>();
    const unvisited = new Set<string>();

    for (const n of this.nodes) {
      dist.set(n.id, Number.POSITIVE_INFINITY);
      unvisited.add(n.id);
    }
    dist.set(startNodeId, 0);

    while (unvisited.size > 0) {
      let cur: string | null = null;
      let bestD = Number.POSITIVE_INFINITY;
      for (const id of unvisited) {
        const d = dist.get(id) ?? Number.POSITIVE_INFINITY;
        if (d < bestD) {
          bestD = d;
          cur = id;
        }
      }
      if (!cur || !Number.isFinite(bestD)) break;
      if (cur === endNodeId) break;
      unvisited.delete(cur);

      const curNode = this.getNodeById(cur);
      if (!curNode) continue;

      for (const edge of this.edges) {
        if (!categoryFits(aircraftCat, edge.maxCategory)) continue;
        let nextId: string | null = null;
        if (edge.fromNodeId === cur) nextId = edge.toNodeId;
        else if (!edge.oneWay && edge.toNodeId === cur) nextId = edge.fromNodeId;
        if (!nextId || !unvisited.has(nextId)) continue;

        const nextNode = this.getNodeById(nextId);
        if (!nextNode) continue;

        // Slight preference for wider/cleaner paths, primarily distance-based
        const stepCost = distanceNm(curNode.pos, nextNode.pos);
        const alt = bestD + stepCost;
        if (alt < (dist.get(nextId) ?? Number.POSITIVE_INFINITY)) {
          dist.set(nextId, alt);
          prev.set(nextId, cur);
        }
      }
    }

    if (!prev.has(endNodeId)) return null;
    const path: string[] = [];
    let crawl: string | undefined = endNodeId;
    while (crawl) {
      path.unshift(crawl);
      crawl = prev.get(crawl);
    }
    return path;
  }

  /**
   * Plan taxi-in route from a runway exit waypoint to a free compatible stand.
   * Honors player's Custom Ground Route for that runway exit waypoint first!
   */
  public planTaxiIn(
    runwayId: string,
    aircraftCat: WakeCategory
  ): { exitNode: GroundNode; stand: ParkingStand; pathNodeIds: string[] } | null {
    // Prefer mid-runway 30° Rapid Exit Taxiways (RET) first for faster rollout & lower runway occupancy!
    const exits = [...this.getRunwayExitNodes(runwayId)].sort(
      (a, b) => Number(b.exitType === 'rapid') - Number(a.exitType === 'rapid')
    );
    const freeStands = this.stands.filter(
      (s) =>
        !s.occupiedByAircraftId &&
        !s.reservedByAircraftId &&
        categoryFits(aircraftCat, s.maxCategory)
    );
    if (exits.length === 0 || freeStands.length === 0) return null;

    // Prefer stands near a terminal first, and tighter category fit so small planes don't hog Heavy stands!
    freeStands.sort(
      (a, b) =>
        Number(b.nearTerminal) - Number(a.nearTerminal) ||
        CATEGORY_RANK[a.maxCategory] - CATEGORY_RANK[b.maxCategory]
    );

    for (const exitNode of exits) {
      // 1. Check if player defined a custom arrival taxi route starting from this runway exit waypoint
      const customRoute = this.customGroundRoutes.find(
        (r) => r.kind === 'ARR_EXIT' && r.runwayNodeId === exitNode.id && r.nodeIds.length >= 2
      );
      if (customRoute && this.validateCustomNodeChain(customRoute.nodeIds, aircraftCat)) {
        const lastCustomId = customRoute.nodeIds[customRoute.nodeIds.length - 1];
        for (const stand of freeStands) {
          const tail = this.findPath(lastCustomId, stand.nodeId, aircraftCat);
          if (tail) {
            return {
              exitNode,
              stand,
              pathNodeIds: [...customRoute.nodeIds.slice(0, -1), ...tail],
            };
          }
        }
      }

      // 2. Directed shortest path directly from exit to best free stand
      for (const stand of freeStands) {
        const path = this.findPath(exitNode.id, stand.nodeId, aircraftCat);
        if (path) {
          return { exitNode, stand, pathNodeIds: path };
        }
      }
    }

    return null;
  }

  /**
   * Plan taxi-out route from stand to a departure runway entry threshold.
   * Honors player's Custom Ground Route for that runway entry waypoint!
   */
  public planTaxiOut(
    stand: ParkingStand,
    runwayId: string,
    aircraftCat: WakeCategory
  ): { entryNode: GroundNode; pathNodeIds: string[] } | null {
    const entryNode = this.getRunwayEntryNode(runwayId);
    if (!entryNode) return null;

    // 1. Check custom departure route ending at this runway entry waypoint
    const customRoute = this.customGroundRoutes.find(
      (r) => r.kind === 'DEP_ENTRY' && r.runwayNodeId === entryNode.id && r.nodeIds.length >= 2
    );
    if (customRoute && this.validateCustomNodeChain(customRoute.nodeIds, aircraftCat)) {
      const firstCustomId = customRoute.nodeIds[0];
      const lead = this.findPath(stand.nodeId, firstCustomId, aircraftCat);
      if (lead) {
        return {
          entryNode,
          pathNodeIds: [...lead.slice(0, -1), ...customRoute.nodeIds],
        };
      }
    }

    // 2. Directed shortest path directly to threshold
    const path = this.findPath(stand.nodeId, entryNode.id, aircraftCat);
    if (!path) return null;
    return { entryNode, pathNodeIds: path };
  }

  private validateCustomNodeChain(nodeIds: string[], aircraftCat: WakeCategory): boolean {
    for (let i = 0; i < nodeIds.length - 1; i++) {
      const a = nodeIds[i];
      const b = nodeIds[i + 1];
      const ok = this.edges.some(
        (e) =>
          categoryFits(aircraftCat, e.maxCategory) &&
          ((e.fromNodeId === a && e.toNodeId === b) ||
            (!e.oneWay && e.fromNodeId === b && e.toNodeId === a))
      );
      if (!ok) return false;
    }
    return true;
  }

  public isStandConnected(stand: ParkingStand): boolean {
    return this.edges.some((e) => e.fromNodeId === stand.nodeId || e.toNodeId === stand.nodeId);
  }

  public getStandStats(): { total: number; free: number; busy: number } {
    const total = this.stands.length;
    const busy = this.stands.filter((s) => s.occupiedByAircraftId || s.reservedByAircraftId).length;
    return { total, free: total - busy, busy };
  }

  public releaseAircraftStands(aircraftId: string): void {
    for (const s of this.stands) {
      if (s.occupiedByAircraftId === aircraftId) s.occupiedByAircraftId = null;
      if (s.reservedByAircraftId === aircraftId) s.reservedByAircraftId = null;
    }
  }
}
