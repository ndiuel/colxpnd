import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import {
  assertSameOrigin,
  requireDeveloperSession,
} from '@/lib/services/developer';
import { prepareMerchantRegistration } from '@/lib/services/developer-onboarding';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'developer-register-prepare', { limit: 20, windowMs: 60_000 });
  assertSameOrigin(request);
  const session = requireDeveloperSession(request);
  const prepared = await prepareMerchantRegistration(session.walletAddress);
  return Response.json(prepared);
});
