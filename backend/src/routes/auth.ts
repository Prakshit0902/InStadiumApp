import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { createToken, getAuth, hashPassword, requireAuth, verifyPassword } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';

/**
 * Account routes (email + password, stored in the User table):
 *   POST  /api/auth/register  { name, email, password }    → { token, user }
 *   POST  /api/auth/login     { email, password }          → { token, user }
 *   GET   /api/auth/me                                     → { user }
 *   PATCH /api/auth/me        { name?, email?, imageUrl? } → { user }
 */
const router = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

type UserRow = { id: string; email: string | null; name: string | null; imageUrl: string | null; createdAt: Date };

async function publicUser(user: UserRow) {
  const visitCount = await prisma.visit.count({ where: { userId: user.id } });
  return { id: user.id, sub: user.id, email: user.email, name: user.name, imageUrl: user.imageUrl, visitCount, createdAt: user.createdAt };
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Case-insensitive lookup; prefers an account that already has a password */
function findByEmail(email: string) {
  return prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    orderBy: [{ passwordHash: { sort: 'desc', nulls: 'last' } }, { createdAt: 'asc' }],
  });
}

router.post('/register', async (req, res) => {
  const name = str(req.body?.name).slice(0, 80);
  const email = str(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!name || !email || !password) return res.status(400).json({ error: 'Name, email and password are required.' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (password.length < MIN_PASSWORD) return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD} characters.` });

  try {
    const existing = await findByEmail(email);
    if (existing?.passwordHash) return res.status(409).json({ error: 'An account with this email already exists. Sign in instead.' });

    const passwordHash = await hashPassword(password);
    // A user row may already exist from the old sign-in system: give it a password so
    // its visits and tickets are kept. Otherwise create a new account.
    const user = existing
      ? await prisma.user.update({ where: { id: existing.id }, data: { passwordHash, name: existing.name || name, email } })
      : await prisma.user.create({ data: { authKey: `app_${randomUUID()}`, email, name, passwordHash } });

    return res.status(201).json({ token: await createToken(user), user: await publicUser(user) });
  } catch (error) {
    console.error('POST /api/auth/register failed:', error);
    return res.status(500).json({ error: 'Could not create the account. Please try again.' });
  }
});

router.post('/login', async (req, res) => {
  const email = str(req.body?.email).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });

  try {
    const user = await findByEmail(email);
    if (!user?.passwordHash) {
      return res.status(401).json({
        error: user ? 'This account has no password yet. Use Sign Up with the same email to set one.' : 'Incorrect email or password.',
      });
    }
    if (!(await verifyPassword(password, user.passwordHash))) return res.status(401).json({ error: 'Incorrect email or password.' });
    return res.json({ token: await createToken(user), user: await publicUser(user) });
  } catch (error) {
    console.error('POST /api/auth/login failed:', error);
    return res.status(500).json({ error: 'Sign in failed. Please try again.' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: getAuth(req)!.userId } });
    if (!user) return res.status(401).json({ error: 'Account not found. Please sign in again.' });
    return res.json({ user: await publicUser(user) });
  } catch (error) {
    console.error('GET /api/auth/me failed:', error);
    return res.status(500).json({ error: 'Failed to load profile.' });
  }
});

router.patch('/me', requireAuth, async (req, res) => {
  const userId = getAuth(req)!.userId;
  const data: { name?: string; email?: string; imageUrl?: string | null } = {};
  if (req.body?.name !== undefined) data.name = str(req.body.name).slice(0, 80);
  if (req.body?.imageUrl !== undefined) data.imageUrl = str(req.body.imageUrl) || null;

  try {
    if (req.body?.email !== undefined) {
      const email = str(req.body.email).toLowerCase();
      if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
      const taken = await findByEmail(email);
      if (taken && taken.id !== userId) return res.status(409).json({ error: 'That email is already used by another account.' });
      data.email = email;
    }
    const user = await prisma.user.update({ where: { id: userId }, data });
    return res.json({ user: await publicUser(user) });
  } catch (error) {
    console.error('PATCH /api/auth/me failed:', error);
    return res.status(500).json({ error: 'Failed to update profile.' });
  }
});

export default router;
