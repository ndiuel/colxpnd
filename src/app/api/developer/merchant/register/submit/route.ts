import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import {
  assertSameOrigin,
  requireDeveloperSession,
} from '@/lib/services/developer';
import { submitMerchantRegistration } from '@/lib/services/developer-onboarding';
import { parseJsonBody, submitTransactionSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'developer-register-submit', { limit: 20, windowMs: 60_000 });
  assertSameOrigin(request);
  const session = requireDeveloperSession(request);
  const body = await parseJsonBody(request, submitTransactionSchema);
  const result = await submitMerchantRegistration(session.walletAddress, body.signedXdr);
  return Response.json(result);
});
