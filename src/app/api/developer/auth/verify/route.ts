import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import {
  assertSameOrigin,
  developerSessionCookie,
  developerSessionView,
  DEVELOPER_SESSION_TTL_MS,
  verifyDeveloperChallenge,
} from '@/lib/services/developer';
import { developerVerifySchema, parseJsonBody } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'developer-auth-verify', { limit: 40, windowMs: 60_000 });
  assertSameOrigin(request);
  const body = await parseJsonBody(request, developerVerifySchema);
  const { token, session } = verifyDeveloperChallenge({
    challengeId: body.challengeId,
    walletAddress: body.wallet,
    signature: body.signature,
  });
  const response = Response.json(developerSessionView(session));
  response.headers.append(
    'Set-Cookie',
    developerSessionCookie(token, DEVELOPER_SESSION_TTL_MS / 1000),
  );
  return response;
});
