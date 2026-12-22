/** The resale estimate. Pure arithmetic: no page access, so it can be checked on its own. */
const cents = value => Math.round(value * 100) / 100;

// Illustrative seasonal weights, not historical marketplace measurements.
const SEASONS = {
  all: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  summer: [.25, .3, .45, .75, 1.25, 1.8, 2, 1.7, 1.05, .65, .35, .25],
  winter: [1.9, 1.7, 1.3, .7, .4, .25, .25, .35, .65, 1, 1.5, 2],
  holiday: [.25, .2, .2, .2, .2, .25, .3, .4, .7, 1.5, 2.2, 2.3]
};
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// `spots` compares items by space. `sqft` prices that space when rent is set.
export const SIZES = { small: { spots: .25, sqft: .5 }, medium: { spots: 1, sqft: 2 }, large: { spots: 3, sqft: 6 }, huge: { spots: 8, sqft: 16 } };

/** The nearest size for a box footprint in inches. */
export function sizeFor(length, width) {
  const sqft = length * width / 144;
  return sqft <= 1 ? 'small' : sqft <= 3.5 ? 'medium' : sqft <= 10 ? 'large' : 'huge';
}

/** Everything sliBuy adds to the bid. Shipping is 0 for local pickup, which is taxed instead. */
export function extraCosts({ bid, pickup, shipping }, rates) {
  const costs = { shipping: pickup ? 0 : cents(shipping || 0), tax: pickup ? cents(bid * rates.pickupTax) : 0, premium: cents(bid * rates.buyerPremium), lotFee: rates.lotFee };
  return { ...costs, total: cents(costs.shipping + costs.tax + costs.premium + costs.lotFee) };
}

/**
 * Work through each month: the chance it sells, what that brings in, and what holding it costs.
 * `target` is the profit the highest bid should still leave.
 */
export function estimate(input, rates) {
  const { bid, pickup, shipping, price, quickSale, ready, chance, season, startMonth, deadline, fee, shipOut, storage, holding, target, size } = input;
  const extras = extraCosts({ bid, pickup, shipping }, rates);
  const purchase = bid + extras.total;
  const saleNet = price * (1 - Math.min(1, fee)) - shipOut;
  let unsold = 1, soldChance = 0, saleMoney = 0, held = 0;
  const months = [];
  for (let i = 0; i < deadline; i++) {
    const month = (startMonth + i) % 12;
    const odds = Math.min(.95, Math.max(0, chance * SEASONS[season][month]));
    held += unsold; // An item that starts the month in stock is stored for the whole month.
    soldChance += unsold * odds;
    saleMoney += unsold * odds * saleNet;
    unsold *= 1 - odds;
    months.push({ month: MONTHS[month], odds });
  }
  // An item that turns out not to be fit for a normal sale is cleared after one month.
  const heldMonths = ready * held + (1 - ready) * Math.min(1, deadline);
  const sales = ready * saleMoney;
  const clearance = (ready * unsold + (1 - ready)) * quickSale;
  const storageCost = storage * heldMonths;
  const holdingCost = purchase * holding * heldMonths;
  const profit = sales + clearance - purchase - storageCost - holdingCost;
  // The premium and pickup tax grow with the bid, so solve for the bid rather than subtracting a fixed extra.
  const affordable = (sales + clearance - storageCost - target) / (1 + holding * heldMonths);
  const perDollar = 1 + rates.buyerPremium + (pickup ? rates.pickupTax : 0);
  const maxBid = (affordable - rates.lotFee - extras.shipping) / perDollar;
  const perMonth = heldMonths > 0 ? profit / heldMonths : profit;
  return {
    extras, purchase, price, months, heldMonths, sales, clearance, storageCost, holdingCost, profit, maxBid, perMonth,
    saleChance: ready * soldChance, perSpace: perMonth / SIZES[size].spots,
    monthlyReturn: purchase > 0 && heldMonths > 0 ? profit / (purchase * heldMonths) : null
  };
}
