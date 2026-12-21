import { sql } from 'drizzle-orm';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const started = Date.now();
  let database = 'ok';
  try {
    getDb().get(sql`select 1 as ok`);
  } catch {
    database = 'error';
  }
  const c = getConfig();
  const ok = database === 'ok';
  return Response.json(
    {
      status: ok ? 'ok' : 'degraded',
      service: 'colxpnd',
      network: c.network,
      adapterConfigured: Boolean(c.adapterAddress),
      database,
      timestamp: new Date().toISOString(),
      latencyMs: Date.now() - started,
    },
    { status: ok ? 200 : 503 },
  );
}
