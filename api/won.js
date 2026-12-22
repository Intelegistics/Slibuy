/** GET /api/won?page=1: one page of the member's won auctions. */
import { slibuy, withSession } from './_lib/slibuy.js';
import { parseWon } from './_lib/parse.js';

export const GET = withSession(async (request, { jar }) => {
  const page = Math.min(500, Math.max(1, Math.trunc(Number(new URL(request.url).searchParams.get('page'))) || 1));
  return { page, ...parseWon(await slibuy(`/dashboard/mywon?type=all&page=${page}`, { request, jar, ajax: false })) };
});
