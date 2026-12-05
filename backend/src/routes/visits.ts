import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { getAuth, requireAuth } from '../lib/auth.js';

const router = Router();

/**
 * GET /api/visits
 * Returns the signed-in user's visit history
 */
router.get('/', requireAuth, async (req, res) => {
  try {
    const visits = await prisma.visit.findMany({
      where: { userId: getAuth(req)!.userId },
      include: { stadium: true },
      orderBy: { createdAt: 'desc' },
    });
    return res.json(visits);
  } catch (error) {
    console.error('GET /api/visits failed:', error);
    return res.status(500).json({ error: 'Failed to fetch visits' });
  }
});

/**
 * POST /api/visits
 * Records a visit to a stadium. Body: { stadiumId: string }
 */
router.post('/', requireAuth, async (req, res) => {
  const { stadiumId } = req.body ?? {};
  if (!stadiumId) return res.status(400).json({ error: 'Stadium ID is required' });

  try {
    const user = await prisma.user.findUnique({ where: { id: getAuth(req)!.userId }, select: { id: true } });
    if (!user) return res.status(404).json({ error: 'User record not found. Try logging in again.' });

    const visit = await prisma.visit.create({
      data: { userId: user.id, stadiumId },
      include: { stadium: true },
    });
    return res.json({ message: 'Visit recorded successfully', visit });
  } catch (error) {
    console.error('POST /api/visits failed:', error);
    return res.status(500).json({ error: 'Failed to record visit' });
  }
});

export default router;
