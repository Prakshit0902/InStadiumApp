import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { NextFunction, Request, Response } from 'express';
import { jwtVerify, SignJWT } from 'jose';

/**
 * Email + password accounts stored in the app's own database (the User table).
 *
 * Passwords are hashed with scrypt (Node's built-in crypto) and sessions are
 * signed JWTs (HS256) sent as "Authorization: Bearer <token>".
 *
 * Env:
 *   AUTH_JWT_SECRET  secret used to sign tokens (recommended). If it is not set,
 *                    a secret is derived from DATABASE_URL so the server still works.
 *   ADMIN_EMAILS     optional comma-separated emails allowed to use admin routes.
 */

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;
const TOKEN_TTL = '30d';
const ISSUER = 'instadium-api';
const AUTH_KEY = '__instadiumAuth' as const;

export type AuthInfo = { userId: string; email: string | null };

let warnedAboutSecret = false;
function getSecret() {
  const explicit = process.env.AUTH_JWT_SECRET?.trim();
  if (explicit) return new TextEncoder().encode(explicit);
  if (!warnedAboutSecret) {
    console.warn('AUTH_JWT_SECRET is not set: deriving the token secret from DATABASE_URL. Set AUTH_JWT_SECRET in production.');
    warnedAboutSecret = true;
  }
  const derived = createHash('sha256').update(`instadium-auth:${process.env.DATABASE_URL ?? ''}`).digest();
  return new Uint8Array(derived);
}

/** Format: scrypt$<salt hex>$<hash hex> */
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined) {
  if (!stored) return false;
  const [scheme, saltHex, hashHex] = stored.split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function createToken(user: { id: string; email: string | null }) {
  return new SignJWT({ email: user.email ?? undefined })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(TOKEN_TTL)
    .sign(getSecret());
}

function bearerToken(req: Request) {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export function getAuth(req: Request): AuthInfo | null {
  return (Reflect.get(req, AUTH_KEY) as AuthInfo | undefined) ?? null;
}

/** Rejects the request with 401 unless it carries a valid token; then getAuth(req) returns the user */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = bearerToken(req);
  if (!token) return res.status(401).json({ error: 'Please sign in first.' });
  try {
    const { payload } = await jwtVerify(token, getSecret(), { issuer: ISSUER, algorithms: ['HS256'] });
    if (typeof payload.sub !== 'string' || !payload.sub) throw new Error('missing subject');
    Reflect.set(req, AUTH_KEY, { userId: payload.sub, email: typeof payload.email === 'string' ? payload.email : null } satisfies AuthInfo);
    return next();
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
}

/** Use after requireAuth. When ADMIN_EMAILS is empty every signed-in user is allowed (as before). */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const auth = getAuth(req);
  if (!auth) return res.status(401).json({ error: 'Authentication required' });
  const raw = (process.env.ADMIN_EMAILS || process.env.CLERK_ADMIN_EMAILS || '').trim();
  const allow = new Set(raw.split(',').map((v) => v.trim().toLowerCase()).filter(Boolean));
  if (allow.size === 0) return next();
  if (!auth.email || !allow.has(auth.email.toLowerCase())) return res.status(403).json({ error: 'Admin access required' });
  return next();
}
