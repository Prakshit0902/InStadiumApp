import { simulateGates, type GateCrowd } from "./crowd.js";
import { computeRoute, type Layout, type RouteResult } from "./geometry.js";
import type { SeatRef } from "./types.js";

export interface RoutePlan {
  route: RouteResult;
  /** Simulated queue at the chosen gate */
  gateWait: number;
  /** Walk + queue, minutes */
  totalMinutes: number;
  /** The nearest gate, when a quieter one was chosen instead */
  nearestGate?: { name: string; wait: number; totalMinutes: number };
  crowd: GateCrowd[];
}

/**
 * Picks the gate with the lowest walking + queueing time for a seat. Shared by
 * the web viewer and the /directions API so both give the same answer.
 */
export function planRoute(
  layout: Layout,
  ref: SeatRef,
  options: { stepFree?: boolean; minutesToStart?: number; gateId?: string } = {}
): RoutePlan | null {
  const nearest = computeRoute(layout, ref, { stepFree: options.stepFree, gateId: options.gateId });
  if (!nearest) return null;

  const crowd = simulateGates(layout, options.minutesToStart ?? 45);
  const wait = new Map(crowd.map((c) => [c.gateId, c.waitMinutes]));
  const cost = (r: RouteResult) => r.walkMinutes + (wait.get(r.gate.id) ?? 0);

  let best = nearest;
  if (!options.gateId) {
    for (const gate of layout.spec.gates) {
      if (options.stepFree && !gate.accessible) continue;
      const option = computeRoute(layout, ref, { stepFree: options.stepFree, gateId: gate.id })!;
      // Only switch gates for a meaningful saving
      if (cost(option) < cost(best) - 1) best = option;
    }
  }

  return {
    route: best,
    gateWait: wait.get(best.gate.id) ?? 0,
    totalMinutes: cost(best),
    nearestGate:
      best.gate.id !== nearest.gate.id
        ? { name: nearest.gate.name, wait: wait.get(nearest.gate.id) ?? 0, totalMinutes: cost(nearest) }
        : undefined,
    crowd,
  };
}
