import { apiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import {
  developerNetworkInfo,
  developerSessionView,
  getDeveloperSessionFromRequest,
} from '@/lib/services/developer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = apiHandler(async (request) => {
  rateLimit(request, 'developer-session', { limit: 180, windowMs: 60_000 });
  const session = getDeveloperSessionFromRequest(request);
  if (!session) {
    return Response.json({ authenticated: false, network: developerNetworkInfo() });
  }
  return Response.json(developerSessionView(session));
});
