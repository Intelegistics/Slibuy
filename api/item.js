/**
 * GET /api/item?id=5996013&pid=4078504: photos, notes and bid rules for one auction.
 * sliBuy shows its item page to members only, so a signed-out visitor gets what its public search
 * and photo pop-up show, marked `limited`. Add &photos=0 when the page already has the photos.
 */
import { SignedOut, SliBuyError, failure, fragment, json, slibuy } from './_lib/slibuy.js';
import { clearedCookie, readSession, sessionCookie } from './_lib/session.js';
import { parseDetails, publicDetails } from './_lib/parse.js';
import { findAuction } from './bid.js';

/** Every photo of an auction, from the list behind sliBuy's own photo pop-up. It works signed out. */
async function photosOf({ id, pid, image }, request) {
  try {
    const list = JSON.parse(await slibuy(`/dashboard/openlistphotoswipe/?isavatar=1&auid=${id}&id=${pid}`, { request, timeout: 6000 }));
    const photos = list.map(photo => photo.src).filter(src => /^https:\/\/[^"'\s]+\/newslibuy\/product\/[^"'\s]+$/.test(src));
    if (photos.length) return [...new Set(photos)];
  } catch { /* The main photo will do. */ }
  return image ? [image] : [];
}

export async function GET(request) {
  const query = new URL(request.url).searchParams, id = query.get('id') || '';
  if (!/^\d{1,12}$/.test(id)) return json({ error: 'id', message: 'Enter an auction ID, such as 5992987.' }, { status: 400 });
  const session = readSession(request); let cookie;
  const before = JSON.stringify(session);
  try {
    const guest = async () => {
      const found = await findAuction(id, request);
      const images = found && query.get('photos') !== '0' ? await photosOf(found, request) : undefined;
      return json(found ? { found: true, ...found, images, limited: true, sessionEnded: !!cookie, at: new Date().toISOString() } : { found: false, id }, { cookie });
    };
    if (!session) return await guest();
    const pid = /^\d{1,12}$/.test(query.get('pid') || '') ? query.get('pid') : (await findAuction(id, request))?.pid;
    if (!pid) return json({ found: false, id });
    let page;
    try { page = await slibuy(`/getprodetails/${pid}/${id}/1?ajax=1&orderby=1`, { request, jar: session.jar }); }
    catch (error) {
      if (!(error instanceof SignedOut)) throw error;
      cookie = clearedCookie; return await guest();
    }
    const details = publicDetails(parseDetails(fragment(page)));
    if (details.price === null) throw new SliBuyError('sliBuy sent a page this site doesn’t understand.');
    if (JSON.stringify(session) !== before) cookie = sessionCookie(session);
    return json({ found: true, id, pid, ...details, at: new Date().toISOString() }, { cookie });
  } catch (error) { return failure(error); }
}
