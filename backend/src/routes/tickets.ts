import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { getClerkAuthContext, requireClerkAuth } from '../lib/clerk-auth.js';
import { generateLayout, locateSeat } from '../lib/venue3d/geometry.js';
import { resolveVenueSpec } from '../lib/venue3d/resolve.js';

/** Ticket wallet (same contract as the website's /api/tickets) */
const router = Router();
const stadiumSelect = { select: { id: true, name: true, city: true } } as const;

async function currentUserId(clerkId: string) {
  const user = await prisma.user.findUnique({ where: { clerkId }, select: { id: true } });
  return user?.id ?? null;
}

/** Adds the stand's display name from the venue model to each ticket */
async function withStandNames<T extends { stadiumId: string; stand: string }>(tickets: T[]) {
  const names = new Map<string, Map<string, string>>();
  for (const id of new Set(tickets.map((t) => t.stadiumId))) {
    const spec = await resolveVenueSpec(id).catch(() => null);
    names.set(id, new Map((spec?.stands ?? []).map((s) => [s.id, s.name])));
  }
  return tickets.map((t) => ({ ...t, standName: names.get(t.stadiumId)?.get(t.stand) ?? t.stand }));
}

function clerkIdOf(req: Parameters<typeof getClerkAuthContext>[0]) {
  const auth = getClerkAuthContext(req);
  return auth && typeof auth.payload.sub === 'string' ? auth.payload.sub : '';
}

router.get('/', requireClerkAuth, async (req, res) => {
  try {
    const userId = await currentUserId(clerkIdOf(req));
    if (!userId) return res.status(404).json({ error: 'User record not found. Try logging in again.' });
    const tickets = await prisma.ticket.findMany({
      where: { userId },
      include: { stadium: stadiumSelect },
      orderBy: [{ matchDate: 'asc' }, { createdAt: 'desc' }],
    });
    return res.json(await withStandNames(tickets));
  } catch (error) {
    console.error('GET /api/tickets failed:', error);
    return res.status(500).json({ error: 'Failed to fetch tickets' });
  }
});

/** Body: { stadiumId, matchTitle, matchDate?, stand, level, block, row, seat, source? } */
router.post('/', requireClerkAuth, async (req, res) => {
  const body = req.body ?? {};
  const stadiumId = typeof body.stadiumId === 'string' ? body.stadiumId : '';
  const matchTitle = typeof body.matchTitle === 'string' && body.matchTitle.trim() ? body.matchTitle.trim().slice(0, 120) : '';
  const stand = typeof body.stand === 'string' ? body.stand : '';
  const block = typeof body.block === 'string' ? body.block.toUpperCase() : '';
  const level = Number(body.level);
  const row = Number(body.row);
  const seat = Number(body.seat);
  const matchDate = typeof body.matchDate === 'string' && body.matchDate ? new Date(body.matchDate) : null;
  const source = body.source === 'qr' ? 'qr' : 'manual';

  if (!stadiumId || !matchTitle || !stand || !block || ![level, row, seat].every(Number.isInteger)) {
    return res.status(400).json({ error: 'stadiumId, matchTitle, stand, level, block, row and seat are required' });
  }
  if (matchDate && Number.isNaN(matchDate.getTime())) {
    return res.status(400).json({ error: 'matchDate is not a valid date' });
  }

  try {
    const userId = await currentUserId(clerkIdOf(req));
    if (!userId) return res.status(404).json({ error: 'User record not found. Try logging in again.' });

    const exists = await prisma.stadium.findUnique({ where: { id: stadiumId }, select: { id: true } });
    const spec = exists ? await resolveVenueSpec(stadiumId) : null;
    if (!spec) return res.status(404).json({ error: 'Stadium not found' });
    if (!locateSeat(generateLayout(spec), { stand, level, block, row, seat })) {
      return res.status(422).json({ error: 'That seat does not exist in this stadium' });
    }

    const ticket = await prisma.ticket.create({
      data: { userId, stadiumId, matchTitle, matchDate, stand, level, block, row, seat, source },
      include: { stadium: stadiumSelect },
    });
    const [named] = await withStandNames([ticket]);
    return res.status(201).json(named);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return res.status(409).json({ error: 'This ticket is already in your wallet' });
    }
    console.error('POST /api/tickets failed:', error);
    return res.status(500).json({ error: 'Failed to save ticket' });
  }
});

router.get('/:id', requireClerkAuth, async (req, res) => {
  try {
    const userId = await currentUserId(clerkIdOf(req));
    const ticket = userId
      ? await prisma.ticket.findFirst({ where: { id: req.params.id, userId }, include: { stadium: stadiumSelect } })
      : null;
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
    const [named] = await withStandNames([ticket]);
    return res.json(named);
  } catch (error) {
    console.error('GET /api/tickets/:id failed:', error);
    return res.status(500).json({ error: 'Failed to fetch ticket' });
  }
});

router.delete('/:id', requireClerkAuth, async (req, res) => {
  try {
    const userId = await currentUserId(clerkIdOf(req));
    const { count } = userId ? await prisma.ticket.deleteMany({ where: { id: req.params.id, userId } }) : { count: 0 };
    if (count === 0) return res.status(404).json({ error: 'Ticket not found' });
    return res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/tickets/:id failed:', error);
    return res.status(500).json({ error: 'Failed to delete ticket' });
  }
});

export default router;
