/** Items won: every winning auction, grouped by invoice, with what was actually paid. */
import { CONFIG } from './config.js';
import { $, closeOnBackdrop, currency, dateOnly, esc, icon, pool, readStore, writeStore } from './ui.js';
import { account, accountEvents, accountReady, api, openAccount } from './account.js';
import { openItem } from './item.js';

const RATES = CONFIG.resale, PAGE = 20;
const cents = value => Math.round(value * 100) / 100;
const cacheKey = uid => `daily-find:invoices:v1:${uid}`;
const PARTS = [['bids', 'Winning bids'], ['premium', 'Buyer’s premium'], ['tax', 'Sales tax'], ['shipping', 'Shipping'], ['lotFees', 'Lot fees'], ['other', 'Card and other fees']];
const blank = () => ({ items: new Map(), invoices: {}, failed: 0, loaded: false, loading: false, stage: '', error: '', limit: PAGE, uid: '' });
let won = blank(), run = 0, scheduled = false;

/** Paid invoices don't change, so their totals (numbers only) are remembered in this browser. */
const saveInvoices = () => writeStore(cacheKey(won.uid), Object.fromEntries(Object.entries(won.invoices).filter(([, invoice]) => invoice.paid)));
const slim = invoice => ({ ...Object.fromEntries([...PARTS.map(([key]) => key), 'total'].map(key => [key, invoice[key]])), paid: /^paid|completed/i.test(invoice.status), lines: Object.fromEntries(invoice.lines.map(line => [line.id, cents(line.bid + line.premium + line.tax + line.lotFee)])) });

function groups() {
  const byInvoice = new Map();
  for (const item of won.items.values()) {
    const key = item.invoice || `open-${item.id}`;
    if (!byInvoice.has(key)) byInvoice.set(key, { key, number: item.invoice, items: [] });
    byInvoice.get(key).items.push(item);
  }
  return [...byInvoice.values()].map(group => {
    const [first] = group.items, invoice = won.invoices[group.number] || null;
    const paid = invoice ? invoice.paid : group.items.every(item => item.status === 'Paid');
    return { ...group, invoice, paid, costs: invoice || guess(group.items), date: first.paidAt || group.items.map(item => item.end || '').sort().at(-1) || '', tracking: [...new Set(group.items.map(item => item.tracking).filter(Boolean))], pickedUp: group.items.some(item => item.pickedUp) };
  }).sort((a, b) => b.date.localeCompare(a.date));
}
/** Until the invoice arrives: the bid plus sliBuy's published fees. Shipping isn't known yet. */
function guess(items) {
  const bids = items.reduce((sum, item) => sum + (item.price || 0), 0);
  const costs = { bids, premium: cents(bids * RATES.buyerPremium), tax: cents(items.reduce((sum, item) => sum + (item.pickedUp ? item.price * RATES.pickupTax : 0), 0)), shipping: 0, lotFees: items.length * RATES.lotFee, other: 0 };
  return { ...costs, total: cents(Object.values(costs).reduce((sum, value) => sum + value, 0)) };
}

async function load() {
  const ticket = ++run, uid = account.uid;
  if (won.uid !== uid) won = { ...blank(), uid, invoices: readStore(cacheKey(uid), {}) };
  const current = () => ticket === run;
  Object.assign(won, { loading: true, error: '', failed: 0, stage: 'Reading your items won from sliBuy…' }); render();
  const items = new Map();
  try {
    const add = page => { page.items.forEach(item => items.set(item.id, item)); if (current()) { won.items = new Map([...won.items, ...items]); schedule(); } };
    const first = await api('won?page=1');
    if (!current()) return;
    add(first);
    await pool(Array.from({ length: first.pages - 1 }, (_, index) => index + 2), 3, async page => { if (current()) add(await api(`won?page=${page}`)); });
    if (!current()) return;
    won.items = items; won.loaded = true;

    const missing = groups().filter(group => group.number && (!group.invoice || group.items.some(item => !(item.id in group.invoice.lines)) && !group.invoice.checked));
    let done = 0;
    await pool(missing, 3, async group => {
      if (!current()) return;
      try {
        const invoice = slim(await api(`invoice?no=${group.number}&pids=${group.items.map(item => item.pid).join(',')}`));
        invoice.checked = true;
        if (!current()) return;
        won.invoices[group.number] = invoice; saveInvoices();
      } catch (error) { if (error.code === 'signed_out') throw error; won.failed++; }
      won.stage = `Adding up invoices: ${++done} of ${missing.length}`; schedule();
    });
  } catch (error) { if (current()) won.error = error.code === 'signed_out' ? '' : error.message; }
  if (current()) { won.loading = false; won.stage = ''; render(); }
}

function schedule() { if (!scheduled) { scheduled = true; requestAnimationFrame(() => { scheduled = false; render(); }); } }

function inPeriod(date) {
  const period = $('wonPeriod').value;
  if (!period) return true;
  if (/^\d{4}$/.test(period)) return dateOnly(date).endsWith(period);
  return Date.now() - Date.parse(date) <= Number(period.slice(1)) * 86400000;
}

function itemRow(item, invoice) {
  const cost = invoice?.lines[item.id];
  const url = `https://www.slibuy.com/search?searchbar=${item.id}`;
  return `<li class="won-item"><span class="won-photo">${item.image ? `<img src="${esc(item.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : icon('box')}</span>
    <div class="won-item-text"><a data-open="${esc(item.id)}" href="${url}" aria-haspopup="dialog">${esc(item.title)}</a><p>#${esc(item.id)}${item.condition ? ` · ${esc(item.condition)}` : ''}${item.end ? ` · Won ${esc(dateOnly(item.end))}` : ''}</p></div>
    <p class="won-price"><span>Bid ${currency(item.price)}</span>${cost ? `<b>${currency(cost)}</b><small>with fees</small>` : ''}</p></li>`;
}
function groupCard(group) {
  const status = group.paid ? 'Paid' : group.items[0].status;
  const how = group.tracking.length ? group.tracking.map(code => `<a href="https://www.ups.com/track?tracknum=${esc(code)}" target="_blank" rel="noopener noreferrer">${icon('truck')} Track shipment</a>`).join('') : group.pickedUp ? `<span>${icon('pin')} Local pickup</span>` : '';
  const shipping = group.costs.shipping ? ` · ${currency(group.costs.shipping)} shipping` : '';
  return `<article class="won-invoice"><header><div><h2>${group.number ? `Invoice ${esc(group.number)}` : 'Not invoiced yet'}</h2><p><span class="won-status${group.paid ? ' paid' : ''}">${esc(status)}</span>${group.date ? `<span>${esc(dateOnly(group.date))}</span>` : ''}<span>${group.items.length} ${group.items.length === 1 ? 'item' : 'items'}</span>${how}</p></div>
    <div class="won-invoice-total"><strong>${currency(group.costs.total)}</strong><small>${group.invoice ? `Total${shipping}` : 'Estimate from bid and fees'}</small></div>
    ${group.number ? `<button class="auction-link" data-invoice="${esc(group.number)}">${icon('receipt')} View invoice</button>` : ''}</header><ul>${group.items.map(item => itemRow(item, group.invoice)).join('')}</ul></article>`;
}

function renderPeriods(all) {
  const years = [...new Set(all.map(group => dateOnly(group.date).slice(-4)).filter(Boolean))].sort().reverse();
  const options = [['', 'All time'], ['d30', 'Last 30 days'], ['d90', 'Last 90 days'], ...years.map(year => [year, year])];
  const select = $('wonPeriod'), value = select.options.length ? select.value : 'd90'; // Opens on the last 90 days.
  if (select.options.length === options.length) return;
  select.replaceChildren(...options.map(([key, label]) => new Option(label, key))); select.value = options.some(([key]) => key === value) ? value : '';
}

function empty(title = '', message = '', action = '', onClick = null) {
  $('wonEmpty').hidden = !title;
  $('wonEmptyTitle').textContent = title; $('wonEmptyMessage').textContent = message;
  $('wonEmptyAction').hidden = !action; $('wonEmptyAction').textContent = action; $('wonEmptyAction').onclick = onClick;
}

function render() {
  if ($('wonView').hidden) return;
  const has = account.signedIn && won.items.size > 0;
  for (const id of ['wonSpend', 'wonBreakdown', 'wonToolbar']) $(id).hidden = !has;
  $('wonNotice').hidden = true; $('wonMore').hidden = true;
  if (!has) {
    $('wonList').innerHTML = won.loading || account.server === 'checking' ? '<div class="skeleton won-skeleton" aria-hidden="true"></div>'.repeat(3) : '';
    if (account.server === 'checking' || won.loading) return empty();
    if (account.server === 'missing') return empty('This copy can’t reach sliBuy', 'Items won needs the Vercel version of this site, which signs in to sliBuy for you.', 'Browse auctions', () => { location.hash = '#browse'; });
    if (!account.signedIn) return empty('Sign in to see what you’ve won', 'Your won auctions and invoices come straight from your sliBuy account.', 'Sign in to sliBuy', () => openAccount());
    if (won.error) return empty('sliBuy didn’t answer', won.error, 'Try again', load);
    return empty('Nothing won yet', 'When you win an auction on sliBuy, it shows up here with its invoice.', 'Browse auctions', () => { location.hash = '#browse'; });
  }
  empty();
  const all = groups(); renderPeriods(all);
  const chosen = all.filter(group => inPeriod(group.date)), paid = chosen.filter(group => group.paid);
  const sum = (list, key) => cents(list.reduce((total, group) => total + (group.costs[key] || 0), 0));
  const count = paid.reduce((total, group) => total + group.items.length, 0), estimated = paid.filter(group => !group.invoice).length;
  const total = sum(paid, 'total'), due = chosen.filter(group => !group.paid);
  $('wonTotal').textContent = currency(total);
  $('wonSpendLabel').textContent = estimated || won.loading ? 'Total spent so far' : 'Total spent';
  $('wonTotalNote').textContent = won.loading ? won.stage : [`${count.toLocaleString()} ${count === 1 ? 'item' : 'items'} on ${paid.length.toLocaleString()} ${paid.length === 1 ? 'invoice' : 'invoices'}`, count ? `${currency(cents(total / count))} average` : '', due.length ? `${currency(sum(due, 'total'))} still to pay` : ''].filter(Boolean).join(' · ');
  $('wonBreakdown').innerHTML = PARTS.map(([key, label]) => [label, sum(paid, key), key]).filter(([, value, key]) => key !== 'other' || value).map(([label, value]) => `<div><dt>${label}</dt><dd>${currency(value)}</dd></div>`).join('');
  $('wonRefresh').disabled = won.loading; $('wonRefresh').classList.toggle('loading', won.loading);

  const problems = [];
  if (won.error) problems.push(`${won.error} The list may be incomplete.`);
  if (!won.loading && estimated) problems.push(`${estimated} ${estimated === 1 ? 'invoice' : 'invoices'} couldn’t be read, so ${estimated === 1 ? 'its total is' : 'their totals are'} estimated without shipping. Refresh to try again.`);
  $('wonNotice').hidden = !problems.length; $('wonNotice').textContent = problems.join(' ');

  const terms = $('wonSearch').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = !terms.length ? chosen : chosen.map(group => ({ ...group, items: group.items.filter(item => { const text = `${item.title} ${item.id} ${group.number}`.toLowerCase(); return terms.every(term => text.includes(term)); }) })).filter(group => group.items.length);
  $('wonList').innerHTML = shown.slice(0, won.limit).map(groupCard).join('') || '<p class="won-none">No items match. Try another search or time period.</p>';
  $('wonMore').hidden = shown.length <= won.limit;
}

/* ---------- Invoice window ---------- */
let invoiceRun = 0;
async function openInvoice(number) {
  const ticket = ++invoiceRun, group = groups().find(entry => entry.number === number);
  if (!group) return;
  $('invoiceTitle').textContent = `Invoice ${number}`;
  $('invoiceBody').innerHTML = '<p class="dialog-lead">Getting the invoice from sliBuy…</p>';
  $('invoiceDialog').showModal();
  try {
    const invoice = await api(`invoice?no=${number}&pids=${group.items.map(item => item.pid).join(',')}`);
    if (ticket !== invoiceRun) return;
    won.invoices[number] = { ...slim(invoice), checked: true }; saveInvoices(); schedule();
    const amount = value => `$${value.toFixed(2)}`;
    $('invoiceBody').innerHTML = `<p class="invoice-meta"><span class="won-status${/^paid/i.test(invoice.status) ? ' paid' : ''}">${esc(invoice.status || 'Open')}</span> ${esc(invoice.date)}</p>
      <div class="invoice-parties"><p><b>Billed to</b>${invoice.billTo.map(line => `<br>${esc(line.replace(/^\++\s*/, '').replace(/[\s,]+$/, ''))}`).join('')}</p><p><b>Seller</b><br>${esc(invoice.seller)}</p></div>
      <div class="invoice-table"><table><thead><tr><th>Item</th><th>Bid</th><th>Premium</th><th>Tax</th><th>Lot fee</th></tr></thead><tbody>${invoice.lines.map(line => `<tr><td>${esc(line.title)}<small>#${esc(line.id)}${line.retrieval ? ` · ${esc(line.retrieval)}` : ''}</small></td><td data-label="Bid">${amount(line.bid)}</td><td data-label="Premium">${amount(line.premium)}</td><td data-label="Tax">${amount(line.tax)}</td><td data-label="Lot fee">${amount(line.lotFee)}</td></tr>`).join('')}</tbody></table></div>
      <dl class="invoice-totals">${PARTS.filter(([key]) => key !== 'other' || invoice.other).map(([key, label]) => `<div><dt>${label}</dt><dd>${amount(invoice[key])}</dd></div>`).join('')}<div class="grand"><dt>Total</dt><dd>${amount(invoice.total)}</dd></div></dl>
      <div class="dialog-actions"><button class="load-more" data-print>${icon('print')} Print</button></div>`;
  } catch (error) {
    if (ticket !== invoiceRun) return;
    if (error.code === 'signed_out') { $('invoiceDialog').close(); return; }
    $('invoiceBody').innerHTML = `<p class="dialog-lead">${esc(error.message)}</p><div class="dialog-actions"><button class="primary-button" data-retry="${esc(number)}">Try again</button></div>`;
  }
}

/** Called when the page switches to Items won. */
export async function showWon() {
  render();
  await accountReady;
  if (account.signedIn && !won.loading && (!won.loaded || won.uid !== account.uid)) load(); else render();
}

$('wonList').addEventListener('click', event => {
  const open = event.target.closest('[data-open]'), item = open && won.items.get(open.dataset.open);
  if (item && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); openItem({ ...item, ended: true }); return; }
  const button = event.target.closest('[data-invoice]'); if (button) openInvoice(button.dataset.invoice);
});
$('invoiceBody').addEventListener('click', event => {
  if (event.target.closest('[data-print]')) window.print();
  const retry = event.target.closest('[data-retry]'); if (retry) { $('invoiceDialog').close(); openInvoice(retry.dataset.retry); }
});
$('closeInvoice').addEventListener('click', () => $('invoiceDialog').close());
$('invoiceDialog').addEventListener('close', () => { invoiceRun++; });
closeOnBackdrop($('invoiceDialog'));
$('wonRefresh').addEventListener('click', load);
$('wonPeriod').addEventListener('change', () => { won.limit = PAGE; render(); });
$('wonSearch').addEventListener('input', () => { won.limit = PAGE; schedule(); });
$('wonMore').addEventListener('click', () => { won.limit += PAGE; render(); });
accountEvents.addEventListener('signout', () => { if (won.uid) writeStore(cacheKey(won.uid), null); });
accountEvents.addEventListener('change', () => {
  if (!account.signedIn) { run++; won = blank(); }
  if (!$('wonView').hidden) showWon();
});
