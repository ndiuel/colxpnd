import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import {
  assertSameOrigin,
  developerSessionView,
  requireDeveloperSession,
  requireSessionMerchant,
} from '@/lib/services/developer';
import {
  developerMerchantView,
  listMerchantKeyEvents,
  rotateMerchantApiKey,
} from '@/lib/services/merchants';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'developer-key-rotate', { limit: 12, windowMs: 60_000 });
  assertSameOrigin(request);
  const session = requireDeveloperSession(request);
  const merchant = requireSessionMerchant(session);
  const { merchant: updated, apiKey } = rotateMerchantApiKey(merchant.id, session.walletAddress);
  return Response.json({
    merchant: developerMerchantView(updated),
    apiKey,
    keyEvents: listMerchantKeyEvents(updated.id),
    session: developerSessionView(session),
    note: 'Store this API key securely. It is only shown once; the previous key has been invalidated.',
  });
});
