# The Daily Find · an Intelegistics tool for sliBuy

Browse the auctions from your sliBuy scanner with live bids, check what an item could resell for, place bids, follow your sliBuy watchlist, and see everything you've won and spent. Hosted on Vercel. No packages to install and no build step.

## Put it on Vercel

1. Replace the files in your GitHub repository with the contents of this folder and commit. `index.html` and the `api` folder must sit at the top level.
2. In Vercel, choose **Add New → Project** and import the repository. Leave the framework preset on **Other** and the build settings empty.
3. Before you deploy, open **Environment Variables** and add `SESSION_SECRET`. Use any random text of 16 characters or more; `openssl rand -hex 32` makes a good one. Keep it out of the repository.
4. Deploy. Later commits to `main` deploy themselves.

If you add `SESSION_SECRET` after the first deploy, redeploy once so the site picks it up.

**Check it worked:** open the site and scroll to a few auctions. The bid label should change to **Live bid**. Then sign in, open **Resale check** on an item, and look for a shipping fee with your ZIP code.

Turn off GitHub Pages for the repository afterwards. A static copy can't reach sliBuy, so it has no live bids, sign-in or items won. Favorites and trash are saved per web address, so they start empty at the Vercel address.

## Signing in to sliBuy

- Your login goes from this site's server to sliBuy. The password isn't stored or logged.
- sliBuy's session is encrypted and kept in a cookie that scripts on the page can't read. It's sent only to this site, and nothing is stored on the server.
- You stay signed in on that browser until sliBuy ends the session or you sign out. When sliBuy ends it, the site says so and asks you to sign in again.
- Changing `SESSION_SECRET` signs everyone out.
- **A signed-in browser can place bids.** Sign out on any computer you share.
- Treat `SESSION_SECRET` like a password. Someone would need both it and the cookie from a signed-in browser to use the session elsewhere. If it leaks, change it in Vercel and redeploy.
- The server has no code to pay an invoice.

## Bidding

Click an item's name or photo to open it on the page. You get the photos, auction notes, live price, time left, what the bid would cost you in total, and the same deal notes as the resale check. Hold Ctrl or Cmd while clicking to open sliBuy in a new tab instead.

Click or tap the photo to see it full screen, then again for its actual size. Use the arrows, or swipe, for the next photo, and the **×** to close it.

sliBuy only shows auction notes to signed-in members. Signed-out visitors see the photos, live price, time left and the deal estimate.

1. Type your bid and press **Review bid**.
2. Check the total and press **Place bid**. Nothing is sent to sliBuy before this step.
3. The window shows sliBuy's answer: high bidder, outbid, or turned down with the reason.

- A bid above the next bid is your maximum. sliBuy bids for you, only as high as it needs to.
- Each bid is sent once and never retried. If sliBuy doesn't confirm it, the site says it can't tell and links to the auction. Check there before you bid again.
- sliBuy needs a payment method on file. Add it on sliBuy.
- Winning is a commitment to buy, and a bid can't be taken back here.

## Resale check

Open it from any auction card, or from **Resale check** in the menu with an auction ID or sliBuy link. It opens over the page you're on.

| Field | Where it comes from |
| --- | --- |
| Current auction bid | sliBuy, read when you open the window |
| Extra cost to get it | Shipping, or 9% tax on the bid for local pickup, plus an 18% buyer's premium and a $1 lot fee |
| What could you sell it for? | 65% of MSRP |
| If you need it gone, how much can you get? | 45% of MSRP |
| Expected Profit | Selling price − (bid + extra cost) |
| Where will you sell it? | Sets the selling fee and a starting guess for shipping to your buyer |

| Where you sell | Selling fee | Shipping to your buyer |
| --- | --- | --- |
| Facebook Marketplace, local pickup (default) | 0% | $0 |
| Facebook Marketplace, shipped | 10% | $12 |
| eBay | 13.6% | $12 |

The eBay rate is the one for most categories. Some differ, and eBay's small fixed charge per order isn't counted. Type over either number and the choice changes to "Somewhere else".

Every one of these except the extra-cost total can be typed over. Clear a field and leave it to get the automatic value back.

**Two profit numbers.** Expected Profit is what's left if the item sells at your price. "Money you could make" is lower because it also counts selling fees, shipping to your buyer, holding costs and the chance the item doesn't sell.

**Highest bid.** This shows the break-even bid. Type your own number in Expected Profit and it shows the highest bid that still reaches that profit.

**Settings** holds storage rent, square footage and the monthly cost of holding money in inventory. Storage stays out of the estimate until both rent and square footage are filled in. It's rent ÷ square footage × the space the item takes: 0.5, 2, 6 or 16 sq ft for small, medium, large and huge. When you're signed in, the size is picked from sliBuy's box measurements.

sliBuy adds 3% to invoices paid by credit card. That isn't in the estimate.

## Watchlist

**Watchlist** in the top menu shows your sliBuy watchlist: what you're watching, winning and outbid on, with the current bid and time left. Closed auctions sit at the bottom until you remove them or sliBuy drops them.

- It updates every minute while the page is open, and every 15 seconds when something is about to close.
- Press **Watch** in an item's window to add it, and the **×** in the list to remove it. Both change your real sliBuy watchlist.
- sliBuy adds anything you bid on by itself. Removing it doesn't cancel your bid.
- Favorites are separate. They stay in this browser and don't need a sign-in.

## Items won

The page opens on the last 90 days. Pick another period next to **Total spent**.

Totals come from your sliBuy invoices, so they include the premium, tax, shipping and lot fees you actually paid. The first visit reads every invoice and can take a minute or two. After that, paid invoice totals are remembered in your browser and only new ones are read. Signing out removes them.

Only paid invoices count as spent. Anything unpaid is listed separately as "still to pay".

## Live bids and the daily scan

The auction list comes from your Google Sheet, which your Apps Script scanner fills around 7 AM Central. Each card then asks sliBuy for its current bid as you scroll to it, and again every two minutes while it's on screen. Cards you haven't scrolled to still show the morning's bid, and sorting and filters use the newest bid each card has. If sliBuy doesn't answer, the scan's bid stays.

The sheet must be shared as **Anyone with the link → Viewer**. That includes hidden tabs, so keep cookies, email addresses and other private settings out of it.

## Change the numbers

Everything is in `config.js`: the sheet ID and tab names, how often bids refresh, sliBuy's fee rates, the selling fees for each place you sell, the 65% and 45% starting prices, and the 25% return that earns "Looks promising".

## Files

- `index.html`, `styles.css`: the page and its design
- `app.js`: browsing, filters, favorites, trash and live bids
- `item.js`, `photos.js`: the item window, bidding and the full-screen photo viewer
- `resale.js`, `deal.js`, `resale-math.js`: the resale window, the deal notes and the arithmetic
- `won.js`: items won and invoices
- `watchlist.js`, `watching.js`: the watchlist page, and the watchlist itself
- `account.js`: signing in and out
- `data.js`, `config.js`, `ui.js`: sheet reading, settings and shared helpers
- `api/`: the server functions Vercel runs; `api/_lib/parse.js` reads sliBuy's pages
- `assets/`: the Intelegistics logo, orbit art and fonts (Exo 2 and Inter, under the Open Font License)
- `vercel.json`, `package.json`: Vercel settings

If sliBuy redesigns its pages, `api/_lib/parse.js` is the file that needs updating. Bidding also depends on `api/place-bid.js` and `api/_lib/socket.js`, which listens for sliBuy's answer to a bid.

**Never commit browser recordings (`.har` files).** They hold names, addresses, order history and a sliBuy shipping key. `.gitignore` blocks them.

This is an independent tool, not made by sliBuy. Paying happens on sliBuy.
