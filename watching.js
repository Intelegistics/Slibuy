/** The member's sliBuy watchlist, shared by the Watchlist page and the item window. */
import { account, accountEvents, api } from './account.js';

const blank = () => ({ items: new Map(), loaded: false, loading: false, error: '', at: 0 });
export const watch = blank();
export const watchEvents = new EventTarget();
const tell = () => watchEvents.dispatchEvent(new Event('change'));
let run = 0;

export async function loadWatchlist() {
  if (!account.signedIn) return;
  const ticket = ++run;
  Object.assign(watch, { loading: true, error: '' }); tell();
  try {
    const { items } = await api('watchlist');
    if (ticket !== run) return;
    Object.assign(watch, { items: new Map(items.map(item => [item.id, item])), loaded: true, at: Date.now() });
  } catch (error) { if (ticket !== run) return; watch.error = error.code === 'signed_out' ? '' : error.message; }
  watch.loading = false; tell();
}

/** Load it unless there's a copy newer than `maxAge` milliseconds. */
export const freshWatchlist = (maxAge = 120000) => { if (account.signedIn && !watch.loading && Date.now() - watch.at > maxAge) loadWatchlist(); };

export async function addToWatchlist(item) {
  await api(`watchlist?pid=${item.pid}`, { method: 'POST' });
  watch.items.set(item.id, { ...item, status: 'watching', hasBid: false, removable: true, ended: false });
  loadWatchlist();
}
export async function removeFromWatchlist(item) {
  await api(`watchlist?pid=${item.pid}${item.hasBid ? '&bid=1' : ''}`, { method: 'DELETE' });
  watch.items.delete(item.id);
  loadWatchlist();
}

// The item window reads newer prices than the list has.
window.addEventListener('auction:bid', ({ detail }) => {
  const item = watch.items.get(detail.id);
  if (!item || typeof detail.price !== 'number' || item.price === detail.price && item.end === (detail.end || item.end)) return;
  Object.assign(item, { price: detail.price, end: detail.end || item.end }); tell();
});
// sliBuy puts anything you bid on on your watchlist.
window.addEventListener('bid:placed', () => loadWatchlist());
accountEvents.addEventListener('change', () => { if (!account.signedIn) { run++; Object.assign(watch, blank()); tell(); } });
