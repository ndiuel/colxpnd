import { corsOptions, publicApiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { getPublicPaymentIntent } from '@/lib/services/payments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = corsOptions;

export const GET = publicApiHandler(async (request, context: { params: Promise<{ id: string }> }) => {
  rateLimit(request, 'payments-status', { limit: 120, windowMs: 60_000 });
  const { id } = await context.params;
  const payment = getPublicPaymentIntent(id);
  return Response.json({ payment });
});
