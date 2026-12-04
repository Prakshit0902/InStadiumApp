/**
 * Gate queue simulation (a model, not live data).
 *
 * Fans are assigned to the gate nearest their block. Arrivals follow a
 * logistic curve that peaks ~35 minutes before the start; each gate serves
 * ~12 people per lane per minute (ticket scan + security check). A minute-by-minute queue model then gives
 * the expected wait at every gate for a chosen time before the match.
 */
import { angleGap, type Layout } from "./geometry.js";
import type { GateSpec } from "./types.js";

export type CrowdLevel = "low" | "moderate" | "busy" | "packed";

export interface GateCrowd {
  gateId: string;
  name: string;
  accessible: boolean;
  /** Fans expected to use this gate in total */
  assigned: number;
  /** People in the queue at the chosen time */
  queue: number;
  waitMinutes: number;
  level: CrowdLevel;
}

const ATTENDANCE = 0.92;
const PER_LANE_PER_MIN = 12; // ~5 s per person including the security check
const ARRIVAL_PEAK = 35; // minutes before the start
const ARRIVAL_SPREAD = 14;
const SIM_START = 180; // minutes before the start

/** Share of all fans who have arrived by `m` minutes before the start */
function arrivedBy(m: number) {
  const cdf = (x: number) => 1 / (1 + Math.exp((x - ARRIVAL_PEAK) / ARRIVAL_SPREAD));
  return (cdf(m) - cdf(SIM_START)) / (1 - cdf(SIM_START));
}

function levelFor(wait: number): CrowdLevel {
  if (wait < 4) return "low";
  if (wait < 10) return "moderate";
  if (wait < 20) return "busy";
  return "packed";
}

/** Seats per gate, assigning each block to its nearest gate */
export function gateDemand(layout: Layout): Map<string, number> {
  const demand = new Map<string, number>(layout.spec.gates.map((g) => [g.id, 0]));
  for (const block of layout.blocks) {
    const gate = layout.spec.gates.reduce((best, g) =>
      angleGap(g.angle, block.midDeg) < angleGap(best.angle, block.midDeg) ? g : best
    );
    demand.set(gate.id, (demand.get(gate.id) ?? 0) + block.seatCount);
  }
  return demand;
}

function lanesOf(gate: GateSpec, layout: Layout) {
  if (gate.lanes) return gate.lanes;
  // Scale default lanes with venue size so small arenas are not over-served
  return Math.max(2, Math.round(layout.totalSeats / layout.spec.gates.length / 950));
}

export function simulateGates(layout: Layout, minutesToStart: number): GateCrowd[] {
  const demand = gateDemand(layout);
  const now = Math.max(0, Math.min(SIM_START, minutesToStart));

  return layout.spec.gates.map((gate) => {
    const fans = (demand.get(gate.id) ?? 0) * ATTENDANCE;
    const throughput = lanesOf(gate, layout) * PER_LANE_PER_MIN;
    let queue = 0;
    for (let m = SIM_START; m > now; m--) {
      const arrivals = fans * (arrivedBy(m - 1) - arrivedBy(m));
      queue = Math.max(0, queue + arrivals - throughput);
    }
    const waitMinutes = queue / throughput;
    return {
      gateId: gate.id,
      name: gate.name,
      accessible: !!gate.accessible,
      assigned: Math.round(fans),
      queue: Math.round(queue),
      waitMinutes: Math.round(waitMinutes * 10) / 10,
      level: levelFor(waitMinutes),
    };
  });
}
