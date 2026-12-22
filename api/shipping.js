/** GET /api/shipping?id=5992987&pid=4078157: the signed-in member's shipping cost, from sliBuy's own calculator. */
import { SignedOut, SliBuyError, fragment, slibuy, withSession } from './_lib/slibuy.js';
import { parseDetails } from './_lib/parse.js';
import { findAuction } from './bid.js';

export const GET = withSession(async (request, { jar }) => {
  const query = new URL(request.url).searchParams;
  const id = query.get('id') || '';
  if (!/^\d{1,12}$/.test(id)) throw new SliBuyError('That auction ID isn’t valid.');
  const pid = /^\d{1,12}$/.test(query.get('pid') || '') ? query.get('pid') : (await findAuction(id, request))?.pid;
  if (!pid) return { cost: null, reason: 'sliBuy doesn’t list this auction any more.' };

  const details = parseDetails(fragment(await slibuy(`/getprodetails/${pid}/${id}/1?ajax=1&orderby=1`, { request, jar })));
  const base = { cost: null, zip: details.zip, price: details.price, nextBid: details.nextBid, bids: details.bids, size: details.size };
  if (!details.rate) {
    if (details.member === '') throw new SignedOut();
    return { ...base, reason: 'sliBuy has no shipping rate for this item. It may be pickup only or need a freight quote.' };
  }
  if (!details.zip) return { ...base, reason: 'Your sliBuy account has no ZIP code on file.' };
  // sliBuy's page posts these values, including its own carrier key, straight back to sliBuy. So does this;
  // the key is never sent to the browser or stored.
  const answer = JSON.parse(await slibuy('/getshiprate', { request, jar, form: details.rate }));
  const cost = Number(String(answer.shipping_cost ?? '').replace(/[$,]/g, ''));
  if (answer.shipping_error || !Number.isFinite(cost) || !answer.shipping_cost) {
    return { ...base, reason: Number(answer.shipping_status) === 500 ? 'sliBuy has no usable box size for this item.' : 'UPS isn’t answering sliBuy right now. Try again in a minute.' };
  }
  return { ...base, cost };
});
