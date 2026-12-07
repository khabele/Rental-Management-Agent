import 'server-only';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { DATA_DIR } from './db';

export type Session = { role: 'staff' } | { role: 'tenant'; tenantId: number };

const COOKIE = 'rm_session';
const MAX_AGE = 60 * 60 * 12; // 12 hours

export const DEFAULT_STAFF_PASSWORD = 'admin123';
export function staffPassword() {
  return process.env.ADMIN_PASSWORD || DEFAULT_STAFF_PASSWORD;
}

let cachedSecret: string | null = null;
function secret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (cachedSecret) return cachedSecret;
  const file = path.join(DATA_DIR, '.session-secret');
  try {
    cachedSecret = fs.readFileSync(file, 'utf8').trim();
  } catch {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    cachedSecret = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(file, cachedSecret, { mode: 0o600 });
  }
  return cachedSecret;
}

function sign(payload: string) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
}

export function safeEqual(a: string, b: string) {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export async function setSession(s: Session) {
  const payload = Buffer.from(JSON.stringify({ ...s, exp: Date.now() + MAX_AGE * 1000 })).toString('base64url');
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.INSECURE_COOKIES !== '1',
    path: '/',
    maxAge: MAX_AGE,
  });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}

export async function getSession(): Promise<Session | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig || !safeEqual(sig, sign(payload))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (typeof data.exp !== 'number' || data.exp < Date.now()) return null;
    if (data.role === 'staff') return { role: 'staff' };
    if (data.role === 'tenant' && Number.isInteger(data.tenantId)) return { role: 'tenant', tenantId: data.tenantId };
  } catch {}
  return null;
}

export async function requireStaff() {
  const s = await getSession();
  if (s?.role !== 'staff') redirect('/login');
  return s;
}

export async function requireTenant() {
  const s = await getSession();
  if (s?.role !== 'tenant') redirect('/login?as=tenant');
  return s;
}
