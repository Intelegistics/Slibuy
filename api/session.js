/** GET: am I still signed in to sliBuy?  POST: sign in.  DELETE: sign out. */
import { clearedCookie, readSession, secretIsSet, sessionCookie } from './_lib/session.js';
import { SignedOut, SliBuyError, failure, json, sameOrigin, slibuy } from './_lib/slibuy.js';
import { parseAccount } from './_lib/parse.js';

const RECHECK = 10 * 60 * 1000;
const profile = session => ({ signedIn: true, uid: session.uid, name: session.name });

export async function GET(request) {
  const session = readSession(request);
  if (!session) return json({ signedIn: false });
  if (Date.now() - (session.checked || 0) < RECHECK) return json(profile(session));
  try {
    await slibuy('/dashboard/mywon', { request, jar: session.jar, ajax: false, headersOnly: true });
    session.checked = Date.now();
    return json(profile(session), { cookie: sessionCookie(session) });
  } catch (error) {
    if (error instanceof SignedOut) return json({ signedIn: false, ended: true }, { cookie: clearedCookie });
    return json(profile(session)); // sliBuy is unreachable, which is not the same as signed out.
  }
}

export async function POST(request) {
  if (!sameOrigin(request)) return json({ error: 'origin', message: 'Sign in from this site.' }, { status: 403 });
  if (!secretIsSet()) return json({ error: 'setup', message: 'Sign-in isn’t set up yet. Add SESSION_SECRET (16 characters or more) in Vercel, then redeploy.' }, { status: 503 });
  const { username, password } = await request.json().catch(() => ({}));
  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) return json({ error: 'missing', message: 'Enter your sliBuy email or username and your password.' }, { status: 400 });
  const jar = {};
  try {
    await slibuy('/log/1', { request, jar, ajax: false, headersOnly: true }).catch(error => { if (!(error instanceof SignedOut)) throw error; });
    const answer = await slibuy('/login/save', { request, jar, form: { username: username.trim(), password, remember: '1', last_url: '', pp_id: '' } });
    let result;
    try { result = JSON.parse(answer); } catch { throw new SliBuyError('sliBuy sent an answer this site doesn’t understand.'); }
    if (result.msg === 'no') {
      const reason = String(result.jurl || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      return json({ error: 'rejected', message: reason || 'sliBuy didn’t accept that sign-in.' }, { status: 401 });
    }
    if (!['yes', 'nosep', 'nodirect'].includes(result.msg)) throw new SliBuyError('sliBuy sent an answer this site doesn’t understand.');
    const account = parseAccount(await slibuy('/dashboard/mywon', { request, jar, ajax: false }));
    if (!account.uid) throw new SignedOut();
    const session = { jar, uid: account.uid, name: account.name, checked: Date.now() };
    return json(profile(session), { cookie: sessionCookie(session) });
  } catch (error) {
    if (error instanceof SignedOut) return json({ error: 'slibuy', message: 'sliBuy accepted the sign-in but didn’t start a session. Try again, or check your account on slibuy.com.' }, { status: 502 });
    return failure(error);
  }
}

export async function DELETE(request) {
  if (!sameOrigin(request)) return json({ error: 'origin' }, { status: 403 });
  const session = readSession(request);
  if (session) await slibuy('/login/logout', { request, jar: session.jar, ajax: false, headersOnly: true }).catch(() => {});
  return json({ signedIn: false }, { cookie: clearedCookie });
}
