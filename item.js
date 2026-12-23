/** The item window: photos and notes, the resale verdict, and bidding on sliBuy. Opens over the page you're on. */
import { msrpFromTitle } from './data.js';
import { $, closeOnBackdrop, currency, esc, icon, toast } from './ui.js';
import { account, accountEvents, accountReady, api, openAccount } from './account.js';
import { RATES, cleanTitle, dealFor, save, saved, timeLeft } from './deal.js';
import { extraCosts } from './resale-math.js';
import { openPhotos, updatePhotos } from './photos.js';
import { openResale } from './resale.js';
import { addToWatchlist, freshWatchlist, removeFromWatchlist, watch, watchEvents } from './watching.js';

const auctionUrl = id => `https://www.slibuy.com/search?searchbar=${id}`;
let item = null, details = null, shipping = {}, problem = '', photo = 0, mine = null;
let step = 'edit', outcome = null, ticket = 0, pollTimer, clockTimer, loadedPhotos = '';

const pickup = () => saved.method === 'pickup';
const amount = () => { const value = $('itAmount').value.trim(); return value === '' ? null : Number(value); };
const nextBid = () => details?.nextBid ?? null;
const ended = () => !!(details?.ended || item.ended || item.end && Date.parse(item.end) <= Date.now());

/** Open for an auction. Extra fields the caller already has show at once; the rest comes from sliBuy. */
export function openItem(source) {
  item = { ...source, msrp: source.msrp ?? msrpFromTitle(source.title) }; details = null; shipping = {}; problem = ''; photo = 0; mine = null; step = 'edit'; outcome = null; loadedPhotos = '';
  $('itAmount').value = ''; $('itError').hidden = true;
  $('itForm').elements.itMethod.value = saved.method;
  if (!$('itemDialog').open) $('itemDialog').showModal();
  $('itScroll').scrollTop = 0;
  clearInterval(clockTimer); clockTimer = setInterval(renderClock, 1000);
  render(); load(true); freshWatchlist();
}

async function load(first = false) {
  const run = ++ticket; clearTimeout(pollTimer);
  await accountReady;
  if (run !== ticket) return;
  if (account.server === 'missing') { problem = 'This copy of the site can’t reach sliBuy. Open the auction there to bid.'; render(); return; }
  if (first && account.signedIn) loadShipping(run);
  try {
    const data = await api(`item?id=${item.id}${item.pid ? `&pid=${item.pid}` : ''}${details?.images?.length ? '&photos=0' : ''}`);
    if (run !== ticket) return;
    if (!data.found) problem = 'sliBuy no longer lists this auction.';
    else { problem = ''; accept(data); }
  } catch (error) { if (run !== ticket) return; if (!details) problem = error.message; }
  render(); poll();
}
/** Take in fresh details, and tell the rest of the page about the price. */
function accept(data) {
  details = { ...data, images: data.images ?? details?.images };
  Object.assign(item, { pid: data.pid ?? item.pid, price: data.price ?? item.price, end: data.end || item.end, condition: data.condition || item.condition, plusOnly: data.plusOnly, ended: data.ended });
  if (data.standing) mine = { ...mine, standing: data.standing };
  else if (mine?.amount && data.price > mine.amount) mine.standing = 'outbid';
  announce();
  if (step === 'confirm' && amount() < nextBid()) { step = 'edit'; fail(`The bid moved. You need ${currency(nextBid())} or more now.`); }
}
const announce = () => window.dispatchEvent(new CustomEvent('auction:bid', { detail: { found: true, id: item.id, pid: item.pid, price: item.price, priceLabel: details.priceLabel, end: item.end, ended: item.ended, at: new Date().toISOString() } }));

/** Keep the price current while the window is open, faster near the end. */
function poll() {
  clearTimeout(pollTimer);
  if (!$('itemDialog').open || ended() || problem && !details) return;
  const left = item.end ? Date.parse(item.end) - Date.now() : Infinity;
  pollTimer = setTimeout(() => { if (document.hidden || step === 'sending') poll(); else load(); }, left < 5 * 60000 ? 6000 : 20000);
}

async function loadShipping(run = ticket) {
  const { id } = item;
  shipping = { loading: true };
  try { const data = await api(`shipping?id=${id}${item.pid ? `&pid=${item.pid}` : ''}`); if (id === item?.id) shipping = data; }
  catch (error) { if (id === item?.id) shipping = { reason: error.message }; }
  if (id === item?.id && $('itemDialog').open) render();
}

/* ---------- Drawing ---------- */
function render() {
  $('itTitle').textContent = cleanTitle(item.title);
  $('itMeta').textContent = [`#${item.id}`, item.condition, item.msrp ? `${currency(item.msrp)} MSRP` : '', item.plusOnly ? 'Plus members only' : ''].filter(Boolean).join(' · ');
  $('itLink').href = auctionUrl(item.id);
  renderPhotos(); renderBid(); renderDeal(); renderInfo(); renderClock(); renderWatch();
}

/** Watch or stop watching. Anything you've bid on stays on sliBuy's watchlist, so there's nothing to switch. */
function renderWatch() {
  const entry = watch.items.get(item?.id), on = !!entry;
  $('itWatch').hidden = !account.signedIn || !watch.loaded || !item?.pid || ended() || !!entry?.hasBid;
  $('itWatch').setAttribute('aria-pressed', String(on)); $('itWatchLabel').textContent = on ? 'Watching' : 'Watch';
  $('itWatch').title = on ? 'Take off your sliBuy watchlist' : 'Add to your sliBuy watchlist'; $('itWatch').setAttribute('aria-label', $('itWatch').title);
}

const photoList = () => details?.images?.length ? details.images : item.image ? [item.image] : [];
function renderPhotos() {
  const photos = photoList(), key = photos.join();
  if (key !== loadedPhotos) {
    loadedPhotos = key; photo = 0;
    $('itThumbs').innerHTML = photos.length < 2 ? '' : photos.map((src, index) => `<button type="button" data-photo="${index}" aria-label="Photo ${index + 1} of ${photos.length}"><img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('');
  }
  $('itPhotoOpen').hidden = !photos.length; $('itNoPhoto').hidden = !!photos.length;
  if (photos.length && $('itPhoto').getAttribute('src') !== photos[photo]) { $('itPhoto').src = photos[photo]; $('itPhoto').alt = cleanTitle(item.title); }
  $('itThumbs').querySelectorAll('button').forEach((button, index) => button.setAttribute('aria-pressed', String(index === photo)));
  updatePhotos(photos);
}

function renderClock() {
  if (!item) return;
  $('itTime').textContent = timeLeft(item.end) || (problem ? '' : 'Checking…');
  $('itTime').classList.toggle('urgent', !!item.end && Date.parse(item.end) - Date.now() < 3600000);
  if (item.end && !item.ended && Date.parse(item.end) <= Date.now() && step !== 'sending') { item.ended = true; render(); load(); }
}

/** What winning at `bid` really costs, line by line. */
function costLines(bid) {
  const costs = extraCosts({ bid, pickup: pickup(), shipping: shipping.cost ?? 0 }, RATES), known = pickup() || typeof shipping.cost === 'number';
  const lines = [['Bid', currency(bid)], [`Buyer’s premium (${Math.round(RATES.buyerPremium * 100)}%)`, currency(costs.premium)], ['Lot fee', currency(costs.lotFee)],
    pickup() ? [`Sales tax (${Math.round(RATES.pickupTax * 100)}%)`, currency(costs.tax)] : [shipping.zip ? `Shipping to ${shipping.zip}` : 'Shipping', known ? currency(costs.shipping) : shipping.loading ? 'Checking…' : 'Not known']];
  return { html: lines.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('') + `<div class="grand"><dt>${known ? 'Total' : 'Total before shipping'}</dt><dd>${currency(bid + costs.total)}</dd></div>`, total: bid + costs.total, known };
}

function renderBid() {
  const over = ended(), next = nextBid(), typed = amount(), canBid = account.signedIn && !!details?.member && details.open && !over;
  $('itPriceLabel').textContent = over ? 'Sold for' : /starting/i.test(details?.priceLabel || '') ? 'Starting price' : 'Current bid';
  $('itPrice').textContent = currency(item.price);
  $('itBids').textContent = details?.bids ? `${details.bids} ${details.bids === 1 ? 'bid' : 'bids'}` : '';
  const standing = $('itStanding');
  standing.hidden = !mine?.standing || step === 'done';
  standing.className = `it-standing ${mine?.standing === 'winning' ? 'good' : 'bad'}`;
  standing.textContent = mine?.standing === 'winning' ? over ? 'You won this one.' : `You’re winning${mine.amount > item.price ? `. Your maximum is ${currency(mine.amount)}.` : ' this auction.'}` : 'You’ve been outbid.';

  $('itPlace').disabled = $('itBack').disabled = $('closeItem').disabled = step === 'sending';
  $('itEdit').hidden = step !== 'edit' || over;
  $('itConfirm').hidden = !['confirm', 'sending'].includes(step);
  $('itOutcome').hidden = step !== 'done';
  $('itEnded').hidden = !over || step === 'done';
  $('itAmountRow').hidden = !canBid;
  $('itSignIn').hidden = account.signedIn || over || account.server !== 'ready';
  const blocked = problem || (account.signedIn && details && !details.limited && !details.open && !over ? 'sliBuy isn’t taking bids from your account on this auction.' : '');
  $('itProblem').hidden = !blocked; $('itProblem').textContent = blocked;
  $('itAmount').min = next ?? 1; $('itAmount').placeholder = next ? `${next} or more` : '';
  const basis = typed && Number.isFinite(typed) ? typed : next ?? item.price ?? 0;
  $('itAmountNote').textContent = !next ? '' : typed > next ? `sliBuy treats this as your maximum and only bids what it needs to.` : `Whole dollars, ${currency(next)} or more.`;
  $('itCostTitle').textContent = `If you win at ${currency(basis)}`;
  $('itCost').innerHTML = costLines(basis).html;
  const shipNote = $('itShipNote'), wantsNote = !pickup() && typeof shipping.cost !== 'number' && !shipping.loading;
  shipNote.hidden = !wantsNote; shipNote.textContent = account.signedIn ? shipping.reason || '' : 'Sign in to see your exact shipping cost.';
  if (step === 'confirm' || step === 'sending') renderConfirm();
}

function renderConfirm() {
  const bid = amount(), costs = costLines(bid), deal = dealFor(item, shipping, bid), notes = [];
  if (bid > nextBid()) notes.push(`${currency(bid)} is your maximum. sliBuy bids for you, only as high as it needs to.`);
  if (deal.over || deal.tone === 'bad') notes.push(deal.advice);
  if (!costs.known) notes.push('Shipping isn’t in this total.');
  notes.push('Winning is a commitment to buy. sliBuy wants payment within 3 days of the auction closing.');
  $('itConfirmTitle').textContent = `Bid ${currency(bid)} on this item?`;
  $('itConfirmCost').innerHTML = costs.html;
  $('itConfirmNotes').innerHTML = notes.map(note => `<li>${esc(note)}</li>`).join('');
  $('itPlace').textContent = step === 'sending' ? 'Sending your bid…' : `Place ${currency(bid)} bid`;
}

function renderDeal() {
  const typed = amount(), deal = dealFor(item, shipping, typed && Number.isFinite(typed) ? typed : null);
  $('itStatus').textContent = deal.status; $('itStatus').className = `rs-status ${deal.tone}`;
  $('itProfit').textContent = deal.profitText; $('itProfit').className = `rs-profit ${deal.profitTone}`;
  $('itMaxBox').classList.toggle('bad', deal.over); $('itMaxLabel').textContent = deal.topLabel; $('itMax').textContent = deal.topText;
  $('itMaxNote').textContent = deal.incomplete ? 'This listing has no MSRP, so add what you could sell it for.' : deal.topNote; $('itAdvice').textContent = deal.advice;
  $('itResale').textContent = deal.incomplete ? 'Add a selling price' : 'Change these numbers';
}

function renderInfo() {
  $('itNotes').textContent = details?.notes || (details?.limited ? 'Sign in to see the auction notes.' : details ? 'No notes on this auction.' : problem ? '' : 'Getting the details from sliBuy…');
  const ways = details ? [details.ships && 'Shipping', details.pickup && 'Local pickup'].filter(Boolean).join(' or ') : '';
  const box = details?.size || shipping.size;
  const facts = [['Condition', item.condition], ['Location', details?.location || item.location], ['How to get it', ways], ['Shipping box', box ? `${box.length} × ${box.width} × ${box.height} in, ${box.weight} lb` : ''], ['Category', item.category]].filter(([, value]) => value);
  $('itFacts').innerHTML = facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('');
  if (details && !$('itTerms').childElementCount || $('itTerms').dataset.id !== item.id) {
    $('itTerms').dataset.id = item.id;
    $('itTerms').innerHTML = (details?.terms || []).map(term => `<details><summary>${esc(term.name)}</summary>${term.lines.map(line => `<p>${esc(line)}</p>`).join('')}</details>`).join('');
  }
  $('itTermsTitle').hidden = !details?.terms?.length;
}

/* ---------- Bidding ---------- */
function fail(message) { $('itError').textContent = message; $('itError').hidden = !message; }

function review() {
  const bid = amount(), next = nextBid();
  if (bid === null || !Number.isInteger(bid)) return fail('Enter your bid in whole dollars.');
  if (bid < next) return fail(`Enter ${currency(next)} or more.`);
  fail(''); step = 'confirm'; render(); $('itConfirmTitle').focus(); $('itBid').scrollIntoView({ block: 'nearest' });
}

async function place() {
  if (step !== 'confirm') return;
  const bid = amount(), { id, pid } = item;
  step = 'sending'; clearTimeout(pollTimer); ticket++; render();
  try {
    outcome = await api('place-bid', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, pid, amount: bid }) });
  } catch (error) {
    if (['refused', 'slibuy', 'signed_out', 'origin'].includes(error.code)) { // Stopped before sliBuy was asked to bid.
      step = 'edit';
      if (error.detail?.now) accept({ ...details, ...error.detail.now });
      fail(error.code === 'signed_out' ? 'sliBuy signed you out, so the bid wasn’t placed. Sign in and try again.' : `${error.message} Your bid wasn’t placed.`);
      render(); poll(); return;
    }
    outcome = { outcome: 'unknown' }; // The connection dropped after the bid left. Don't guess.
  }
  step = 'done';
  if (typeof outcome.price === 'number') accept({ ...details, price: outcome.price, nextBid: outcome.nextBid ?? details.nextBid, bids: outcome.bids ?? details.bids, priceLabel: 'Current Price' });
  if (['winning', 'outbid', 'placed'].includes(outcome.outcome)) mine = { amount: bid, standing: outcome.outcome === 'placed' ? '' : outcome.outcome };
  if (outcome.outcome !== 'rejected') window.dispatchEvent(new Event('bid:placed'));
  renderOutcome(bid); render(); poll(); $('itOutcomeTitle').focus();
}

function renderOutcome(bid) {
  const link = (text, href = auctionUrl(item.id)) => `<a class="primary-button" href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  const again = text => `<button type="button" class="load-more" data-again>${text}</button>`, done = '<button type="button" class="primary-button" data-done>Done</button>';
  const [tone, title, text, actions] = {
    winning: ['good', `You’re the high bidder at ${currency(outcome.price)}`, bid > outcome.price ? `Your maximum is ${currency(bid)}. sliBuy only raises your bid if someone else bids.` : 'It’s yours if nobody outbids you before it closes.', done + again('Raise my maximum')],
    outbid: ['bad', `Outbid already. The bid is now ${currency(outcome.price)}`, `Someone set a higher maximum than your ${currency(bid)}. ${outcome.nextBid ? `Bid ${currency(outcome.nextBid)} or more to try again.` : ''}`, again('Bid again') + done],
    placed: ['good', `Your ${currency(bid)} bid is in`, 'sliBuy has your bid. Watch the price here to see whether it holds.', done],
    rejected: ['bad', 'sliBuy turned the bid down', outcome.message, outcome.needsCard ? link('Add a payment method on sliBuy', 'https://www.slibuy.com/dashboard/profile-settings') + again('Try again') : again('Change my bid')],
    unknown: ['mid', 'We can’t tell if your bid went through', 'It was sent, but sliBuy didn’t confirm it. Check the auction on sliBuy before you bid again.', link('Check on sliBuy') + again('Back to the auction')]
  }[outcome.outcome];
  $('itOutcome').className = `it-outcome ${tone}`;
  $('itOutcomeTitle').textContent = title; $('itOutcomeText').textContent = text; $('itOutcomeActions').innerHTML = actions;
}

$('itForm').addEventListener('submit', event => { event.preventDefault(); review(); });
$('itForm').addEventListener('input', ({ target }) => {
  if (target.name === 'itMethod') { saved.method = target.value; save(); }
  fail(''); renderBid(); renderDeal();
});
$('itPlace').addEventListener('click', place);
$('itBack').addEventListener('click', () => { step = 'edit'; render(); $('itAmount').focus(); });
$('itOutcomeActions').addEventListener('click', ({ target }) => {
  if (target.closest('[data-done]')) $('itemDialog').close();
  if (target.closest('[data-again]')) { step = 'edit'; $('itAmount').value = ''; render(); load(); if (!$('itAmountRow').hidden) $('itAmount').focus(); }
});
$('itSignIn').addEventListener('click', () => openAccount());
$('itWatch').addEventListener('click', async () => {
  const target = { ...item }, entry = watch.items.get(target.id);
  $('itWatch').disabled = true;
  try { if (entry) await removeFromWatchlist(entry); else await addToWatchlist(target); toast(entry ? 'Removed from your watchlist.' : 'Added to your watchlist.'); }
  catch (error) { if (error.code !== 'signed_out') toast(error.message); }
  $('itWatch').disabled = false; renderWatch();
});
watchEvents.addEventListener('change', () => { if ($('itemDialog').open) renderWatch(); });
$('itThumbs').addEventListener('click', event => { const button = event.target.closest('[data-photo]'); if (button) { photo = Number(button.dataset.photo); renderPhotos(); } });
$('itPhoto').addEventListener('error', () => { $('itPhotoOpen').hidden = true; $('itNoPhoto').hidden = false; });
$('itPhotoOpen').addEventListener('click', () => openPhotos(photoList(), photo, cleanTitle(item.title), index => { if (index !== photo) { photo = index; renderPhotos(); } }));
$('itResale').addEventListener('click', () => openResale({ ...item, url: auctionUrl(item.id) }));
$('resaleDialog').addEventListener('close', () => { if ($('itemDialog').open) { $('itForm').elements.itMethod.value = saved.method; render(); } });
$('closeItem').addEventListener('click', () => $('itemDialog').close());
// Don't let the window disappear while a bid is on its way.
$('itemDialog').addEventListener('cancel', event => { if (step === 'sending') event.preventDefault(); });
$('itemDialog').addEventListener('close', () => { ticket++; clearTimeout(pollTimer); clearInterval(clockTimer); });
closeOnBackdrop($('itemDialog'), () => step !== 'sending');
window.addEventListener('item:open', ({ detail }) => { if (!$('itemDialog').open || detail.id !== item?.id) openItem(detail); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && $('itemDialog').open && step === 'edit') load(); });
let wasSignedIn = account.signedIn;
accountEvents.addEventListener('change', () => {
  if (account.signedIn === wasSignedIn) return;
  wasSignedIn = account.signedIn;
  if ($('itemDialog').open && step !== 'sending') { shipping = {}; load(true); freshWatchlist(); }
});
