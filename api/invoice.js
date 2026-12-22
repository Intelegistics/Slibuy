/** GET /api/invoice?no=1218324&pids=4063495,...: one invoice. `pids` are the won items on it. */
import { SliBuyError, fragment, slibuy, withSession } from './_lib/slibuy.js';
import { combineInvoices, parseInvoice } from './_lib/parse.js';

export const GET = withSession(async (request, { jar }) => {
  const query = new URL(request.url).searchParams;
  const number = query.get('no') || '';
  const pids = (query.get('pids') || '').split(',').filter(pid => /^\d{1,12}$/.test(pid)).slice(0, 60);
  if (!/^\d{1,12}$/.test(number) || !pids.length) throw new SliBuyError('That invoice number isn’t valid.');
  const load = async pid => {
    const invoice = parseInvoice(fragment(await slibuy(`/admincp/frontend_getmultipleprint_lists?cins=${number}&pid=${pid}`, { request, jar, method: 'POST' })));
    if (!invoice.lines.length || invoice.number !== number) throw new SliBuyError(`sliBuy didn’t return invoice ${number}.`);
    return invoice;
  };
  const parts = [await load(pids[0])];
  const seen = new Set(parts[0].lines.map(line => line.id));
  for (const pid of pids.slice(1)) {
    if (seen.size >= pids.length) break;
    const part = await load(pid);
    if (part.lines.every(line => seen.has(line.id))) break; // sliBuy already returned the whole invoice.
    part.lines.forEach(line => seen.add(line.id));
    parts.push(part);
  }
  return combineInvoices(parts);
});
