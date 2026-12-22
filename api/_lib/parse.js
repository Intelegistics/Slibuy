/** Turn sliBuy's HTML into plain data. No dependencies; every pattern is anchored to sliBuy's own markup. */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = value => String(value ?? '')
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
  .replace(/&(\w+);/g, (whole, name) => ENTITIES[name.toLowerCase()] ?? whole);
const text = html => decode(String(html ?? '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const pick = (html, pattern) => pattern.exec(html)?.[1] ?? '';
const amount = value => {
  const number = Number(text(value).replace(/[$,\s]/g, ''));
  return text(value) !== '' && Number.isFinite(number) ? number : null;
};
const isoDate = value => { const time = Date.parse(decode(value)); return Number.isNaN(time) ? null : new Date(time).toISOString(); };
const cents = value => Math.round(value * 100) / 100;

const rows = html => html.split(/<div class="well well-bg list_view/).slice(1);

function rowBasics(row) {
  const image = decode(pick(row, /<img[^>]*?\ssrc="(https:[^"]+)"/));
  return {
    image: /\/newslibuy\/product\//.test(image) ? image.replace('/product/thumbnail/', '/product/') : '',
    title: text(pick(row, /<h3[^>]*>([\s\S]*?)<\/h3>/)),
    condition: text(pick(row, /class="pro_condition" rel="popover"[^>]*>([^<]*)/)).replace(/^undefined$/i, ''),
    location: text(pick(row, /Location:\s*<\/strong>\s*<br\s*\/?>([^<]*)/)),
    price: amount(pick(row, /Price\s*:?\s*<\/strong>\s*(?:<br\s*\/?>)?[^<]*<span[^>]*>([^<]*)/)),
    end: isoDate(pick(row, /id="tim\d+" value="([^"]*)"/))
  };
}

/** One auction from a search by auction ID, or null when sliBuy doesn't list it. */
export function parseSearch(html, id) {
  const row = rows(html).find(part => pick(part, /Auction Id:\s*<\/strong>\s*(\d+)/) === id);
  if (!row) return null;
  const basics = rowBasics(row);
  const label = text(pick(row, /<strong[^>]*>\s*(\w+ Price)\s*:?\s*<\/strong>/));
  const options = text(pick(row, /Retrieval Options:\s*<\/strong>([\s\S]*?)<\/div>/));
  return {
    id, pid: pick(row, /bidpop\('(\d+)'/), ...basics, priceLabel: label || 'Current Price',
    ended: /sold|final|winning/i.test(label) || (basics.end ? Date.parse(basics.end) <= Date.now() : false),
    plusOnly: /class="plus_auction\d+" value="1"/.test(row),
    ships: /shipping/i.test(options), pickup: /pick\s*-?\s*up/i.test(options)
  };
}

/** The auction page as a signed-in member sees it: next bid, and what sliBuy's own page sends for a rate. */
export function parseDetails(html) {
  const call = pick(html, /function popbuyergetrate\(\)\s*\{([\s\S]*?)\$\.ajax/);
  const field = name => decode(pick(call, new RegExp(`\\b${name}\\s*:\\s*'([^']*)'`)));
  const rate = { weight: field('weight'), length: field('length'), width: field('width'), height: field('height'), authship: field('authship'), fromPostalCode: field('fromPostalCode') };
  return {
    member: pick(html, /function popbuyergetrate\(\)\s*\{\s*if\('(\d*)'/),
    zip: pick(call, /&&\s*'(\d{5})[^']*'\s*!=\s*''/),
    price: amount(pick(html, /class="pric_l[^"]*cbidyn[^"]*">([^<]*)/)),
    nextBid: amount(pick(html, /id="realtime_nbid" value="([^"]*)"/)),
    bids: amount(pick(html, />\s*(\d+)\s*Bids?\s*<\/a>/)),
    rate: Number(rate.weight) > 0 && rate.authship ? rate : null,
    size: Number(rate.length) > 0 && Number(rate.width) > 0 ? { length: Number(rate.length), width: Number(rate.width), height: Number(rate.height), weight: Number(rate.weight) } : null
  };
}

/** Who is signed in, from any dashboard page. */
export function parseAccount(html) {
  return {
    uid: pick(html, /var userid\s*=\s*'(\d+)'/),
    name: decode(pick(html, /var firstname\s*=\s*'([^']*)'/)).replace(/^[^\p{L}]+/u, '').trim()
  };
}

/** One page of "Items Won". */
export function parseWon(html) {
  const items = rows(html).map(row => {
    const [, pid, id] = /bidpop\('(\d+)','(\d+)'/.exec(row) || [];
    if (!id) return null;
    const basics = rowBasics(row);
    const outcome = row.slice(row.indexOf('won-txt'));
    const status = text(pick(outcome, /^[^>]*>\s*<div[^>]*>\s*<div[^>]*>([\s\S]*?)<\/div>/));
    return {
      id, pid, ...basics,
      status: /^(paid|completed)$/i.test(status) ? 'Paid' : status || 'Open',
      invoice: pick(row, /show_invoicetobuyer\('\d+','(\d+)'/),
      paidAt: isoDate(pick(row, /id="paid_date_\d+" value="([^"]*)"/)),
      tracking: pick(row, /id="trac_num(\w+)"/),
      pickedUp: /class="wondate-clr">\s*Local Pick\s*-?\s*Up/i.test(row.replace(/<!--[\s\S]*?-->/g, ''))
    };
  }).filter(Boolean);
  const total = Number(pick(html, /<ul class="pagination" total="(\d+)"/)) || items.length;
  const pages = Math.max(1, ...[...html.matchAll(/mywon\?[^"]*?page=(\d+)/g)].map(match => Number(match[1])));
  return { items, total, pages };
}

/** sliBuy's invoice, reduced to the numbers and the billing block. */
export function parseInvoice(html) {
  const values = {};
  for (const [, label, value] of html.matchAll(/<strong>\s*<b[^>]*>([^<]+?):?\s*<\/b>\s*:?\s*<\/strong>\s*<\/div>\s*<div[^>]*>([\s\S]*?)<\/div>/g)) values[text(label).toLowerCase()] = text(value);
  const value = pattern => amount(Object.entries(values).find(([label]) => pattern.test(label))?.[1]) ?? 0;
  const cell = (row, label) => pick(row, new RegExp(`<td[^>]*data-label="\\s*${label}\\s*"[^>]*>([\\s\\S]*?)</td>`));
  const lines = html.split(/<tr\b/).slice(1).map(row => {
    const id = text(cell(row, 'Auction ID'));
    if (!/^\d+$/.test(id)) return null;
    return {
      id, title: text(cell(row, 'Title')), retrieval: text(cell(row, 'Retrieval Options')),
      bid: amount(cell(row, 'Bid Amount')) ?? 0, premium: amount(cell(row, "Buyer's Premium")) ?? 0,
      tax: amount(cell(row, 'Tax')) ?? 0, lotFee: amount(cell(row, 'Lot Fee')) ?? 0
    };
  }).filter(Boolean);
  const invoice = {
    number: values['invoice number'] || '', status: values.status || '', date: pick(html, /Date\s*:\s*(\d{1,2}\/\d{1,2}\/\d{4})/),
    bids: value(/^bid amount/), shipping: value(/^total shipping/) || value(/^shipping/), premium: value(/^buyer'?s premium/),
    tax: value(/^sales tax/), lotFees: value(/^lot fee/), total: value(/^invoice total/), lines,
    seller: text(pick(html, /Seller:<\/b>\s*<b>([\s\S]*?)<\/b>/)),
    billTo: pick(html, /Customer Info:[\s\S]*?<\/div>\s*<div>([\s\S]*?)<\/div>/).split(/<br\s*\/?>/).map(text).filter(Boolean)
  };
  // Anything on the total that isn't a listed line, such as the 3% credit card fee.
  invoice.other = cents(invoice.total - invoice.bids - invoice.shipping - invoice.premium - invoice.tax - invoice.lotFees);
  return invoice;
}

/** sliBuy asks for an invoice one item at a time. If it returns only that item, add the parts back up. */
export function combineInvoices(parts) {
  if (parts.length === 1) return parts[0];
  const lines = [...new Map(parts.flatMap(part => part.lines).map(line => [line.id, line])).values()];
  const add = key => cents(lines.reduce((sum, line) => sum + line[key], 0));
  const sum = key => cents(parts.reduce((running, part) => running + part[key], 0));
  const sameShipping = parts.every(part => part.shipping === parts[0].shipping);
  const merged = { ...parts[0], lines, bids: add('bid'), premium: add('premium'), tax: add('tax'), lotFees: add('lotFee'), shipping: sameShipping ? parts[0].shipping : sum('shipping'), other: sum('other') };
  merged.total = cents(merged.bids + merged.premium + merged.tax + merged.lotFees + merged.shipping + merged.other);
  return merged;
}
