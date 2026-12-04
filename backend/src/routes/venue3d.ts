import { Router } from 'express';
import { simulateGates } from '../lib/venue3d/crowd.js';
import { computeFacilityRoute, generateLayout, locateSeat, nearestFacilities } from '../lib/venue3d/geometry.js';
import { planRoute } from '../lib/venue3d/plan.js';
import { resolveVenueSpec, seatRefFrom } from '../lib/venue3d/resolve.js';
import { facilitiesFor } from '../lib/venue3d/venues.js';

/**
 * 3D venue APIs, mounted at /api/stadiums (same contract as the website):
 *   GET /:id/layout          stands → levels → blocks → seats per row, gates, facilities
 *   GET /:id/directions      best gate (walk + simulated queue) and steps to a seat
 *   GET /:id/crowd           simulated queue at every gate
 *   GET /:id/facility-route  seat → nearest facility of a type (or every type)
 */
const router = Router();

router.get('/:id/layout', async (req, res) => {
  try {
    const spec = await resolveVenueSpec(req.params.id);
    if (!spec) return res.status(404).json({ error: 'Stadium not found' });

    const layout = generateLayout(spec);
    const stands = layout.stands.map((stand) => ({
      id: stand.id,
      name: stand.name,
      levels: layout.tiers
        .filter((t) => stand.levels.includes(t.level))
        .map((t) => ({
          level: t.level,
          blocks: layout.blocks
            .filter((b) => b.stand === stand.id && b.level === t.level)
            .map((b) => ({ label: b.label, seatsPerRow: b.rows })),
        })),
    }));

    return res.json({
      stadiumId: spec.id,
      name: spec.name,
      city: spec.city,
      sport: spec.sport,
      indoor: spec.indoor,
      capacity: spec.capacity,
      modelSeats: layout.totalSeats,
      estimated: true,
      source: spec.source,
      stands,
      gates: spec.gates,
      facilities: facilitiesFor(spec),
    });
  } catch (error) {
    console.error('GET /api/stadiums/:id/layout failed:', error);
    return res.status(500).json({ error: 'Failed to build layout' });
  }
});

router.get('/:id/directions', async (req, res) => {
  const ref = seatRefFrom(req.query);
  if (!ref) return res.status(400).json({ error: 'stand, level, block, row and seat are required' });

  try {
    const spec = await resolveVenueSpec(req.params.id);
    if (!spec) return res.status(404).json({ error: 'Stadium not found' });
    const layout = generateLayout(spec);
    if (!locateSeat(layout, ref)) return res.status(404).json({ error: 'Seat not found in this stadium' });

    const minutes = Number(req.query.minutesToStart ?? 45);
    const plan = planRoute(layout, ref, {
      stepFree: req.query.stepFree === '1',
      minutesToStart: Number.isFinite(minutes) ? minutes : 45,
      gateId: typeof req.query.gate === 'string' ? req.query.gate : undefined,
    })!;

    return res.json({
      seat: ref,
      gate: plan.route.gate,
      gateWaitMinutes: plan.gateWait,
      distanceMeters: Math.round(plan.route.distance),
      walkMinutes: Math.round(plan.route.walkMinutes * 10) / 10,
      totalMinutes: Math.round(plan.totalMinutes * 10) / 10,
      nearestGate: plan.nearestGate
        ? { ...plan.nearestGate, totalMinutes: Math.round(plan.nearestGate.totalMinutes * 10) / 10 }
        : null,
      steps: plan.route.steps,
      estimated: true,
    });
  } catch (error) {
    console.error('GET /api/stadiums/:id/directions failed:', error);
    return res.status(500).json({ error: 'Failed to compute directions' });
  }
});

router.get('/:id/crowd', async (req, res) => {
  const raw = Number(req.query.minutesToStart ?? 45);
  const minutesToStart = Number.isFinite(raw) ? Math.min(180, Math.max(0, raw)) : 45;
  try {
    const spec = await resolveVenueSpec(req.params.id);
    if (!spec) return res.status(404).json({ error: 'Stadium not found' });
    const gates = simulateGates(generateLayout(spec), minutesToStart);
    const best = gates.reduce((a, b) => (b.waitMinutes < a.waitMinutes ? b : a));
    return res.json({ minutesToStart, simulated: true, recommendedGateId: best.gateId, gates });
  } catch (error) {
    console.error('GET /api/stadiums/:id/crowd failed:', error);
    return res.status(500).json({ error: 'Failed to simulate crowd' });
  }
});

router.get('/:id/facility-route', async (req, res) => {
  const ref = seatRefFrom(req.query);
  if (!ref) return res.status(400).json({ error: 'stand, level, block, row and seat are required' });

  try {
    const spec = await resolveVenueSpec(req.params.id);
    if (!spec) return res.status(404).json({ error: 'Stadium not found' });
    const layout = generateLayout(spec);
    if (!locateSeat(layout, ref)) return res.status(404).json({ error: 'Seat not found in this stadium' });

    const stepFree = req.query.stepFree === '1';
    const facilities = facilitiesFor(spec);
    const facilityId = typeof req.query.facility === 'string' ? req.query.facility : null;
    const type = typeof req.query.type === 'string' ? req.query.type : null;
    const shape = (r: NonNullable<ReturnType<typeof computeFacilityRoute>>) => ({
      facility: r.facility,
      distanceMeters: Math.round(r.distance),
      walkMinutes: Math.round(r.walkMinutes * 10) / 10,
      steps: r.steps,
    });

    if (facilityId) {
      const facility = facilities.find((f) => f.id === facilityId);
      if (!facility) return res.status(404).json({ error: 'Facility not found' });
      return res.json({ ...shape(computeFacilityRoute(layout, ref, facility, { stepFree })!), estimated: true });
    }

    const nearest = nearestFacilities(layout, ref, type ? facilities.filter((f) => f.type === type) : facilities, { stepFree }).sort(
      (a, b) => a.distance - b.distance
    );
    if (type) {
      if (!nearest.length) return res.status(404).json({ error: `No ${type} facility in this stadium` });
      return res.json({ ...shape(nearest[0]), estimated: true });
    }
    return res.json({ facilities: nearest.map(shape), estimated: true });
  } catch (error) {
    console.error('GET /api/stadiums/:id/facility-route failed:', error);
    return res.status(500).json({ error: 'Failed to compute facility route' });
  }
});

export default router;
