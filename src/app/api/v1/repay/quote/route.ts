import { corsOptions, publicApiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { quoteRepay } from '@/lib/services/positions';
import { parseJsonBody, repayQuoteSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = corsOptions;

export const POST = publicApiHandler(async (request) => {
  rateLimit(request, 'repay-quote', { limit: 60, windowMs: 60_000 });
  const body = await parseJsonBody(request, repayQuoteSchema);
  const quote = await quoteRepay(body);
  return Response.json(quote);
});
