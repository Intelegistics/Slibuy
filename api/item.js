/** GET /api/item?id=5996013&pid=4078504: photos, notes and bid rules for one auction. Signing in is optional. */
import { SignedOut, SliBuyError, failure, fragment, json, slibuy } from './_lib/slibuy.js';
import { clearedCookie, readSession, sessionCookie } from './_lib/session.js';
import { parseDetails, publicDetails } from './_lib/parse.js';
import { findAuction } from './bid.js';

export async function GET(request) {
  const query = new URL(request.url).searchParams, id = query.get('id') || '';
  if (!/^\d{1,12}$/.test(id)) return json({ error: 'id', message: 'Enter an auction ID, such as 5992987.' }, { status: 400 });
  let session = readSession(request), cookie;
  const before = JSON.stringify(session);
  try {
    const pid = /^\d{1,12}$/.test(query.get('pid') || '') ? query.get('pid') : (await findAuction(id, request))?.pid;
    if (!pid) return json({ found: false, id });
    const load = jar => slibuy(`/getprodetails/${pid}/${id}/1?ajax=1&orderby=1`, { request, jar });
    let page;
    try { page = await load(session?.jar ?? null); }
    catch (error) {
      if (!(error instanceof SignedOut)) throw error;
      session = null; cookie = clearedCookie; page = await load(null);
    }
    const details = publicDetails(parseDetails(fragment(page)));
    if (details.price === null) throw new SliBuyError('sliBuy sent a page this site doesn’t understand.');
    if (session && JSON.stringify(session) !== before) cookie = sessionCookie(session);
    return json({ found: true, id, pid, ...details, at: new Date().toISOString() }, { cookie });
  } catch (error) { return failure(error); }
}
