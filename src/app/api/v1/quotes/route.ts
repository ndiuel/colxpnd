import { apiHandler, corsOptions, publicApiHandler } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { createStoredQuote } from '@/lib/services/quotes';
import { parseJsonBody, quoteRequestSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const OPTIONS = corsOptions;

export const POST = publicApiHandler(async (request) => {
  rateLimit(request, 'quotes', { limit: 60, windowMs: 60_000 });
  const body = await parseJsonBody(request, quoteRequestSchema);
  const quote = await createStoredQuote(body);
  return Response.json({ quote }, { status: 201 });
});
