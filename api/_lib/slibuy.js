/** Client for www.slibuy.com. Only place-bid.js (bids) and watchlist.js (add, remove) change anything there. */
import { clearedCookie, readSession, sessionCookie } from './session.js';

export const ORIGIN = 'https://www.slibuy.com';

export class SignedOut extends Error {}
export class SliBuyError extends Error {}
/** sliBuy was not asked to do it, or said no. Nothing happened. */
export class Refused extends Error { constructor(message, detail = {}) { super(message); this.detail = detail; } }

export function json(data, { status = 200, cache = 'private, no-store', cookie } = {}) {
  const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': cache });
  if (cookie) headers.append('set-cookie', cookie);
  return new Response(JSON.stringify(data), { status, headers });
}

/** Keep sliBuy's cookies the way a browser would: replace, expire, delete. */
function storeCookies(jar, response) {
  for (const line of response.headers.getSetCookie()) {
    const [pair, ...attributes] = line.split(';');
    const at = pair.indexOf('=');
    if (at < 1) continue;
    const name = pair.slice(0, at).trim(), value = pair.slice(at + 1).trim();
    let expires = null;
    for (const attribute of attributes) {
      const [label, setting = ''] = attribute.trim().split(/=(.*)/s);
      if (/^max-age$/i.test(label)) expires = Date.now() + Number(setting) * 1000;
      else if (/^expires$/i.test(label) && expires === null) expires = Date.parse(setting) || null;
    }
    if (!value || (expires !== null && expires <= Date.now())) delete jar[name];
    else jar[name] = expires === null ? [value] : [value, expires];
  }
}

const cookieHeader = jar => Object.entries(jar)
  .filter(([, [, expires]]) => !expires || expires > Date.now())
  .map(([name, [value]]) => `${name}=${value}`).join('; ');

/**
 * One request to sliBuy. `jar` is the visitor's cookie jar, or null for a public page.
 * sliBuy answers a signed-out visitor with a redirect to its login page (/log/1).
 */
export async function slibuy(path, { request, jar = null, form, method = form ? 'POST' : 'GET', ajax = true, headersOnly = false, timeout = 25000 } = {}) {
  const headers = {
    accept: ajax ? 'application/json, text/javascript, */*; q=0.01' : 'text/html,application/xhtml+xml',
    'accept-language': 'en-US,en;q=0.9',
    'user-agent': request?.headers.get('user-agent') || 'TheDailyFind/1.0',
    referer: `${ORIGIN}/search`
  };
  if (ajax) headers['x-requested-with'] = 'XMLHttpRequest';
  if (method === 'POST') headers.origin = ORIGIN;
  if (jar && Object.keys(jar).length) headers.cookie = cookieHeader(jar);
  let response;
  try {
    response = await fetch(ORIGIN + path, {
      method, headers, redirect: 'manual', signal: AbortSignal.timeout(timeout),
      body: form ? new URLSearchParams(form) : undefined
    });
  } catch { throw new SliBuyError('sliBuy did not answer. Try again in a moment.'); }
  if (jar) storeCookies(jar, response);
  if (response.status >= 300 && response.status < 400) {
    if (jar && /\/log(in)?(\/|\?|$)/.test(response.headers.get('location') || '')) throw new SignedOut();
    throw new SliBuyError('sliBuy sent an unexpected redirect.');
  }
  if (!response.ok) throw new SliBuyError(`sliBuy answered with an error (${response.status}).`);
  if (headersOnly) { await response.body?.cancel(); return ''; }
  return response.text();
}

/** sliBuy wraps most page fragments as {"html": "..."}. */
export function fragment(body) {
  try { const data = JSON.parse(body); return typeof data.html === 'string' ? data.html : ''; }
  catch { return body; }
}

export function failure(error) {
  if (error instanceof SignedOut) return json({ error: 'signed_out', message: 'sliBuy signed you out. Sign in again to continue.' }, { status: 401, cookie: clearedCookie });
  if (error instanceof Refused) return json({ error: 'refused', message: error.message, ...error.detail }, { status: 409 });
  if (error instanceof SliBuyError) return json({ error: 'slibuy', message: error.message }, { status: 502 });
  console.error(error);
  return json({ error: 'server', message: 'Something went wrong on this site. Try again.' }, { status: 500 });
}

/** Wrap a handler that needs the visitor's sliBuy sign-in. Saves any cookies sliBuy renews. */
export const withSession = handler => async request => {
  const session = readSession(request);
  if (!session) return json({ error: 'signed_out', message: 'Sign in to sliBuy first.' }, { status: 401 });
  const before = JSON.stringify(session);
  try {
    const data = await handler(request, session);
    return json(data, { cookie: JSON.stringify(session) !== before ? sessionCookie(session) : undefined });
  } catch (error) { return failure(error); }
};

/** Only this site's own pages may sign in or out. */
export function sameOrigin(request) {
  try { return new URL(request.headers.get('origin')).host === request.headers.get('host'); }
  catch { return false; }
}
