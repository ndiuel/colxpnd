import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { assertSameOrigin, createDeveloperChallenge } from '@/lib/services/developer';
import { developerChallengeSchema, parseJsonBody } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'developer-auth-challenge', { limit: 30, windowMs: 60_000 });
  assertSameOrigin(request);
  const body = await parseJsonBody(request, developerChallengeSchema);
  const challenge = createDeveloperChallenge(body.wallet);
  return Response.json({ challenge });
});
