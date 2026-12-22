/** GET /api/bid?id=5992987: the current sliBuy bid. Public, and shared between visitors for 45 seconds. */
import { failure, fragment, json, slibuy } from './_lib/slibuy.js';
import { parseSearch } from './_lib/parse.js';

export async function findAuction(id, request) {
  const form = { ajax: '1', sh_limit: '', uid: '', gt: '0', auctiontype: '', auctionid: '', orderby: '1', searchbar: id, page: '1', fromprice: '', toprice: '', upcoming: '', update: '', uptime: '', storedate: '', wholedate: '' };
  return parseSearch(fragment(await slibuy('/searchprojects', { request, form })), id);
}

export async function GET(request) {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^\d{1,12}$/.test(id)) return json({ error: 'id', message: 'Enter an auction ID, such as 5992987.' }, { status: 400 });
  try {
    const auction = await findAuction(id, request);
    return json(auction ? { found: true, ...auction, at: new Date().toISOString() } : { found: false, id }, { cache: 'public, max-age=0, s-maxage=45' });
  } catch (error) { return failure(error); }
}
