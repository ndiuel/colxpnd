import { corsOptions, publicApiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { prepareRepay } from '@/lib/services/positions';
import { parseJsonBody, repayPrepareSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = corsOptions;

export const POST = publicApiHandler(async (request) => {
  rateLimit(request, 'repay-prepare', { limit: 30, windowMs: 60_000 });
  const body = await parseJsonBody(request, repayPrepareSchema);
  const prepared = await prepareRepay(body);
  return Response.json(prepared);
});
