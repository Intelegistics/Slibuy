/**
 * POST /api/place-bid {id, pid, amount}: place one bid as the signed-in member.
 *
 * A bid is sent to sliBuy at most once and never retried. When the outcome isn't clear, this says
 * so instead of guessing, because bidding again could raise the member's own maximum.
 */
import { Refused, SignedOut, fragment, json, sameOrigin, slibuy, withSession } from './_lib/slibuy.js';
import { parseDetails, plainText, publicDetails } from './_lib/parse.js';
import { listenForBid } from './_lib/socket.js';

const DIGITS = /^\d{1,12}$/;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const whole = value => Number.isFinite(Number(value)) ? Number(value) : null;

const placeBid = withSession(async (request, { jar }) => {
  const { id, pid, amount } = await request.json().catch(() => ({}));
  if (!DIGITS.test(id) || !DIGITS.test(pid)) throw new Refused('That auction isn’t valid. Close the window and open it again.');
  if (!Number.isInteger(amount) || amount < 1 || amount > 1000000) throw new Refused('Bids are whole dollars.');
  const read = async () => parseDetails(fragment(await slibuy(`/getprodetails/${pid}/${id}/1?ajax=1&orderby=1`, { request, jar, timeout: 9000 })));

  const before = await read();
  if (!before.member) throw new SignedOut();
  const now = publicDetails(before);
  if (before.ended) throw new Refused('This auction has ended.', { now });
  if (!before.open) throw new Refused('sliBuy isn’t taking bids from your account on this auction.', { now });
  if (before.nextBid === null || before.increment === null) throw new Refused('sliBuy didn’t give a next bid for this auction. Bid on sliBuy instead.', { now });
  if (amount < before.nextBid) throw new Refused(`The bid moved. You need $${before.nextBid} or more now.`, { now });

  // The same two checks sliBuy's page runs before it lets a member confirm.
  const allowed = async path => JSON.parse(await slibuy(path, { request, jar, form: { userid: before.member }, timeout: 9000 })).legal === true;
  const [active, verified] = await Promise.all([allowed('/product/checkBidRestriction'), allowed('/product/checkBidRestriction5k')]);
  if (!active) throw new Refused('sliBuy limits new customers to 50 items until they’ve paid their first invoice.', { now });
  if (!verified) throw new Refused('sliBuy needs to verify your account before you can bid more. Email support@slibuy.com.', { now });

  const feed = listenForBid(pid, before.member);
  try {
    await feed.ready(2500);
    try {
      await slibuy('/product/confirmSlibuy', { request, jar, timeout: 9000, form: {
        id: pid, bid_increment: String(before.increment), testbid_incre: String(before.increment), next_bid: '',
        spc_startp: String(before.startPrice ?? ''), realtime_nbid: String(before.formNextBid ?? before.nextBid), wsprice: String(amount)
      } });
    } catch (error) {
      if (error instanceof SignedOut) throw error; // Sent to the login page: no bid was placed.
      // Anything else may have reached sliBuy, so keep listening for the outcome.
    }
    const message = await feed.result(5000);
    if (message?.status === 'failed') {
      const noCard = message.bpop_error === 'no_card_details';
      return { outcome: 'rejected', needsCard: noCard, message: noCard ? 'sliBuy needs a payment method on file before you can bid.' : plainText(message.error || message.bpop_bidstatus) || 'sliBuy turned the bid down.' };
    }
    if (message) {
      return {
        outcome: String(message.bpop_higher) === String(before.member) ? 'winning' : 'outbid', amount,
        price: whole(message.bpop_wprice), nextBid: whole(message.bpop_cuser_nextbid ?? message.bpop_nextbid_org), bids: whole(message.bpop_bidcount)
      };
    }
    // No word from the feed: see whether the auction page now shows the bid.
    for (const wait of [0, 1500]) {
      await pause(wait);
      const after = await read().catch(() => null);
      if (after && (after.mine > before.mine || after.standing && after.standing !== before.standing)) {
        return { outcome: after.standing || 'placed', amount, price: after.price, nextBid: after.nextBid, bids: after.bids };
      }
    }
    return { outcome: 'unknown', amount };
  } finally { feed.close(); }
});

export async function POST(request) {
  if (!sameOrigin(request)) return json({ error: 'origin', message: 'Bid from this site.' }, { status: 403 });
  return placeBid(request);
}
