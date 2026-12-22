// Public, read-only source. No API key or sign-in is needed.
export const CONFIG = {
  sheetId: '1_wqWVF2aKz6cFcCUVI-Iro7cC7zhailawJb0n_1PpMw',
  sources: [
    { sheet: 'Factory Sealed Report', label: 'Factory sealed', condition: 'Factory Sealed' },
    { sheet: 'High MSRP - Appears New', label: 'High MSRP', condition: 'Appears New' }
  ],
  rawSheet: '_scan_buffer',
  useRawBuffer: true,
  timeoutMs: 18000,
  pollIntervalMs: 5 * 60 * 1000,
  pageSize: 24,
  // How often an auction card on screen asks sliBuy for its current bid again.
  liveBidMs: 2 * 60 * 1000,
  // Resale window: what sliBuy adds to a winning bid, and the starting guesses from MSRP.
  resale: {
    buyerPremium: 0.18,
    lotFee: 1,
    pickupTax: 0.09,      // Local pickup only, on the bid.
    sellAtMsrp: 0.65,     // "What could you sell it for?"
    clearAtMsrp: 0.45,    // "If you need it gone, how much can you get?"
    promisingReturn: 0.25, // "Looks promising" needs at least this much back on the money put in.
    // Where you resell. `fee` is the marketplace's cut in percent; `shipOut` is a starting guess for shipping to your buyer.
    channels: {
      facebookLocal: { label: 'Facebook Marketplace, local pickup', fee: 0, shipOut: 0 },
      facebookShipped: { label: 'Facebook Marketplace, shipped', fee: 10, shipOut: 12 },
      ebay: { label: 'eBay', fee: 13.6, shipOut: 12 }
    },
    channel: 'facebookLocal'
  }
};
