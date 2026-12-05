import { Router } from 'express';
import { requireAuth } from '../lib/auth.js';

const router = Router();

router.get('/:clientId', requireAuth, (_req, res) => {
  res.json({ success: true });
});

export default router;
