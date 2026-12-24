import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import {
  assertSameOrigin,
  developerSessionCookie,
  revokeDeveloperSessionFromRequest,
} from '@/lib/services/developer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = apiHandler(async (request) => {
  rateLimit(request, 'developer-auth-logout', { limit: 60, windowMs: 60_000 });
  assertSameOrigin(request);
  revokeDeveloperSessionFromRequest(request);
  const response = Response.json({ authenticated: false });
  response.headers.append('Set-Cookie', developerSessionCookie('', 0));
  return response;
});
