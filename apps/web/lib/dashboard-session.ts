import { createHmac, timingSafeEqual } from 'node:crypto';

export const DASHBOARD_SESSION_COOKIE = 'automataflow_dashboard_session';
const SESSION_TTL_SECONDS = 12 * 60 * 60;

function sessionSecret(): string | null {
  const secret = process.env.DASHBOARD_SESSION_SECRET;
  const org = process.env.DASHBOARD_ORGANISATION_ID;
  const password = process.env.DASHBOARD_ACCESS_PASSWORD;
  if (!org || !password || password.length < 16 || !secret || secret.length < 32) return null;
  return createHmac('sha256',secret).update(JSON.stringify([org,password])).digest('hex');
}

export function createDashboardSession(): { value: string; maxAge: number } | null {
  const secret = sessionSecret();
  if (!secret) return null;
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = String(expiresAt);
  const signature = createHmac('sha256', secret).update(payload).digest('hex');
  return { value: payload + '.' + signature, maxAge: SESSION_TTL_SECONDS };
}

export function verifyDashboardSession(value?: string): boolean {
  const secret = sessionSecret();
  if (!secret || !value) return false;
  const [expiresAt, signature, extra] = value.split('.');
  if (!expiresAt || !signature || !/^[0-9a-f]{64}$/.test(signature) || extra !== undefined) return false;
  const expiry = Number(expiresAt);
  if (!Number.isSafeInteger(expiry) || expiry <= Math.floor(Date.now() / 1000)) return false;
  const expected = createHmac('sha256', secret).update(expiresAt).digest();
  let supplied: Buffer;
  try {
    supplied = Buffer.from(signature, 'hex');
  } catch {
    return false;
  }
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function verifyDashboardPassword(password: string): boolean {
  const expected = process.env.DASHBOARD_ACCESS_PASSWORD;
  if (!expected || expected.length < 16) return false;
  const suppliedBuffer = Buffer.from(password);
  const expectedBuffer = Buffer.from(expected);
  return suppliedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(suppliedBuffer, expectedBuffer);
}
