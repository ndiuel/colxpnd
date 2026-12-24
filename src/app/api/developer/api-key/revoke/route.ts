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
  revokeMerchantApiKey,
} from '@/lib/services/merchants';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'developer-key-revoke', { limit: 20, windowMs: 60_000 });
  assertSameOrigin(request);
  const session = requireDeveloperSession(request);
  const merchant = requireSessionMerchant(session);
  const updated = revokeMerchantApiKey(merchant.id, session.walletAddress);
  return Response.json({
    merchant: developerMerchantView(updated),
    keyEvents: listMerchantKeyEvents(updated.id),
    session: developerSessionView(session),
    note: 'The API key is revoked. Issue a new key before calling merchant API routes again.',
  });
});
