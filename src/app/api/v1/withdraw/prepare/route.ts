import { corsOptions, publicApiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { prepareWithdraw } from '@/lib/services/positions';
import { parseJsonBody, withdrawPrepareSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = corsOptions;

export const POST = publicApiHandler(async (request) => {
  rateLimit(request, 'withdraw-prepare', { limit: 30, windowMs: 60_000 });
  const body = await parseJsonBody(request, withdrawPrepareSchema);
  const prepared = await prepareWithdraw(body);
  return Response.json(prepared);
});
