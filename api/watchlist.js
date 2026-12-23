/**
 * The member's sliBuy watchlist.
 * GET lists it, POST ?pid=4078504 adds an auction, DELETE ?pid=4078504 takes one off (&bid=1 when they've bid on it).
 */
import { Refused, SignedOut, SliBuyError, fragment, json, sameOrigin, slibuy, withSession } from './_lib/slibuy.js';
import { parseWatchlist } from './_lib/parse.js';

const query = request => new URL(request.url).searchParams;
const answer = body => { try { return JSON.parse(body) || {}; } catch { throw new SliBuyError('sliBuy sent an answer this site doesn’t understand.'); } };
function auction(request) {
  const pid = query(request).get('pid') || '';
  if (!/^\d{1,12}$/.test(pid)) throw new Refused('That auction isn’t valid. Refresh the page and try again.');
  return pid;
}

export const GET = withSession(async (request, { jar }) => {
  const items = new Map();
  for (let page = 1; page <= 20; page++) {
    // 1 to 4: winning, losing, watching, ended.
    const form = [...['1', '2', '3', '4'].map(type => ['typearr[]', type]), ['pagebids', String(page)]];
    const html = fragment(await slibuy('/dashboard/mybids_search/all', { request, jar, form }));
    if (!html) throw new SliBuyError('sliBuy sent a page this site doesn’t understand.');
    const found = parseWatchlist(html), before = items.size;
    found.items.forEach(item => items.set(item.id, item));
    if (items.size >= found.total || items.size === before) break;
  }
  return { items: [...items.values()], at: new Date().toISOString() };
});

const add = withSession(async (request, { jar }) => {
  const result = answer(await slibuy('/product/watchlist', { request, jar, form: { id: auction(request) } }));
  if (!result.access) throw new SignedOut();
  return { watching: true }; // Also when it was on the list already.
});

const remove = withSession(async (request, { jar }) => {
  const result = answer(await slibuy('/product/removeFwatchlist', { request, jar, form: { id: auction(request), type: query(request).get('bid') === '1' ? '1' : '0' } }));
  if (result.msg !== 'success') throw new Refused('sliBuy didn’t take that off your watchlist. Refresh and try again.');
  return { watching: false };
});

const ownPagesOnly = handler => request => sameOrigin(request) ? handler(request) : json({ error: 'origin', message: 'Change your watchlist from this site.' }, { status: 403 });
export const POST = ownPagesOnly(add);
export const DELETE = ownPagesOnly(remove);
