/**
 * Parametric venue generator.
 *
 * The seating bowl is modelled as a family of offset superellipses around the
 * field: |x/a|^n + |y/b|^n = 1 (n = 2 gives a circle/oval, larger n gives a
 * rounded rectangle). Row r of a tier sits at offset d = tier.start + r * depth
 * from the inner boundary and at height base + r * rise. Seats are laid out
 * along each row by arc length and grouped into blocks separated by aisles.
 *
 * Rows per tier are not hand-written: they are added one at a time until the
 * tier holds its share of the venue capacity, so the model's seat count is
 * calibrated against the real capacity.
 *
 * This module is pure (no DOM, no three.js) so it runs on the server for the
 * mobile API as well as in the browser viewer.
 */
import type { FacilitySpec, GateSpec, SeatRef, StandSpec, TierSpec, Vec3, VenueSpec } from "./types.js";

export const SEAT_WIDTH = 0.55;
const AISLE_WIDTH = 1.4;
const ROW_DEPTH = 0.85;
const BLOCK_TARGET_LENGTH = 17; // metres of front row per block (~30 seats)
const FRONT_GAP = 2; // gap between the field boundary and row 1
const EYE_HEIGHT = 1.15;
const WALK_SPEED = 1.2; // m/s

export interface TierGeom {
  level: number;
  /** Offset of row 1 from the inner boundary */
  start: number;
  rows: number;
  depth: number;
  rise: number;
  /** Height of row 1 */
  base: number;
}

export interface BlockGeom {
  index: number;
  stand: string;
  level: number;
  label: string;
  fracStart: number;
  fracEnd: number;
  /** Seats in each row (index 0 = row 1) */
  rows: number[];
  /** Global index of seat 1 in each row */
  rowStart: number[];
  first: number;
  seatCount: number;
  /** Angle of the block's centre, used for gate assignment and labels */
  midDeg: number;
  /** Angle of the aisle at the start of the block (seat 1 side) */
  aisleDeg: number;
  /** Angle of the aisle at the end of the block (last seat side) */
  endAisleDeg: number;
}

export interface StandGeom {
  id: string;
  name: string;
  from: number;
  /** End angle, unwrapped so that to > from */
  to: number;
  levels: number[];
}

export interface Layout {
  spec: VenueSpec;
  n: number;
  tiers: TierGeom[];
  stands: StandGeom[];
  blocks: BlockGeom[];
  /** x, y, z per seat */
  positions: Float32Array;
  /** Rotation about the vertical axis so the seat faces the field */
  yaws: Float32Array;
  blockOf: Uint32Array;
  totalSeats: number;
  /** Ground-level concourse ring behind the lower tier */
  concourse: number;
  /** Outer edge of the structure, as an offset from the field boundary */
  outer: number;
  /** Rough overall radius of the venue, for framing the camera */
  radius: number;
  /** Height of the top row */
  height: number;
}

// ── Curve helpers ──────────────────────────────────────────────────────────

const rad = (deg: number) => (deg * Math.PI) / 180;

function exponentFor(spec: VenueSpec) {
  return spec.shape === "rect" ? 6 : 2;
}

/** 2D point (x east, y north) on the boundary offset by `d` metres, at parameter angle `deg` */
export function boundaryPoint(spec: VenueSpec, n: number, d: number, deg: number): [number, number] {
  const t = rad(deg);
  const c = Math.cos(t);
  const s = Math.sin(t);
  const e = 2 / n;
  return [(spec.field.a + d) * Math.sign(c) * Math.abs(c) ** e, (spec.field.b + d) * Math.sign(s) * Math.abs(s) ** e];
}

/** 2D (x, north) to 3D (x, up, z) — three.js uses -z as "north" when viewed from above */
export const to3 = (p: [number, number], y: number): Vec3 => [p[0], y, -p[1]];

interface RowSample {
  length: number;
  at(len: number): { x: number; y: number; tx: number; ty: number; deg: number };
}

/** Polyline approximation of one row from `from` to `to` degrees at offset `d` */
function sampleRow(spec: VenueSpec, n: number, from: number, to: number, d: number): RowSample {
  const span = to - from;
  const count = Math.max(16, Math.ceil(span * 1.5));
  const xs = new Float64Array(count + 1);
  const ys = new Float64Array(count + 1);
  const cum = new Float64Array(count + 1);
  for (let i = 0; i <= count; i++) {
    const [x, y] = boundaryPoint(spec, n, d, from + (span * i) / count);
    xs[i] = x;
    ys[i] = y;
    if (i > 0) cum[i] = cum[i - 1] + Math.hypot(x - xs[i - 1], y - ys[i - 1]);
  }
  const length = cum[count];
  return {
    length,
    at(len: number) {
      const L = Math.min(Math.max(len, 0), length);
      let lo = 0;
      let hi = count;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (cum[mid] <= L) lo = mid;
        else hi = mid;
      }
      const seg = cum[hi] - cum[lo] || 1;
      const k = (L - cum[lo]) / seg;
      const tx = (xs[hi] - xs[lo]) / seg;
      const ty = (ys[hi] - ys[lo]) / seg;
      return {
        x: xs[lo] + (xs[hi] - xs[lo]) * k,
        y: ys[lo] + (ys[hi] - ys[lo]) * k,
        tx,
        ty,
        deg: from + (span * (lo + k)) / count,
      };
    },
  };
}

function unwrapStand(s: StandSpec, allLevels: number[]): StandGeom {
  let to = s.to;
  while (to <= s.from) to += 360;
  return { id: s.id, name: s.name, from: s.from, to, levels: s.levels ?? allLevels };
}

export function blockLabel(i: number) {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O, like most venues
  return i < letters.length ? letters[i] : letters[Math.floor(i / letters.length) - 1] + letters[i % letters.length];
}

function tierProfile(index: number) {
  // Upper tiers are steeper, as in real bowls
  return { depth: ROW_DEPTH, rise: 0.42 + index * 0.1 };
}

function blockSeats(rowLength: number, fracStart: number, fracEnd: number) {
  const usable = (fracEnd - fracStart) * rowLength - AISLE_WIDTH;
  return Math.max(0, Math.floor(usable / SEAT_WIDTH));
}

// ── Layout generation ──────────────────────────────────────────────────────

const cache = new Map<string, Layout>();

export function generateLayout(spec: VenueSpec): Layout {
  const key = `${spec.id}:${spec.capacity}:${spec.stands.length}:${spec.tiers.length}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const n = exponentFor(spec);
  const tierSpecs: TierSpec[] = [...spec.tiers].sort((x, y) => x.level - y.level);
  const allLevels = tierSpecs.map((t) => t.level);
  const stands = spec.stands.map((s) => unwrapStand(s, allLevels));
  const totalShare = tierSpecs.reduce((sum, t) => sum + t.share, 0) || 1;

  // 1) Calibrate rows per tier against capacity
  const tiers: TierGeom[] = [];
  const blocksPerStandTier = new Map<string, number>();
  let start = FRONT_GAP;
  let base = 1;
  tierSpecs.forEach((t, i) => {
    const { depth, rise } = tierProfile(i);
    const inTier = stands.filter((s) => s.levels.includes(t.level));
    const target = (spec.capacity * t.share) / totalShare;
    const maxRows = t.maxRows ?? 60;
    // Rows are counted first with a provisional block split, then blocks are
    // sized from the tier's middle row so back rows do not get too long
    const countRows = (blocksFor: (s: StandGeom) => number) => {
      let rows = 0;
      let seats = 0;
      while (seats < target && rows < maxRows) {
        const d = start + rows * depth;
        for (const s of inTier) {
          const k = blocksFor(s);
          const len = sampleRow(spec, n, s.from, s.to, d).length;
          for (let b = 0; b < k; b++) seats += blockSeats(len, b / k, (b + 1) / k);
        }
        rows++;
      }
      return Math.max(rows, 1);
    };
    const blocksAt = (s: StandGeom, d: number) => Math.max(1, Math.round(sampleRow(spec, n, s.from, s.to, d).length / BLOCK_TARGET_LENGTH));
    const provisional = countRows((s) => blocksAt(s, start));
    for (const s of inTier) {
      blocksPerStandTier.set(`${s.id}|${t.level}`, blocksAt(s, start + (provisional / 2) * depth));
    }
    const rows = countRows((s) => blocksPerStandTier.get(`${s.id}|${t.level}`)!);
    tiers.push({ level: t.level, start, rows, depth, rise, base });
    // The next tier is cantilevered over the back of this one
    start = start + rows * depth * 0.6;
    base = base + rows * rise + 4;
  });

  // 2) Build blocks and seat positions
  const blocks: BlockGeom[] = [];
  let total = 0;
  for (const s of stands) {
    for (const t of tiers) {
      if (!s.levels.includes(t.level)) continue;
      const k = blocksPerStandTier.get(`${s.id}|${t.level}`)!;
      const front = sampleRow(spec, n, s.from, s.to, t.start);
      for (let b = 0; b < k; b++) {
        const fracStart = b / k;
        const fracEnd = (b + 1) / k;
        const rows: number[] = [];
        const rowStart: number[] = [];
        const first = total;
        for (let r = 0; r < t.rows; r++) {
          const len = sampleRow(spec, n, s.from, s.to, t.start + r * t.depth).length;
          const count = blockSeats(len, fracStart, fracEnd);
          rowStart.push(total);
          rows.push(count);
          total += count;
        }
        blocks.push({
          index: blocks.length,
          stand: s.id,
          level: t.level,
          label: blockLabel(b),
          fracStart,
          fracEnd,
          rows,
          rowStart,
          first,
          seatCount: total - first,
          midDeg: front.at(((fracStart + fracEnd) / 2) * front.length).deg,
          aisleDeg: front.at(fracStart * front.length).deg,
          endAisleDeg: front.at(fracEnd * front.length).deg,
        });
      }
    }
  }

  const positions = new Float32Array(total * 3);
  const yaws = new Float32Array(total);
  const blockOf = new Uint32Array(total);
  const standById = new Map(stands.map((s) => [s.id, s]));
  const tierByLevel = new Map(tiers.map((t) => [t.level, t]));

  for (const block of blocks) {
    const s = standById.get(block.stand)!;
    const t = tierByLevel.get(block.level)!;
    block.rows.forEach((count, r) => {
      const row = sampleRow(spec, n, s.from, s.to, t.start + r * t.depth);
      const offset = seatStartLength(row.length, block, count);
      const y = t.base + r * t.rise;
      for (let i = 0; i < count; i++) {
        const p = row.at(offset + i * SEAT_WIDTH);
        const idx = block.rowStart[r] + i;
        positions[idx * 3] = p.x;
        positions[idx * 3 + 1] = y;
        positions[idx * 3 + 2] = -p.y;
        // Facing inward: left-hand normal of a counter-clockwise row
        yaws[idx] = Math.atan2(-p.ty, -p.tx);
        blockOf[idx] = block.index;
      }
    });
  }

  const lower = tiers[0];
  const concourse = lower.start + lower.rows * lower.depth + 3;
  const outer = Math.max(...tiers.map((t) => t.start + t.rows * t.depth)) + 3;

  const radius = Math.max(spec.field.a, spec.field.b) + outer;
  const top = tiers[tiers.length - 1];
  const height = top.base + top.rows * top.rise;
  const layout: Layout = { spec, n, tiers, stands, blocks, positions, yaws, blockOf, totalSeats: total, concourse, outer, radius, height };
  cache.set(key, layout);
  return layout;
}

/** Arc length along the row where seat 1 of the block sits (seats are centred in the block) */
function seatStartLength(rowLength: number, block: BlockGeom, count: number) {
  const startLen = block.fracStart * rowLength + AISLE_WIDTH / 2;
  const usable = (block.fracEnd - block.fracStart) * rowLength - AISLE_WIDTH;
  return startLen + (usable - count * SEAT_WIDTH) / 2 + SEAT_WIDTH / 2;
}

// ── Lookups ────────────────────────────────────────────────────────────────

export function findBlock(layout: Layout, stand: string, level: number, label: string) {
  return layout.blocks.find((b) => b.stand === stand && b.level === level && b.label === label.toUpperCase()) ?? null;
}

export interface LocatedSeat {
  ref: SeatRef;
  index: number;
  block: BlockGeom;
  position: Vec3;
  yaw: number;
  /** Camera position for "view from seat" */
  eye: Vec3;
}

export function locateSeat(layout: Layout, ref: SeatRef): LocatedSeat | null {
  const block = findBlock(layout, ref.stand, ref.level, ref.block);
  if (!block) return null;
  const count = block.rows[ref.row - 1];
  if (!count || ref.seat < 1 || ref.seat > count) return null;
  const index = block.rowStart[ref.row - 1] + ref.seat - 1;
  return seatAt(layout, index);
}

export function seatAt(layout: Layout, index: number): LocatedSeat {
  const block = layout.blocks[layout.blockOf[index]];
  let r = 0;
  while (r + 1 < block.rowStart.length && block.rowStart[r + 1] <= index) r++;
  const p = layout.positions;
  const position: Vec3 = [p[index * 3], p[index * 3 + 1], p[index * 3 + 2]];
  return {
    ref: { stand: block.stand, level: block.level, block: block.label, row: r + 1, seat: index - block.rowStart[r] + 1 },
    index,
    block,
    position,
    yaw: layout.yaws[index],
    eye: [position[0], position[1] + EYE_HEIGHT, position[2]],
  };
}

/** Smallest absolute difference between two angles, in degrees */
export function angleGap(a: number, b: number) {
  const d = Math.abs((((a - b) % 360) + 540) % 360 - 180);
  return d;
}

export function nearestGate(layout: Layout, deg: number, stepFree = false): GateSpec {
  const pool = stepFree ? layout.spec.gates.filter((g) => g.accessible) : layout.spec.gates;
  const gates = pool.length ? pool : layout.spec.gates;
  return gates.reduce((best, g) => (angleGap(g.angle, deg) < angleGap(best.angle, deg) ? g : best));
}

export function gatePosition(layout: Layout, gate: GateSpec): Vec3 {
  return to3(boundaryPoint(layout.spec, layout.n, layout.outer + 10, gate.angle), 0);
}

export function standLabelPosition(layout: Layout, stand: StandGeom): Vec3 {
  const levels = layout.tiers.filter((t) => stand.levels.includes(t.level));
  const top = levels[levels.length - 1];
  const d = top.start + top.rows * top.depth + 2;
  const mid = (stand.from + stand.to) / 2;
  return to3(boundaryPoint(layout.spec, layout.n, d, mid), top.base + top.rows * top.rise + 6);
}

// ── Routing ────────────────────────────────────────────────────────────────

export interface RouteResult {
  gate: GateSpec;
  points: Vec3[];
  distance: number;
  walkMinutes: number;
  steps: string[];
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function pathLength(points: Vec3[]) {
  let sum = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    sum += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  return sum;
}

/** Path between the concourse and a seat, shared by gate and facility routes */
interface SeatAccess {
  stand: StandGeom;
  tier: TierGeom;
  block: BlockGeom;
  aisleDeg: number;
  fromEnd: boolean;
  seatsInRow: number;
  isLower: boolean;
  entryRow: number;
  /** From the concourse (at the aisle) to the seat */
  points: Vec3[];
}

function seatAccess(layout: Layout, ref: SeatRef): SeatAccess | null {
  const seat = locateSeat(layout, ref);
  if (!seat) return null;
  const { spec, n } = layout;
  const stand = layout.stands.find((s) => s.id === ref.stand)!;
  const tier = layout.tiers.find((t) => t.level === ref.level)!;
  const block = seat.block;
  const seatsInRow = block.rows[ref.row - 1];
  // Use whichever aisle is nearer the seat
  const fromEnd = ref.seat > seatsInRow / 2;
  const aisleDeg = fromEnd ? block.endAisleDeg : block.aisleDeg;
  const at = (d: number, deg: number, y: number) => to3(boundaryPoint(spec, n, d, deg), y);
  const rowY = (r: number) => tier.base + (r - 1) * tier.rise + 0.3;
  const rowD = (r: number) => tier.start + (r - 1) * tier.depth;
  const isLower = tier.level === layout.tiers[0].level;

  const points: Vec3[] = [at(layout.concourse, aisleDeg, 0)];
  let entryRow: number;
  if (isLower) {
    entryRow = Math.max(1, Math.ceil(tier.rows / 2));
    const back = tier.start + tier.rows * tier.depth;
    points.push(at(back - 1, aisleDeg, 0));
    points.push(at(rowD(entryRow), aisleDeg, rowY(entryRow)));
  } else {
    entryRow = tier.rows;
    const back = tier.start + tier.rows * tier.depth + 2;
    points.push(at(back, aisleDeg - 2, 0));
    points.push(at(back, aisleDeg, rowY(entryRow)));
    points.push(at(rowD(entryRow), aisleDeg, rowY(entryRow)));
  }
  points.push(at(rowD(ref.row), aisleDeg, rowY(ref.row)));

  // Along the row from the aisle to the seat
  const row = sampleRow(spec, n, stand.from, stand.to, rowD(ref.row));
  const aisleLen = (fromEnd ? block.fracEnd : block.fracStart) * row.length;
  const seatLen = seatStartLength(row.length, block, seatsInRow) + (ref.seat - 1) * SEAT_WIDTH;
  const rowSteps = Math.max(2, Math.ceil(Math.abs(seatLen - aisleLen) / 4));
  for (let i = 1; i <= rowSteps; i++) {
    const p = row.at(aisleLen + ((seatLen - aisleLen) * i) / rowSteps);
    points.push([p.x, rowY(ref.row), -p.y]);
  }
  return { stand, tier, block, aisleDeg, fromEnd, seatsInRow, isLower, entryRow, points };
}

/** Points around the concourse ring from one angle to another, the short way */
function concourseArc(layout: Layout, d: number, fromDeg: number, toDeg: number) {
  const delta = ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
  const steps = Math.max(1, Math.ceil(Math.abs(delta) / 3));
  const points: Vec3[] = [];
  for (let i = 1; i <= steps; i++) points.push(to3(boundaryPoint(layout.spec, layout.n, d, fromDeg + (delta * i) / steps), 0));
  return { points, delta };
}

/**
 * Walking route from a gate to a seat: outside the gate → concourse → around
 * the concourse to the block's aisle → tunnel (lower tier) or stairs/lift
 * (upper tiers) → along the aisle to the row → along the row to the seat.
 */
export function computeRoute(
  layout: Layout,
  ref: SeatRef,
  options: { stepFree?: boolean; gateId?: string } = {}
): RouteResult | null {
  const access = seatAccess(layout, ref);
  if (!access) return null;
  const { spec, n } = layout;
  const { stand, tier, block, aisleDeg, fromEnd, seatsInRow, isLower, entryRow } = access;
  const gate =
    (options.gateId && spec.gates.find((g) => g.id === options.gateId)) ||
    nearestGate(layout, aisleDeg, options.stepFree);

  const at = (d: number, deg: number, y: number) => to3(boundaryPoint(spec, n, d, deg), y);
  const arc = concourseArc(layout, layout.concourse, gate.angle, aisleDeg);
  const points: Vec3[] = [at(layout.outer + 14, gate.angle, 0), at(layout.concourse, gate.angle, 0), ...arc.points, ...access.points.slice(1)];
  const concourseLength = pathLength([at(layout.concourse, gate.angle, 0), ...arc.points]);
  // Facing the field from outside, counter-clockwise is to the right
  const turn = arc.delta > 0 ? "right" : "left";

  const distance = pathLength(points);
  const text: string[] = [`Enter through ${gate.name}${gate.accessible ? " (step-free entry)" : ""}.`];
  if (concourseLength < 20) text.push(`The entrance to ${stand.name} is right beside the gate.`);
  else text.push(`Turn ${turn} along the concourse and walk about ${Math.round(concourseLength / 10) * 10} m to ${stand.name}.`);
  if (isLower) text.push(`Take the tunnel marked Block ${block.label} into the lower tier.`);
  else if (options.stepFree) text.push(`Take the lift to Level ${tier.level}, then follow signs for Block ${block.label}.`);
  else text.push(`Climb the stairway to Level ${tier.level} and enter Block ${block.label} from the top.`);
  if (ref.row !== entryRow) text.push(`Go ${ref.row > entryRow ? "up" : "down"} the aisle to Row ${ref.row}.`);
  else text.push(`You come out at Row ${ref.row}.`);
  const fromAisle = fromEnd ? seatsInRow - ref.seat + 1 : ref.seat;
  text.push(
    fromAisle === 1
      ? `Seat ${ref.seat} is right on the aisle.`
      : `Seat ${ref.seat} is the ${ordinal(fromAisle)} seat in from the aisle.`
  );

  return { gate, points, distance, walkMinutes: distance / WALK_SPEED / 60, steps: text };
}

export interface FacilityRoute {
  facility: FacilitySpec;
  points: Vec3[];
  distance: number;
  walkMinutes: number;
  steps: string[];
}

/** Where a facility sits: on the concourse ring, or outside the gates (parking) */
export function facilityPosition(layout: Layout, f: FacilitySpec): Vec3 {
  const d = f.zone === "outside" ? layout.outer + 28 : layout.concourse;
  return to3(boundaryPoint(layout.spec, layout.n, d, f.angle), 0);
}

/**
 * Walking route from a seat to a facility: along the row to the nearer aisle
 * → tunnel or stairs down to the concourse → around the concourse → facility
 * (parking continues out through the nearest gate).
 */
export function computeFacilityRoute(layout: Layout, ref: SeatRef, facility: FacilitySpec, options: { stepFree?: boolean } = {}): FacilityRoute | null {
  const access = seatAccess(layout, ref);
  if (!access) return null;
  const { tier, isLower, entryRow, aisleDeg } = access;
  const points: Vec3[] = [...access.points].reverse();

  let targetDeg = facility.angle;
  let gateName: string | null = null;
  if (facility.zone === "outside") {
    const gate = nearestGate(layout, facility.angle, options.stepFree);
    targetDeg = gate.angle;
    gateName = gate.name;
  }
  const arc = concourseArc(layout, layout.concourse, aisleDeg, targetDeg);
  points.push(...arc.points);
  const arcLength = pathLength([access.points[0], ...arc.points]);
  if (facility.zone === "outside") {
    points.push(to3(boundaryPoint(layout.spec, layout.n, layout.outer + 14, targetDeg), 0));
    points.push(facilityPosition(layout, facility));
  }

  const distance = pathLength(points);
  const text: string[] = [];
  if (ref.row !== entryRow) text.push(`Walk to the end of Row ${ref.row} and go ${ref.row > entryRow ? "down" : "up"} the aisle.`);
  else text.push(`Walk to the end of Row ${ref.row}, to the aisle.`);
  if (isLower) text.push(`Take the tunnel out to the concourse.`);
  else if (options.stepFree) text.push(`Take the lift from Level ${tier.level} down to the concourse.`);
  else text.push(`Take the stairs from Level ${tier.level} down to the concourse.`);
  // Facing away from the field on the concourse, counter-clockwise is to the left
  const turn = arc.delta > 0 ? "left" : "right";
  if (facility.zone === "outside") {
    text.push(`Turn ${turn} and walk about ${Math.round(arcLength / 10) * 10} m to ${gateName}.`);
    text.push(`Go out through ${gateName}; ${facility.label} is just outside.`);
  } else if (arcLength < 15) {
    text.push(`${facility.label} is right there on the concourse.`);
  } else {
    text.push(`Turn ${turn} and walk about ${Math.round(arcLength / 10) * 10} m along the concourse to ${facility.label}.`);
  }
  return { facility, points, distance, walkMinutes: distance / WALK_SPEED / 60, steps: text };
}

/** The closest facility of each type to a seat, by walking distance */
export function nearestFacilities(layout: Layout, ref: SeatRef, facilities: FacilitySpec[], options: { stepFree?: boolean } = {}) {
  const best = new Map<string, FacilityRoute>();
  for (const f of facilities) {
    const route = computeFacilityRoute(layout, ref, f, options);
    if (!route) return [];
    const current = best.get(f.type);
    if (!current || route.distance < current.distance) best.set(f.type, route);
  }
  return [...best.values()];
}
