/**
 * Types for the parametric 3D venue model.
 *
 * A venue is described by a small, hand-written spec (shape, stands, tiers,
 * gates, capacity). Everything else — every seat, block, walking route and the
 * gate-crowd simulation — is generated from that spec by ./geometry.ts, so the
 * same code runs in the browser (3D viewer) and on the server (API for the app).
 *
 * Angles are in degrees, counter-clockwise, 0 = east, 90 = north.
 * Distances are in metres.
 */

export type VenueSport = "cricket" | "football" | "hockey" | "kabaddi" | "badminton" | "tennis";

/** round/oval = curved bowl, rect = four straight-ish stands with rounded corners */
export type BowlShape = "round" | "oval" | "rect";

export interface TierSpec {
  level: number;
  /** Relative share of the venue's capacity held by this tier */
  share: number;
  /** Hard limit on rows in this tier */
  maxRows?: number;
}

export interface StandSpec {
  id: string;
  name: string;
  /** Start and end angle of the stand (end may be smaller than start to wrap past 0°) */
  from: number;
  to: number;
  /** Tier levels present in this stand (defaults to every venue tier) */
  levels?: number[];
}

export interface GateSpec {
  id: string;
  name: string;
  angle: number;
  /** Step-free access with ramps / lifts */
  accessible?: boolean;
  /** Turnstile lanes; drives throughput in the crowd simulation (default 8) */
  lanes?: number;
}

export type FacilityType = "food" | "restroom" | "firstaid" | "water" | "merch" | "parking" | "atm";

export interface FacilitySpec {
  id: string;
  type: FacilityType;
  label: string;
  angle: number;
  /** "concourse" = inside, under the stands; "outside" = beyond the gates */
  zone: "concourse" | "outside";
}

export interface VenueSpec {
  id: string;
  /** Other stadium ids that should use this spec (seed files used different ids) */
  aliases?: string[];
  name: string;
  city: string;
  sport: VenueSport;
  indoor: boolean;
  shape: BowlShape;
  /** Seating capacity the generator calibrates rows against */
  capacity: number;
  /** Half-extents of the inner seating boundary (field + surrounds), metres */
  field: { a: number; b: number };
  tiers: TierSpec[];
  stands: StandSpec[];
  gates: GateSpec[];
  facilities?: FacilitySpec[];
  /** curated = stand names/gates written by hand; generated = built from sport + capacity */
  source: "curated" | "generated";
}

/** Identifies one seat. `level` is the tier, `block` a letter within the stand's tier. */
export interface SeatRef {
  stand: string;
  level: number;
  block: string;
  row: number;
  seat: number;
}

export type Vec3 = [number, number, number];
