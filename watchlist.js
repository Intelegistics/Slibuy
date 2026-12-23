/** The Watchlist page: auctions the member is watching or bidding on, kept current while it's open. */
import { $, currency, dateOnly, esc, icon, toast } from './ui.js';
import { msrpFromTitle } from './data.js';
import { account, accountEvents, accountReady, openAccount } from './account.js';
import { cleanTitle, timeLeft } from './deal.js';
import { openItem } from './item.js';
import { openResale } from './resale.js';
import { addToWatchlist, freshWatchlist, loadWatchlist, removeFromWatchlist, watch, watchEvents } from './watching.js';

const auctionUrl = id => `https://www.slibuy.com/search?searchbar=${id}`;
const STATUS = {
  winning: { label: 'Winning', tone: 'paid', action: 'Raise bid' }, outbid: { label: 'Outbid', tone: 'bad', action: 'Bid again' }, watching: { label: 'Watching', tone: 'plain', action: 'Bid' },
  won: { label: 'Won', tone: 'paid', action: 'View' }, lost: { label: 'Lost', tone: 'plain', action: 'View' }, ended: { label: 'Ended', tone: 'plain', action: 'View' }
};
let filter = '', drawn = '', pollTimer, clockTimer;
const visible = () => !$('watchView').hidden;
const isOver = item => item.ended || !!item.end && Date.parse(item.end) <= Date.now();
const statusOf = item => isOver(item) && !item.ended ? 'ended' : item.status;

function sorted() {
  const time = item => Date.parse(item.end) || 0;
  return [...watch.items.values()].sort((a, b) => isOver(a) - isOver(b) || (isOver(a) ? time(b) - time(a) : time(a) - time(b)));
}

function row(item) {
  const status = STATUS[statusOf(item)], over = isOver(item), msrp = msrpFromTitle(item.title), title = cleanTitle(item.title), id = esc(item.id), url = auctionUrl(id);
  return `<li class="watch-item${over ? ' over' : ''}" data-item="${id}">
    <a class="won-photo watch-photo" data-open="${id}" href="${url}" aria-haspopup="dialog" tabindex="-1" aria-hidden="true">${item.image ? `<img src="${esc(item.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : icon('box')}</a>
    <div class="won-item-text"><p class="watch-tags"><span class="won-status ${status.tone}">${status.label}</span>${over ? item.end ? `<b>Closed ${esc(dateOnly(item.end))}</b>` : '' : `<b data-end="${esc(item.end || '')}"></b>`}</p>
      <a data-open="${id}" href="${url}" aria-haspopup="dialog">${esc(title)}</a><p>${[`#${id}`, item.condition, item.location].filter(Boolean).map(esc).join(' · ')}</p></div>
    <p class="won-price"><span>${over ? 'Last bid' : 'Current bid'}</span><b>${currency(item.price)}</b>${msrp ? `<small>MSRP ${currency(msrp)}</small>` : ''}</p>
    <div class="watch-actions"><button class="${over || item.status === 'winning' ? 'load-more' : 'primary-button'}" data-open="${id}" aria-haspopup="dialog">${status.action}</button>${over ? '' : `<button class="auction-link" data-resale="${id}">${icon('calc')} Resale check</button>`}${item.removable ? `<button class="icon-button" data-unwatch="${id}" aria-label="Remove ${esc(title)} from your watchlist" title="Remove from watchlist">${icon('close')}</button>` : ''}</div></li>`;
}

function empty(title = '', message = '', action = '', onClick = null) {
  $('watchEmpty').hidden = !title;
  $('watchEmptyTitle').textContent = title; $('watchEmptyMessage').textContent = message;
  $('watchEmptyAction').hidden = !action; $('watchEmptyAction').textContent = action; $('watchEmptyAction').onclick = onClick;
}

function draw(html) {
  if (html === drawn) return;
  const focused = document.activeElement?.closest?.('#watchList [data-item]') && document.activeElement, key = focused && ['open', 'resale', 'unwatch'].find(name => name in focused.dataset);
  const again = key && `${focused.tagName}[data-${key}="${focused.dataset[key]}"]`;
  $('watchList').innerHTML = drawn = html;
  if (again) $('watchList').querySelector(again)?.focus({ preventScroll: true });
}

function render() {
  if (!visible()) return;
  const has = account.signedIn && watch.items.size > 0, browse = () => { location.hash = '#browse'; };
  $('watchStats').hidden = $('watchToolbar').hidden = !has; $('watchNotice').hidden = true;
  if (!has) {
    const waiting = account.server === 'checking' || account.signedIn && !watch.loaded && !watch.error;
    draw(waiting ? '<li class="skeleton watch-skeleton" aria-hidden="true"></li>'.repeat(3) : '');
    if (waiting) return empty();
    if (account.server === 'missing') return empty('This copy can’t reach sliBuy', 'The watchlist needs the Vercel version of this site, which signs in to sliBuy for you.', 'Browse auctions', browse);
    if (!account.signedIn) return empty('Sign in to see your watchlist', 'It comes straight from your sliBuy account, with what you’re watching, winning and losing.', 'Sign in to sliBuy', () => openAccount());
    if (watch.error) return empty('sliBuy didn’t answer', watch.error, 'Try again', loadWatchlist);
    return empty('Nothing on your watchlist', 'Open an auction and press Watch to keep an eye on it. Anything you bid on shows up here too.', 'Browse auctions', browse);
  }
  empty();
  const all = sorted(), count = status => all.filter(item => statusOf(item) === status).length;
  $('watchAll').textContent = all.length.toLocaleString(); $('watchWinning').textContent = count('winning').toLocaleString(); $('watchOutbid').textContent = count('outbid').toLocaleString();
  $('watchStats').querySelectorAll('[data-status]').forEach(button => { const on = button.dataset.status === filter; button.classList.toggle('active', on); button.setAttribute('aria-pressed', String(on)); });
  $('watchRefresh').disabled = watch.loading; $('watchRefresh').classList.toggle('loading', watch.loading);
  $('watchNote').textContent = `Updated ${new Date(watch.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. Stays current while this page is open.`;
  $('watchNotice').hidden = !watch.error; $('watchNotice').textContent = watch.error ? `${watch.error} These bids may be out of date.` : '';
  const shown = filter ? all.filter(item => statusOf(item) === filter) : all;
  draw(shown.map(row).join('') || `<li class="won-none">${filter === 'winning' ? 'You’re not winning anything right now.' : 'You haven’t been outbid on anything.'}</li>`);
  tick();
}

function tick() {
  $('watchList').querySelectorAll('[data-end]').forEach(element => {
    const end = element.dataset.end, left = end ? Date.parse(end) - Date.now() : null;
    element.textContent = timeLeft(end); element.classList.toggle('urgent', left > 0 && left < 3600000);
  });
}
/** Every minute, or every 15 seconds when something is about to close. */
function schedule() {
  clearTimeout(pollTimer);
  if (!visible()) return;
  const soon = [...watch.items.values()].some(item => !isOver(item) && Date.parse(item.end) - Date.now() < 5 * 60000);
  pollTimer = setTimeout(() => { if (document.hidden || watch.loading) schedule(); else loadWatchlist(); }, soon ? 15000 : 60000);
}

/** Called when the page switches to the watchlist. */
export async function showWatchlist() {
  render();
  clearInterval(clockTimer); clockTimer = setInterval(() => {
    if (!visible()) { clearInterval(clockTimer); clearTimeout(pollTimer); return; }
    const closed = [...watch.items.values()].filter(item => !item.ended && isOver(item));
    if (closed.length) { closed.forEach(item => { item.ended = true; item.status = 'ended'; }); render(); loadWatchlist(); } else tick();
  }, 1000);
  await accountReady;
  render(); freshWatchlist(20000); schedule();
}

async function unwatch(item, button) {
  button.disabled = true;
  try {
    await removeFromWatchlist(item);
    if (item.hasBid) toast('Removed from your watchlist. This doesn’t cancel your bid.');
    else toast('Removed from your watchlist.', () => addToWatchlist(item).catch(error => toast(error.message)));
  } catch (error) { button.disabled = false; if (error.code !== 'signed_out') toast(error.message); }
}

$('watchList').addEventListener('click', event => {
  const target = event.target.closest('[data-open],[data-resale],[data-unwatch]'); if (!target) return;
  const item = watch.items.get(target.dataset.open || target.dataset.resale || target.dataset.unwatch); if (!item) return;
  if (target.dataset.unwatch) return unwatch(item, target);
  if (target.dataset.resale) return openResale({ ...item, msrp: msrpFromTitle(item.title), url: auctionUrl(item.id) });
  if (target.tagName === 'A' && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) return;
  event.preventDefault(); openItem({ ...item, ended: isOver(item) });
});
$('watchStats').addEventListener('click', event => { const button = event.target.closest('[data-status]'); if (button) { filter = button.dataset.status === filter ? '' : button.dataset.status; render(); } });
$('watchRefresh').addEventListener('click', loadWatchlist);
watchEvents.addEventListener('change', () => { render(); if (!watch.loading) schedule(); });
accountEvents.addEventListener('change', () => { if (!account.signedIn) filter = ''; if (visible()) showWatchlist(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && visible()) freshWatchlist(30000); });
