/** "Is it a good deal?" One set of settings, one estimate and one wording, used by the resale check and the item window. */
import { CONFIG } from './config.js';
import { currency, money, readStore, writeStore } from './ui.js';
import { SIZES, estimate, sizeFor } from './resale-math.js';

export const RATES = CONFIG.resale;
const STORE = 'daily-find:resale:v1';
export const saved = { rent: '', sqft: '', holding: 1, method: 'shipping', channel: RATES.channel, customFee: '', deadline: '6', ...readStore(STORE, {}) };
if (saved.channel !== 'other' && !RATES.channels[saved.channel]) saved.channel = RATES.channel;
export const save = () => writeStore(STORE, saved);

export const cents = value => Math.round(value * 100) / 100;
/** "… 20,000Pa Suction $472.49 MSRP B297" reads better without the price tag and shelf code. */
export const cleanTitle = title => String(title || '').replace(/\s*\$\s*[\d,.]+\s*MSRP\b.*$/i, '').trim();
/** Condition from the listing picks a sensible starting confidence. */
export const readyFor = (condition = '') => /sealed/i.test(condition) ? '0.92' : /salvage|parts/i.test(condition) ? '0.25' : '0.70';
/** The marketplace's cut and the starting guess for shipping to a buyer. */
export const sellingCosts = () => saved.channel === 'other' ? { fee: Number(saved.customFee) || 0, shipOut: 12 } : RATES.channels[saved.channel];

/** Rent ÷ square footage × the item's footprint. Zero, and left out of the estimate, until both are set. */
export function storagePerMonth(size) {
  const rent = Number(saved.rent) || 0, sqft = Number(saved.sqft) || 0;
  return rent > 0 && sqft > 0 ? rent / sqft * SIZES[size].sqft : 0;
}

export function timeLeft(end) {
  if (!end) return '';
  const left = Date.parse(end) - Date.now(), minutes = Math.floor(left / 60000), hours = Math.floor(minutes / 60);
  if (left <= 0) return 'Ended';
  if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h left`;
  if (hours) return `${hours}h ${minutes % 60}m left`;
  return `${minutes}m ${Math.floor(left / 1000) % 60}s left`;
}

/** Numbers typed into the resale check for an auction, so the item window uses them too. */
const edits = new Map();
export const rememberEdits = (id, changes) => edits.set(id, changes);

/** The estimate for an auction without opening the resale check: its automatic values plus anything you changed there. */
export function dealFor(item, shipping, bid = null) {
  const typed = edits.get(item.id) || {}, size = typed.size || (shipping.size ? sizeFor(shipping.size.length, shipping.size.width) : 'medium');
  const costs = sellingCosts(), pickup = saved.method === 'pickup';
  const input = {
    price: item.msrp ? cents(item.msrp * RATES.sellAtMsrp) : 0, quickSale: item.msrp ? cents(item.msrp * RATES.clearAtMsrp) : 0,
    ready: Number(readyFor(item.condition)), chance: .2, season: 'all', startMonth: new Date().getMonth(), target: 0,
    shipping: shipping.cost ?? 0, bid: item.price ?? 0, ...typed,
    pickup, size, deadline: Number(saved.deadline), fee: costs.fee / 100, shipOut: typed.shipOut ?? costs.shipOut,
    storage: storagePerMonth(size), holding: (Number(saved.holding) || 0) / 100
  };
  if (bid !== null) input.bid = bid;
  const knowsShipping = pickup || typed.shipping !== undefined || typeof shipping.cost === 'number';
  const result = estimate(input, RATES);
  return { input, result, knowsShipping, ...verdict(result, input, { hasTarget: !!typed.hasTarget, incomplete: !input.price, missingShipping: !knowsShipping, ended: item.ended, yours: bid !== null }) };
}

/** The status, highest bid and advice for an estimate. */
export function verdict(result, input, { hasTarget = false, incomplete = false, missingShipping = false, ended = false, yours = false } = {}) {
  const { profit } = result, top = Math.floor(result.maxBid + 1e-9), canBid = top >= 1; // sliBuy takes whole-dollar bids.
  const good = canBid && top >= input.bid && profit >= (hasTarget ? input.target : result.purchase * RATES.promisingReturn);
  missingShipping &&= profit >= 0; // Already a loss without shipping: say so instead.
  const [status, tone] = incomplete ? ['Needs a few numbers', 'mid'] : ended ? ['Auction ended', 'mid'] : missingShipping ? ['Add the shipping cost', 'mid'] : good ? ['Looks promising', 'good'] : profit >= 0 ? ['Small margin / risk', 'mid'] : ['Likely not worth it', 'bad'];
  return {
    status, tone, incomplete, good, over: !incomplete && (!canBid || top < input.bid),
    profitText: incomplete ? '—' : money(profit), profitTone: incomplete ? '' : profit >= 0 ? 'good' : 'bad',
    top: canBid ? top : 0, topText: incomplete ? '—' : canBid ? currency(top) : 'No safe bid',
    topLabel: hasTarget ? 'Highest bid to reach your target' : 'Highest bid before you lose money',
    topNote: incomplete ? 'Enter a bid and a selling price to see this.'
      : !canBid ? 'Even a $1 bid doesn’t work with these numbers.'
      : hasTarget ? `Leaves about ${money(input.target)} after every cost and the risk it doesn’t sell.`
      : 'This is break-even, so aim lower. Type a target in Expected Profit to see the bid that reaches it.',
    advice: incomplete ? '' : ended ? 'This auction is over, so use these numbers as a guide for similar items.'
      : missingShipping ? 'Shipping isn’t in these numbers yet, so the real profit will be lower.'
      : !canBid ? 'There’s too much risk or cost here for what you could make. Pass unless you can improve the numbers.'
      : input.bid > top ? `${yours ? 'Your bid' : 'The current bid'} is ${currency(input.bid - top)} ${hasTarget ? 'over the highest bid for your target' : 'past break-even'}. You may want to ${yours ? 'lower it' : 'pass'}.`
      : good ? 'The numbers look good on paper. Check that it works and that people really pay your selling price.'
      : 'There may be a little profit, but it may not be worth the space, time and risk.'
  };
}
