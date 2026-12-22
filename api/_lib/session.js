/**
 * The sliBuy sign-in, kept in the visitor's own browser.
 *
 * sliBuy's session cookies are encrypted with SESSION_SECRET and stored in one HttpOnly
 * cookie on this site. Nothing is stored on the server, and the password is never stored.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';

const NAME = '__Host-slibuy';
const ATTRIBUTES = 'Path=/; HttpOnly; Secure; SameSite=Strict';
const MAX_AGE = 400 * 86400; // The longest browsers allow. sliBuy ends the session, not this.

export const secretIsSet = () => (process.env.SESSION_SECRET || '').length >= 16;
const key = () => createHash('sha256').update(process.env.SESSION_SECRET).digest();

export function readSession(request) {
  if (!secretIsSet()) return null;
  const raw = (request.headers.get('cookie') || '').split(/;\s*/).find(part => part.startsWith(`${NAME}=`));
  if (!raw) return null;
  try {
    const data = Buffer.from(raw.slice(NAME.length + 1), 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    const packed = Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]);
    const session = JSON.parse(inflateRawSync(packed).toString());
    return session?.jar ? session : null;
  } catch { return null; } // Tampered with, or SESSION_SECRET was changed.
}

export function sessionCookie(session) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(deflateRawSync(JSON.stringify(session))), cipher.final()]);
  const value = Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
  if (value.length > 3900) throw new Error('The sliBuy session is too large for a browser cookie.');
  return `${NAME}=${value}; Max-Age=${MAX_AGE}; ${ATTRIBUTES}`;
}

export const clearedCookie = `${NAME}=; Max-Age=0; ${ATTRIBUTES}`;
