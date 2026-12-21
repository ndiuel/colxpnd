import { corsOptions, publicApiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { preparePaymentIntent } from '@/lib/services/payments';
import { parseJsonBody, preparePaymentSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = corsOptions;

export const POST = publicApiHandler(async (request, context: { params: Promise<{ id: string }> }) => {
  rateLimit(request, 'payments-prepare', { limit: 40, windowMs: 60_000 });
  const { id } = await context.params;
  const body = await parseJsonBody(request, preparePaymentSchema);
  const prepared = await preparePaymentIntent({
    id,
    wallet: body.wallet,
    method: body.method,
    collateralAsset: body.collateralAsset,
    collateralAmount: body.collateralAmount,
  });
  return Response.json(prepared);
});
