import { loadEnv } from './load-env.mjs';
loadEnv();

async function main() {
  const { getConfig } = await import('../src/lib/config');
  const { ensureDemoMerchant, getMerchantById } = await import('../src/lib/services/merchants');
  const { getDb } = await import('../src/lib/db/client');
  const { appSettings, merchants, webhookEndpoints } = await import('../src/lib/db/schema');
  const { createWebhookEndpoint } = await import('../src/lib/services/webhooks');
  const { eq, and } = await import('drizzle-orm');

  const c = getConfig();
  const merchant = ensureDemoMerchant();
  const db = getDb();
  const now = Date.now();

  // Demo merchant self-registration metadata. The seeded demo merchant is registered
  // on the configured adapter; record the verified registration transaction when supplied.
  const demoRegistrationTx = (process.env.DEMO_MERCHANT_REGISTRATION_TX || '').trim().toLowerCase();
  if (/^[0-9a-f]{64}$/.test(demoRegistrationTx) && !merchant.onChainRegisteredAt) {
    db.update(merchants)
      .set({ status: 'active', onChainRegisteredAt: now, registrationTxHash: demoRegistrationTx, updatedAt: now })
      .where(eq(merchants.id, merchant.id))
      .run();
  }

  db.insert(appSettings)
    .values({ key: 'seeded_at', value: new Date(now).toISOString(), updatedAt: now })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: new Date(now).toISOString(), updatedAt: now } })
    .run();

  const webhookUrl = `${c.appUrl.replace(/\/$/, '')}/api/demo/webhook?merchant=${merchant.id}`;
  const existingEndpoint = db
    .select()
    .from(webhookEndpoints)
    .where(and(eq(webhookEndpoints.merchantId, merchant.id), eq(webhookEndpoints.url, webhookUrl)))
    .get();
  let demoWebhookSecret: string | null = null;
  if (!existingEndpoint) {
    const created = await createWebhookEndpoint(merchant.id, {
      url: webhookUrl,
      description: 'Demo store signed webhook receiver',
    });
    demoWebhookSecret = created.secret;
    // Persist the demo receiver secret in app_settings so the demo receiver route
    // can verify the exact signature it receives (real endpoints store secrets server-side).
    db.insert(appSettings)
      .values({ key: `demo_webhook_secret:${merchant.id}`, value: created.secret, updatedAt: now })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: created.secret, updatedAt: now },
      })
      .run();
  } else {
    const row = db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, `demo_webhook_secret:${merchant.id}`))
      .get();
    if (!row) {
      db.insert(appSettings)
        .values({ key: `demo_webhook_secret:${merchant.id}`, value: existingEndpoint.secret, updatedAt: now })
        .run();
    }
  }

  const refreshed = getMerchantById(merchant.id)!;
  console.log('[colxpnd] seed complete');
  console.log(`  merchant:   ${refreshed.name} (${refreshed.id})`);
  console.log(`  wallet:     ${refreshed.walletAddress}`);
  console.log(`  API key:    ${c.demoMerchantApiKey ? 'configured via DEMO_MERCHANT_API_KEY (hidden)' : 'missing'}`);
  console.log(`  webhook:    ${webhookUrl}`);
  if (demoWebhookSecret) console.log('  demo webhook signing secret stored in app_settings');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
