import { corsOptions, publicApiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { refreshTransaction } from '@/lib/services/transactions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = corsOptions;

export const GET = publicApiHandler(async (request, context: { params: Promise<{ hash: string }> }) => {
  rateLimit(request, 'transactions-refresh', { limit: 120, windowMs: 60_000 });
  const { hash } = await context.params;
  const result = await refreshTransaction(hash);
  return Response.json(result);
});
