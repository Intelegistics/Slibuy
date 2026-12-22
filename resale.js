/** The resale window: live bid in, sliBuy's costs added, estimate out. Opens over whatever page you're on. */
import { CONFIG } from './config.js';
import { msrpFromTitle } from './data.js';
import { $, closeOnBackdrop, currency, money, readStore, writeStore } from './ui.js';
import { account, accountEvents, accountReady, api, openAccount } from './account.js';
import { MONTHS, SIZES, estimate, sizeFor } from './resale-math.js';

const RATES = CONFIG.resale;
const STORE = 'daily-find:resale:v1';
const saved = { rent: '', sqft: '', holding: 1, method: 'shipping', fee: 13, deadline: '6', ...readStore(STORE, {}) };
const save = () => writeStore(STORE, saved);

// Fields that fill themselves in until you type in them.
const AUTO = { rsName: 'name', rsBid: 'bid', rsShip: 'ship', rsPrice: 'price', rsQuick: 'quick', rsGoal: 'goal', rsSize: 'size', rsAltPrice: 'alt' };
let item = null, typed = new Set(), shipping = { state: 'idle' }, live = null, lookup = 0;

const cents = value => Math.round(value * 100) / 100;
const number = id => { const value = parseFloat($(id).value); return Number.isFinite(value) ? value : null; };
const positive = id => Math.max(0, number(id) ?? 0);
const fill = (id, value) => { if (!typed.has(AUTO[id])) $(id).value = value ?? ''; };
const pickup = () => $('rsForm').elements.rsMethod.value === 'pickup';
const clock = value => new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
/** "… 20,000Pa Suction $472.49 MSRP B297" reads better without the price tag and shelf code. */
const cleanTitle = title => String(title || '').replace(/\s*\$\s*[\d,.]+\s*MSRP\b.*$/i, '').trim();

MONTHS.forEach((month, index) => $('rsStart').add(new Option(month, index)));
for (const option of $('rsSize').options) option.textContent += ` (about ${SIZES[option.value].sqft} sq ft)`;

/** Rent ÷ square footage × the item's footprint. Zero, and left out of the estimate, until both are set. */
function storagePerMonth() {
  const rent = positive('rsRent'), sqft = positive('rsSqft');
  return rent && sqft ? rent / sqft * SIZES[$('rsSize').value].sqft : 0;
}

/** Condition from the listing picks a sensible starting confidence. */
function readyFor(condition = '') {
  return /sealed/i.test(condition) ? '0.92' : /salvage|parts/i.test(condition) ? '0.25' : '0.70';
}

function reset() {
  typed = new Set();
  $('rsForm').reset();
  $('rsForm').elements.rsMethod.value = saved.method;
  $('rsStart').value = new Date().getMonth();
  $('rsFee').value = saved.fee; $('rsDeadline').value = saved.deadline;
  $('rsRent').value = saved.rent; $('rsSqft').value = saved.sqft; $('rsHolding').value = saved.holding;
  $('rsSalesDetails').open = $('rsCompare').open = false;
  if (item) $('rsReady').value = readyFor(item.condition);
  autofill();
  update();
}

/** Fill every field you haven't typed in from the auction, its shipping quote and its MSRP. */
function autofill() {
  fill('rsShip', shipping.state === 'ok' ? shipping.cost.toFixed(2) : '');
  if (!item) return;
  fill('rsName', cleanTitle(item.title));
  fill('rsBid', item.price);
  if (shipping.size) fill('rsSize', sizeFor(shipping.size.length, shipping.size.width));
  if (!item.msrp) return;
  fill('rsPrice', cents(item.msrp * RATES.sellAtMsrp).toFixed(2));
  fill('rsQuick', cents(item.msrp * RATES.clearAtMsrp).toFixed(2));
  fill('rsAltPrice', Math.round(item.msrp * RATES.sellAtMsrp * .8));
}

/** Open for an auction from the page, or with no item to look one up by ID. */
export function openResale(source = null) {
  item = source ? { ...source } : null; live = null; shipping = { state: 'idle' }; lookup++;
  $('rsLookup').hidden = !!item || account.server === 'missing';
  $('rsLookupError').hidden = true; $('rsLookupId').value = '';
  toggleSettings(false);
  reset();
  if (!$('resaleDialog').open) $('resaleDialog').showModal();
  $('rsScroll').scrollTop = 0;
  if (item) loadLive(); else if (!$('rsLookup').hidden) $('rsLookupId').focus();
}

async function loadLive() {
  const ticket = ++lookup, { id } = item;
  await accountReady;
  if (ticket !== lookup || account.server === 'missing') { update(); return; }
  live = { state: 'loading' }; update();
  try {
    const data = await api(`bid?id=${id}`);
    if (ticket !== lookup) return;
    if (data.found) {
      item = { ...item, pid: data.pid, price: data.price ?? item.price, end: data.end || item.end, condition: item.condition || data.condition, plusOnly: data.plusOnly, ships: data.ships, ended: data.ended };
      live = { state: 'ok', at: data.at, sold: data.ended };
    } else live = { state: 'gone' };
  } catch (error) { if (ticket !== lookup) return; live = { state: 'error', message: error.message }; }
  autofill(); update();
  loadShipping(ticket);
}

async function loadShipping(ticket = lookup) {
  if (!item || account.server === 'missing') return;
  if (item.ships === false) { shipping = { state: 'none', reason: 'This auction is local pickup only.' }; update(); return; }
  if (!account.signedIn) { shipping = { state: 'signin' }; autofill(); update(); return; }
  shipping = { state: 'loading' }; update();
  try {
    const data = await api(`shipping?id=${item.id}${item.pid ? `&pid=${item.pid}` : ''}`);
    if (ticket !== lookup) return;
    shipping = { ...data, state: data.cost === null ? 'none' : 'ok' };
    if (typeof data.price === 'number' && !item.ended) item.price = data.price;
  } catch (error) {
    if (ticket !== lookup) return;
    shipping = error.code === 'signed_out' ? { state: 'signin', ended: true } : { state: 'error', message: error.message };
  }
  autofill(); update();
}

const salesChance = () => positive('rsListed') > 0 ? Math.min(.95, positive('rsSold') / positive('rsListed')) : 0;
function inputs(overrides = {}) {
  return {
    bid: positive('rsBid'), pickup: pickup(), shipping: positive('rsShip'), price: positive('rsPrice'), quickSale: positive('rsQuick'),
    ready: Number($('rsReady').value), chance: $('rsUseSales').checked ? salesChance() : Number($('rsDemand').value),
    season: $('rsSeason').value, startMonth: Number($('rsStart').value), deadline: Number($('rsDeadline').value),
    fee: positive('rsFee') / 100, shipOut: positive('rsShipOut'), storage: storagePerMonth(), holding: positive('rsHolding') / 100,
    target: typed.has('goal') ? number('rsGoal') ?? 0 : 0, size: $('rsSize').value, ...overrides
  };
}

function link(text, onClick) {
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'subtle-button'; button.textContent = text; button.addEventListener('click', onClick);
  return button;
}

function renderHead() {
  $('rsTitle').textContent = item ? cleanTitle(item.title) : 'Is it worth buying?';
  $('rsPhoto').hidden = !item?.image;
  if (item?.image && $('rsPhoto').src !== item.image) $('rsPhoto').src = item.image;
  const left = item?.end ? Date.parse(item.end) - Date.now() : null;
  const hours = Math.floor(left / 3600000);
  const time = left === null ? '' : left <= 0 ? 'Ended' : hours >= 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h left` : hours ? `${hours}h ${Math.floor(left / 60000) % 60}m left` : `${Math.floor(left / 60000)}m left`;
  $('rsMeta').textContent = item ? [`#${item.id}`, time, item.plusOnly ? 'Plus members only' : '', item.condition, item.msrp ? `${currency(item.msrp)} MSRP` : ''].filter(Boolean).join(' · ') : 'Look up any sliBuy auction, or fill in the numbers yourself.';
}

function renderBidNote() {
  const next = shipping.nextBid && !live?.sold ? ` The next bid is ${currency(shipping.nextBid)}.` : '';
  const note = $('rsBidNote');
  if (typed.has('bid') && item) note.replaceChildren('Your number. ', link(`Use sliBuy’s ${currency(item.price)}`, () => { typed.delete('bid'); autofill(); update(); }));
  else note.textContent = !item ? '' : live?.state === 'loading' ? 'Checking sliBuy…'
    : live?.state === 'ok' ? live.sold ? 'This auction has ended. This is the sold price.' : `Live from sliBuy at ${clock(live.at)}.${next}`
    : live?.state === 'gone' ? 'sliBuy no longer lists this auction. This is the last bid we saw.'
    : live?.state === 'error' ? `${live.message} Showing the last scanned bid.` : 'From the last scan.';
}

function renderShipping(result) {
  const isPickup = pickup(), note = $('rsShipNote');
  $('rsShipInput').hidden = isPickup; $('rsShipZero').hidden = !isPickup;
  $('rsShipLabel').textContent = !isPickup && shipping.zip && !typed.has('ship') ? `Shipping fee (to ${shipping.zip})` : 'Shipping fee';
  $('rsTaxRow').hidden = !isPickup;
  $('rsTaxLabel').textContent = `Sales tax (${Math.round(RATES.pickupTax * 100)}% of the bid)`;
  $('rsPremiumLabel').textContent = `Buyer’s premium (${Math.round(RATES.buyerPremium * 100)}% of the bid)`;
  $('rsTax').textContent = currency(result.extras.tax); $('rsPremium').textContent = currency(result.extras.premium); $('rsLot').textContent = currency(result.extras.lotFee);
  $('rsExtra').textContent = result.extras.total.toFixed(2);
  note.replaceChildren();
  if (isPickup || typed.has('ship')) { note.hidden = isPickup || shipping.state !== 'ok'; if (!note.hidden) note.append(link(`Use sliBuy’s ${currency(shipping.cost)}`, () => { typed.delete('ship'); autofill(); update(); })); return; }
  if (shipping.state === 'loading') note.append('Getting your rate from sliBuy…');
  else if (shipping.state === 'signin') note.append(link(shipping.ended ? 'Sign in again' : 'Sign in to sliBuy', () => openAccount()), ' for your exact rate, or type an amount.');
  else if (shipping.state === 'none') note.append(shipping.reason, ' Type an amount if you know it.');
  else if (shipping.state === 'error') note.append(shipping.message, ' ', link('Try again', () => loadShipping()));
  else if (shipping.state === 'idle') note.append('Type the shipping cost.');
  note.hidden = !note.childNodes.length;
}

function update() {
  const missingShipping = !pickup() && number('rsShip') === null;
  if (!typed.has('goal')) {
    const { extras } = estimate(inputs(), RATES);
    fill('rsGoal', number('rsPrice') === null ? '' : cents(positive('rsPrice') - positive('rsBid') - extras.total).toFixed(2));
  }
  const settings = inputs(), result = estimate(settings, RATES);
  renderHead(); renderBidNote(); renderShipping(result);

  const fromMsrp = (share, field) => item && !item.msrp ? 'No MSRP on this listing, so enter your own.' : item && !typed.has(field) ? `${Math.round(share * 100)}% of the ${currency(item.msrp)} MSRP.` : '';
  $('rsPriceNote').textContent = fromMsrp(RATES.sellAtMsrp, 'price') || 'Use prices people really pay.';
  $('rsQuickNote').textContent = fromMsrp(RATES.clearAtMsrp, 'quick') || 'Cash left after a quick clearance sale.';
  const goalNote = $('rsGoalNote');
  if (typed.has('goal')) goalNote.replaceChildren('Your target. The highest bid is set to reach it. ', link('Calculate it for me', () => { typed.delete('goal'); update(); }));
  else goalNote.textContent = 'Selling price minus the bid and extra cost, if it sells at your price. Type your own target to see the highest bid that reaches it.';
  const perFoot = settings.storage / SIZES[settings.size].sqft;
  if (settings.storage) $('rsStorageNote').textContent = `Storage: ${currency(settings.storage)} a month (${SIZES[settings.size].sqft} sq ft at ${currency(perFoot)}).`;
  else $('rsStorageNote').replaceChildren('Storage isn’t counted. ', link('Add your rent and square footage', () => toggleSettings(true)));
  $('rsRentNote').textContent = settings.storage ? `Your space costs ${currency(perFoot)} per square foot each month.` : 'Storage is left out of the estimate until you enter both rent and square footage.';
  $('rsSalesNumbers').hidden = !$('rsUseSales').checked; $('rsDemand').disabled = $('rsUseSales').checked;
  $('rsSalesNote').textContent = `That’s about a ${(salesChance() * 100).toFixed(0)}% chance of selling each month.`;

  renderResult(result, settings, missingShipping, number('rsPrice') === null || number('rsBid') === null);
  if ($('rsCompare').open) renderCompare(settings);
}

function renderResult(result, settings, missingShipping, incomplete) {
  const { profit } = result, target = settings.target, hasTarget = typed.has('goal');
  missingShipping &&= profit >= 0; // Already a loss without shipping: say so instead.
  const top = Math.floor(result.maxBid + 1e-9), canBid = top >= 1; // sliBuy takes whole-dollar bids.
  const good = canBid && top >= settings.bid && profit >= (hasTarget ? target : result.purchase * RATES.promisingReturn);
  const [status, tone] = incomplete ? ['Needs a few numbers', 'mid'] : item?.ended ? ['Auction ended', 'mid'] : missingShipping ? ['Add the shipping cost', 'mid'] : good ? ['Looks promising', 'good'] : profit >= 0 ? ['Small margin / risk', 'mid'] : ['Likely not worth it', 'bad'];
  $('rsStatus').textContent = $('rsBarStatus').textContent = status;
  $('rsStatus').className = `rs-status ${tone}`; $('rsBar').dataset.tone = tone;
  const show = (id, value) => { $(id).textContent = incomplete ? '—' : value; };
  show('rsProfit', money(profit)); show('rsBarProfit', money(profit));
  $('rsProfit').className = `rs-profit ${incomplete ? '' : profit >= 0 ? 'good' : 'bad'}`;
  show('rsMax', canBid ? currency(top) : 'No safe bid'); show('rsBarMax', canBid ? currency(top) : 'None');
  $('rsMaxBox').classList.toggle('bad', !incomplete && (!canBid || top < settings.bid));
  $('rsMaxLabel').textContent = hasTarget ? 'Highest bid to reach your target' : 'Highest bid before you lose money';
  $('rsBarMaxLabel').textContent = hasTarget ? 'Highest bid' : 'Break-even bid';
  $('rsMaxNote').textContent = incomplete ? 'Enter a bid and a selling price to see this.'
    : !canBid ? 'Even a $1 bid doesn’t work with these numbers.'
    : hasTarget ? `Leaves about ${money(target)} after every cost and the risk it doesn’t sell.` : 'This is break-even, so aim lower. Type a target in Expected Profit to see the bid that reaches it.';
  $('rsDecision').textContent = incomplete ? '' : missingShipping ? 'Shipping isn’t in these numbers yet, so the real profit will be lower.'
    : item?.ended ? 'This auction is over, so use these numbers as a guide for similar items.'
    : !canBid ? 'There’s too much risk or cost here for what you could make. Pass unless you can improve the numbers.'
    : settings.bid > top ? `The current bid is ${currency(settings.bid - top)} ${hasTarget ? 'over the highest bid for your target' : 'past break-even'}. You may want to pass.`
    : good ? 'The numbers look good on paper. Check that it works and that people really pay your selling price.'
    : 'There may be a little profit, but it may not be worth the space, time and risk.';
  show('rsChance', `${(result.saleChance * 100).toFixed(0)}%`); show('rsHeld', `${result.heldMonths.toFixed(1)} mo`);
  show('rsPerMonth', money(result.perMonth)); show('rsPerSpace', money(result.perSpace));

  const months = result.months.slice(0, 12), best = Math.max(.05, ...months.map(entry => entry.odds));
  const varies = months.some(entry => entry.odds < best * .9);
  $('rsBars').replaceChildren(...months.map(({ month, odds }) => {
    const group = document.createElement('div'), value = document.createElement('span'), bar = document.createElement('i'), label = document.createElement('b');
    value.textContent = `${Math.round(odds * 100)}%`; label.textContent = month;
    bar.style.height = `${Math.max(3, Math.round(odds / best * 58))}px`; bar.classList.toggle('best', varies && odds >= best * .9);
    group.append(value, bar, label); return group;
  }));
  show('rsLineBid', money(-settings.bid)); show('rsLineExtra', money(-result.extras.total));
  show('rsLineSales', `+${currency(cents(result.sales))}`); show('rsLineClear', `+${currency(cents(result.clearance))}`);
  $('rsLineStoreRow').hidden = !settings.storage; show('rsLineStore', money(-result.storageCost)); show('rsLineHolding', money(-result.holdingCost)); show('rsLineProfit', money(profit));
  $('rsReturn').textContent = incomplete || result.monthlyReturn === null ? '' : `About ${(result.monthlyReturn * 100).toFixed(1)}% a month on the money tied up. A clearance sale is counted when it doesn’t sell in time or isn’t fit to sell normally.`;
}

function renderCompare(settings) {
  const mine = estimate(settings, RATES), other = estimate({ ...settings, price: positive('rsAltPrice'), chance: Number($('rsAltDemand').value) }, RATES);
  const card = (name, result) => {
    const box = document.createElement('div'), head = document.createElement('span'), profit = document.createElement('strong'), detail = document.createElement('small');
    head.textContent = `${name}: ${currency(result.price)}`; profit.textContent = money(result.profit);
    detail.textContent = `${(result.saleChance * 100).toFixed(0)}% chance it sells · ${result.heldMonths.toFixed(1)} months held`;
    box.append(head, profit, detail); return box;
  };
  const verdict = document.createElement('p');
  verdict.textContent = mine.profit >= other.profit ? 'Your price comes out ahead.' : 'The other price comes out ahead.';
  $('rsCompareResult').replaceChildren(verdict, card('Your price', mine), card('Other price', other));
}

function toggleSettings(open = $('rsSettings').hidden) {
  $('rsSettings').hidden = !open; $('rsSettingsButton').setAttribute('aria-expanded', String(open));
  if (open) { $('rsScroll').scrollTop = 0; $('rsRent').focus(); }
}

function summary() {
  const settings = inputs(), result = estimate(settings, RATES), top = Math.floor(result.maxBid + 1e-9);
  return [
    'RESALE CHECK', $('rsName').value || 'Unnamed item', item ? item.url || `https://www.slibuy.com/search?searchbar=${item.id}` : '',
    `Current bid: ${currency(settings.bid)}`,
    `Extra cost to get it: ${currency(result.extras.total)} (${settings.pickup ? `local pickup, ${currency(result.extras.tax)} tax` : number('rsShip') === null ? 'shipping not included' : `${currency(result.extras.shipping)} shipping`}, ${currency(result.extras.premium)} premium, ${currency(result.extras.lotFee)} lot fee)`,
    `Selling price: ${currency(settings.price)}`, `Quick clearance price: ${currency(settings.quickSale)}`,
    `Expected Profit: ${money(number('rsGoal') ?? 0)}`, `Estimated profit after fees and risk: ${money(result.profit)}`,
    `Chance it sells in ${settings.deadline} months: ${(result.saleChance * 100).toFixed(0)}%`,
    `${typed.has('goal') ? 'Highest bid to reach that profit' : 'Break-even bid'}: ${top >= 1 ? currency(top) : 'No safe bid'}`, 'Estimates from entered assumptions, not live sales data.'
  ].filter(Boolean).join('\n');
}

$('rsForm').addEventListener('submit', event => event.preventDefault());
$('rsForm').addEventListener('input', ({ target }) => {
  if (AUTO[target.id]) typed.add(AUTO[target.id]);
  if (target.name === 'rsMethod') { saved.method = target.value; save(); }
  if (target.id === 'rsFee') { saved.fee = target.value; save(); }
  if (target.id === 'rsDeadline') { saved.deadline = target.value; save(); }
  update();
});
// An emptied field fills itself back in when you leave it.
$('rsForm').addEventListener('focusout', ({ target }) => {
  if (target.value === '' && typed.delete(AUTO[target.id])) { autofill(); update(); }
});
for (const [id, key] of [['rsRent', 'rent'], ['rsSqft', 'sqft'], ['rsHolding', 'holding']]) $(id).addEventListener('input', () => { saved[key] = $(id).value; save(); update(); });
$('rsCompare').addEventListener('toggle', update);
$('rsSettingsButton').addEventListener('click', () => toggleSettings());
$('rsReset').addEventListener('click', () => { reset(); $('rsScroll').scrollTop = 0; });
$('rsPrint').addEventListener('click', () => window.print());
$('rsCopy').addEventListener('click', async () => {
  let copied = true;
  try { await navigator.clipboard.writeText(summary()); } catch { copied = false; }
  $('rsCopy').textContent = copied ? 'Copied' : 'Couldn’t copy'; setTimeout(() => { $('rsCopy').textContent = 'Copy summary'; }, 1800);
});
$('rsPhoto').addEventListener('error', () => { $('rsPhoto').hidden = true; });
$('rsBar').addEventListener('click', () => $('rsResult').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
$('closeResale').addEventListener('click', () => $('resaleDialog').close());
$('resaleDialog').addEventListener('close', () => { lookup++; });
closeOnBackdrop($('resaleDialog'));
$('rsLookup').addEventListener('submit', async event => {
  event.preventDefault();
  const text = $('rsLookupId').value.trim(), id = (/(?:searchbar|auctionid)=(\d+)/i.exec(text) || /^#?\s*(\d{4,12})$/.exec(text))?.[1];
  const fail = message => { $('rsLookupError').textContent = message; $('rsLookupError').hidden = false; };
  if (!id) return fail('Enter the number shown as “Auction Id” on sliBuy, such as 5992987.');
  $('rsLookupError').hidden = true; $('rsLookupButton').disabled = true;
  try {
    const data = await api(`bid?id=${id}`);
    if (!data.found) return fail(`sliBuy doesn’t list auction ${id}. Check the number.`);
    openResale({ ...data, msrp: msrpFromTitle(data.title), url: `https://www.slibuy.com/search?searchbar=${id}` });
  } catch (error) { fail(error.message); } finally { $('rsLookupButton').disabled = false; }
});
// Signing in or out while the window is open refreshes the shipping rate in place.
let wasSignedIn = account.signedIn;
accountEvents.addEventListener('change', () => {
  if (account.signedIn === wasSignedIn) return;
  wasSignedIn = account.signedIn;
  if ($('resaleDialog').open && item && live) loadShipping();
});
