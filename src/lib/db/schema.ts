import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

/**
 * All timestamps are UTC milliseconds since the Unix epoch.
 * Big token amounts are stored as decimal strings (base units) so they port to
 * PostgreSQL NUMERIC without precision loss.
 */

export const merchants = sqliteTable(
  'merchants',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    walletAddress: text('wallet_address').notNull(),
    apiKeyHash: text('api_key_hash').notNull(),
    apiKeyPrefix: text('api_key_prefix').notNull(),
    apiKeyStatus: text('api_key_status').notNull().default('active'),
    apiKeyCreatedAt: integer('api_key_created_at'),
    apiKeyLastUsedAt: integer('api_key_last_used_at'),
    apiKeyRevokedAt: integer('api_key_revoked_at'),
    onChainRegisteredAt: integer('on_chain_registered_at'),
    registrationTxHash: text('registration_tx_hash'),
    status: text('status').notNull().default('active'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('merchants_wallet_unique').on(t.walletAddress),
    uniqueIndex('merchants_api_key_prefix_unique').on(t.apiKeyPrefix),
  ],
);

export const developerChallenges = sqliteTable(
  'developer_challenges',
  {
    id: text('id').primaryKey(),
    walletAddress: text('wallet_address').notNull(),
    message: text('message').notNull(),
    expiresAt: integer('expires_at').notNull(),
    usedAt: integer('used_at'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    index('developer_challenges_wallet_idx').on(t.walletAddress),
    index('developer_challenges_expires_idx').on(t.expiresAt),
  ],
);

export const developerSessions = sqliteTable(
  'developer_sessions',
  {
    /** SHA-256 of the opaque cookie token (the raw token is never stored). */
    id: text('id').primaryKey(),
    walletAddress: text('wallet_address').notNull(),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
    lastSeenAt: integer('last_seen_at').notNull(),
    revokedAt: integer('revoked_at'),
  },
  (t) => [
    index('developer_sessions_wallet_idx').on(t.walletAddress),
    index('developer_sessions_expires_idx').on(t.expiresAt),
  ],
);

export const merchantKeyEvents = sqliteTable(
  'merchant_key_events',
  {
    id: text('id').primaryKey(),
    merchantId: text('merchant_id')
      .notNull()
      .references(() => merchants.id, { onDelete: 'cascade' }),
    event: text('event').notNull(),
    keyPrefix: text('key_prefix').notNull(),
    actorWallet: text('actor_wallet'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('merchant_key_events_merchant_idx').on(t.merchantId, t.createdAt)],
);

export const borrowQuotes = sqliteTable(
  'borrow_quotes',
  {
    id: text('id').primaryKey(),
    wallet: text('wallet').notNull(),
    collateralAsset: text('collateral_asset').notNull(),
    collateralAmountRaw: text('collateral_amount_raw').notNull(),
    borrowAmountRaw: text('borrow_amount_raw').notNull(),
    snapshot: text('snapshot').notNull(),
    expiresAt: integer('expires_at').notNull(),
    usedAt: integer('used_at'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('borrow_quotes_wallet_idx').on(t.wallet), index('borrow_quotes_expires_idx').on(t.expiresAt)],
);

export const orders = sqliteTable(
  'orders',
  {
    id: text('id').primaryKey(),
    merchantId: text('merchant_id')
      .notNull()
      .references(() => merchants.id),
    orderRef: text('order_ref').notNull(),
    itemsJson: text('items_json').notNull(),
    amountRaw: text('amount_raw').notNull(),
    currency: text('currency').notNull().default('USDC'),
    status: text('status').notNull().default('pending'),
    paymentIntentId: text('payment_intent_id'),
    customerWallet: text('customer_wallet'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('orders_merchant_ref_unique').on(t.merchantId, t.orderRef),
    index('orders_status_idx').on(t.status),
  ],
);

export const paymentIntents = sqliteTable(
  'payment_intents',
  {
    id: text('id').primaryKey(),
    merchantId: text('merchant_id')
      .notNull()
      .references(() => merchants.id),
    orderRef: text('order_ref').notNull(),
    amountRaw: text('amount_raw').notNull(),
    currency: text('currency').notNull().default('USDC'),
    description: text('description'),
    status: text('status').notNull().default('pending'),
    customerWallet: text('customer_wallet'),
    orderHash: text('order_hash'),
    txHash: text('tx_hash'),
    failureReason: text('failure_reason'),
    metadata: text('metadata'),
    expiresAt: integer('expires_at').notNull(),
    paidAt: integer('paid_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('payment_intents_merchant_order_unique').on(t.merchantId, t.orderRef),
    index('payment_intents_status_idx').on(t.status),
    index('payment_intents_tx_idx').on(t.txHash),
  ],
);

export const transactions = sqliteTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    hash: text('hash').notNull(),
    kind: text('kind').notNull(),
    wallet: text('wallet').notNull(),
    merchantId: text('merchant_id'),
    paymentIntentId: text('payment_intent_id'),
    status: text('status').notNull(),
    ledger: integer('ledger'),
    amountRaw: text('amount_raw'),
    asset: text('asset'),
    orderRef: text('order_ref'),
    error: text('error'),
    metadata: text('metadata'),
    createdAt: integer('created_at').notNull(),
    submittedAt: integer('submitted_at'),
    verifiedAt: integer('verified_at'),
  },
  (t) => [
    uniqueIndex('transactions_hash_unique').on(t.hash),
    index('transactions_wallet_idx').on(t.wallet),
    index('transactions_created_idx').on(t.createdAt),
  ],
);

export const webhookEndpoints = sqliteTable(
  'webhook_endpoints',
  {
    id: text('id').primaryKey(),
    merchantId: text('merchant_id')
      .notNull()
      .references(() => merchants.id),
    url: text('url').notNull(),
    secret: text('secret').notNull(),
    description: text('description'),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [index('webhook_endpoints_merchant_idx').on(t.merchantId)],
);

export const webhookDeliveries = sqliteTable(
  'webhook_deliveries',
  {
    id: text('id').primaryKey(),
    endpointId: text('endpoint_id')
      .notNull()
      .references(() => webhookEndpoints.id, { onDelete: 'cascade' }),
    merchantId: text('merchant_id').notNull(),
    paymentIntentId: text('payment_intent_id'),
    eventId: text('event_id').notNull(),
    eventType: text('event_type').notNull(),
    payload: text('payload').notNull(),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastStatusCode: integer('last_status_code'),
    lastError: text('last_error'),
    createdAt: integer('created_at').notNull(),
    deliveredAt: integer('delivered_at'),
  },
  (t) => [
    uniqueIndex('webhook_deliveries_event_endpoint_unique').on(t.eventId, t.endpointId),
    index('webhook_deliveries_merchant_idx').on(t.merchantId),
  ],
);

export const idempotencyKeys = sqliteTable(
  'idempotency_keys',
  {
    id: text('id').primaryKey(),
    merchantId: text('merchant_id').notNull(),
    scope: text('scope').notNull(),
    key: text('key').notNull(),
    requestHash: text('request_hash').notNull(),
    status: text('status').notNull().default('in_progress'),
    statusCode: integer('status_code'),
    responseBody: text('response_body'),
    resourceId: text('resource_id'),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
  },
  (t) => [
    uniqueIndex('idempotency_unique').on(t.merchantId, t.scope, t.key),
    index('idempotency_expires_idx').on(t.expiresAt),
  ],
);

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export type Merchant = typeof merchants.$inferSelect;
export type PaymentIntent = typeof paymentIntents.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type TransactionRecord = typeof transactions.$inferSelect;
export type BorrowQuoteRecord = typeof borrowQuotes.$inferSelect;
export type WebhookEndpoint = typeof webhookEndpoints.$inferSelect;
export type WebhookDelivery = typeof webhookDeliveries.$inferSelect;
export type DeveloperChallenge = typeof developerChallenges.$inferSelect;
export type DeveloperSession = typeof developerSessions.$inferSelect;
export type MerchantKeyEvent = typeof merchantKeyEvents.$inferSelect;

// Keep drizzle's sql import tree-shakeable if unused in future edits.
void sql;
