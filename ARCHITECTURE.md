# COLXPND Architecture

COLXPND is a non-custodial checkout and borrowing layer over an existing Blend v2 pool on Stellar.
It is composed of three parts:

1. **A thin Soroban adapter contract** (`ColxpndAdapter`) that validates app-specific payment intent
   signatures, merchant registration, and order uniqueness, then executes all lending actions
   through Blend's `Pool::submit`.
2. **A single Next.js application/service** that serves the UI, the public REST API, the SDK
   backend, webhook delivery, and SQLite persistence.
3. **A typed TypeScript SDK** (`@colxpnd/sdk`) and checkout widget used by the demo store and
   external merchants.

```mermaid
flowchart LR
    subgraph User["Customer"]
      W[Stellar Wallet<br/>Stellar Wallets Kit]
      B[Browser<br/>Next.js UI / Checkout widget]
    end
    subgraph Merchant["Merchant"]
      M[Merchant backend<br/>@colxpnd/sdk]
      WH[Webhook receiver]
    end
    subgraph App["COLXPND service (single replica)"]
      API[REST API / services]
      DB[(SQLite on Railway volume)]
      ATT[Attestor key<br/>env secret]
    end
    subgraph Stellar["Stellar testnet"]
      AD[ColxpndAdapter]
      POOL[Blend v2 Pool]
      USDC[USDC SAC]
      ORCL[Blend Oracle]
    end

    B -->|payment id / unsigned tx| API
    M -->|API key| API
    API -->|HMAC key lookup| DB
    API -->|sign intent metadata| ATT
    API -->|emit signed events| WH
    W -->|sign tx| B
    B -->|signed XDR| API
    API -->|relay signed tx| AD
    API -->|single usdc transfer| USDC
    AD -->|submit requests| POOL
    POOL -->|transfer USDC| USDC
    USDC -->|borrow to merchant/user| Merchant
    POOL -->|price| ORCL
    AD -->|events| API
    USDC -->|events| API
```

---

## 1. On-chain adapter contract

Source: `contracts/colxpnd-adapter/src/lib.rs` (Soroban SDK 30.1.0).

**The adapter holds no funds and contains no lending logic, oracle, liquidation, or custody.**
Every state-changing request is encoded as a Blend v2 `Request` and executed by
`BlendPoolClient::submit(from, spender, to, requests)` in the same transaction.

### Config and storage

```rust
Config { admin: Address, pool: Address, usdc: Address, attestor: BytesN<32>, paused: bool }
```

| Storage | Key | Purpose |
|---|---|---|
| Instance | `Config` | Admin, pool, USDC SAC, attestor Ed25519 key, pause flag |
| Persistent | `Merchant(Address)` | On-chain merchant allow-list |
| Persistent | `Settled(BytesN<32>)` | Order hash already settled (replay/double-pay protection) |

TTL policy: instance and persistent entries use `extend_ttl(threshold = 200_000, extend_to =
1_000_000)` ledgers (~11.5 days threshold, ~58 days extension) on each mutating operation. This
prevents the merchant registry or settled markers from expiring silently while the app is active.
The constructor intentionally does not call `extend_ttl` (avoids a simulation trap during
deployment); the first admin mutation extends the instance TTL.

### Admin interface

All admin functions call `config.admin.require_auth()`:

- `set_merchant(merchant, allowed)` — register, override, or revoke a merchant wallet.
- `set_attestor(attestor: BytesN<32>)` — rotate the attestor public key.
- `set_paused(paused)` — pause/unpause all user operations (views still work).

### Self-serve merchant registration

`register_merchant(merchant)` lets a merchant wallet add itself to the allow-list without admin
intervention:

- requires `merchant.require_auth()`, so the merchant's own wallet must authorize the transaction;
- loads the active config first, so a paused adapter rejects registration with `Paused`;
- sets `Merchant(merchant) = true` (idempotent) and emits
  `merchant_registered` with topic `("merchant_registered", merchant)` and data `true`;
- does not affect existing merchants or settled orders. Admin `set_merchant(merchant, false)`
  still revokes any merchant, self-registered or not.

Off-chain, the developer console prepares this call as an unsigned transaction, the browser wallet
signs it, and the backend accepts it only when the transaction source is the signed-in wallet,
contains exactly one `register_merchant` adapter operation for that wallet, and succeeds with a
verified `merchant_registered` event. Until then the merchant stays `pending` and its API key is
rejected by the public API.

### User operations

| Function | Blend requests | Notes |
|---|---|---|
| `quick_borrow(user, collateral_asset, collateral_amount, borrow_amount)` | optional `SUPPLY_COLLATERAL`, `BORROW USDC` | `from = spender = to = user`; requires `user.require_auth()` |
| `borrow_and_pay(user, merchant, amount, order_id, collateral_asset, collateral_amount, expiry, nonce, signature)` | optional `SUPPLY_COLLATERAL`, `BORROW USDC` | `to = merchant`; borrowed USDC goes straight from pool to merchant |
| `repay(user, amount)` | `REPAY USDC` | requires `user.require_auth()` |
| `withdraw_collateral(user, asset, amount)` | `WITHDRAW_COLLATERAL` | requires `user.require_auth()` |
| `repay_and_withdraw(user, repay_amount, asset, withdraw_amount)` | `REPAY USDC`, `WITHDRAW_COLLATERAL` | atomic |

Request type discriminants match Blend v2: supply collateral = 2, withdraw collateral = 3,
borrow = 4, repay = 5. Inputs are validated: borrow/repay/withdraw amounts must be `> 0`; collateral
amounts must be `>= 0`; `order_id` must be 1–64 bytes; `expiry` must be strictly in the future.

### Intent signature (`borrow_and_pay`)

The merchant payment intent is signed by the attestor's Ed25519 key over the exact byte string:

```
"COLXPND_INTENT_V2|"              (18 bytes)
+ adapter_address (StrKey, 56)     // binds this deployment
+ "|" + network_id (32 bytes)      // SHA-256 of network passphrase; binds the network
+ "|" + user (56)
+ "|" + merchant (56)
+ "|" + amount (i128, 16-byte big-endian)
+ + expiry (u64, 8-byte big-endian)
+ + nonce (32 bytes)
+ "|" + order_id (bytes)
```

The off-chain mirror is in `src/lib/stellar/intent.ts` (`buildIntentMessage`) and is used by
`preparePaymentIntent`. The contract verifies the signature with
`e.crypto().ed25519_verify(&config.attestor, &message, &signature)`.

Order identity: `order_hash = SHA-256("COLXPND_ORDER_V1|" + merchant + "|" + order_id)`.

Replay and double-settlement protections:

- `(merchant, order_id)` maps to a unique `order_hash`; once settled, any second `borrow_and_pay`
  for the same pair fails with `OrderAlreadySettled` (error 6).
- **Checks-effects-interactions:** the settled marker is written *before* calling Blend `submit`.
  If the pool call reverts, the whole transaction reverts including the marker. A re-entrant pool
  could therefore never see an order as unsettled mid-flight.
- Signature binds user, merchant, amount, expiry, nonce, order id, adapter, and network; a
  signature cannot be reused across deployments, networks, users, merchants, amounts, or orders.
- Expired intents fail before signature/pool work.

### Events

| Event | Topics | Data |
|---|---|---|
| `quick_borrow` | `("quick_borrow", user)` | `(collateral_asset, collateral_amount, borrow_amount)` |
| `borrow_pay` | `("borrow_pay", user, merchant)` | `(amount, order_hash, collateral_asset, collateral_amount, expiry)` |
| `repay` | `("repay", user)` | `amount` |
| `withdraw` | `("withdraw", user)` | `(asset, amount)` |
| `repay_withdraw` | `("repay_withdraw", user)` | `(repay_amount, asset, withdraw_amount)` |
| `merchant_registered` | `("merchant_registered", merchant)` | `true` |

The backend independently verifies these events (contract id + topics + amounts) and the matching
USDC SAC `transfer` event before marking a transaction `success` or a payment `paid`.

### Error codes

| Code | Error | Meaning |
|---|---|---|
| 1 | `NotAuthorized` | Missing config / admin auth failure |
| 2 | `InvalidAmount` | Amount <= 0 (or negative collateral) |
| 3 | `MerchantNotAllowed` | Merchant not registered on-chain |
| 4 | `IntentExpired` | Expiry <= ledger timestamp |
| 5 | `InvalidSignature` | Attestor signature check failed |
| 6 | `OrderAlreadySettled` | Order hash already used |
| 7 | `Paused` | Adapter is paused |
| 8 | `InvalidOrderId` | Empty or >64-byte order id |
| 9 | `InvalidExpiry` | Reserved/invalid expiry |

### Test coverage (16 tests)

`cargo test` covers config initialization requiring constructor arguments, request construction for
quick borrow (with and without new collateral), borrow-and-pay merchant settlement and settled
marker, duplicate order rejection, merchant registry rejection, expiry rejection, amount signature
rejection, zero/negative amount rejection, self-registration, admin revocation of a self-registered
merchant, paused-adapter registration rejection, batched repay/withdraw, pause behavior, order hash
merchant binding, and intent message length/binding layout. Tests use a mock pool that records
`submit` arguments and call count, plus a real Ed25519 signing key for intent signatures.

---

## 2. Off-chain backend

Single Next.js 16 (App Router) service, Node.js 22 runtime, TypeScript, Drizzle ORM + SQLite
(`better-sqlite3`).

### Trust boundary

| Asset | Where it lives | Who controls it |
|---|---|---|
| User funds / collateral | User's Stellar account and Blend pool position | User's wallet only |
| User private key / seed | Never sent to backend; signs locally via Stellar Wallets Kit | User |
| Merchant API key | Merchant backend; only HMAC digest stored in SQLite | Merchant + server pepper |
| Attestor secret | Server environment (`INTENT_SIGNER_SECRET`) | Operator |
| Demo merchant API key | Server environment / seed | Operator |
| Webhook signing secrets | SQLite per endpoint (fallback server env) | Operator / merchant |
| Payment/order/quotes/webhook state | SQLite on Railway volume | Service |
| Developer console session token | HttpOnly cookie in browser; SHA-256 hash in SQLite | Merchant wallet owner |
| Developer sign-in challenge | SQLite (`developer_challenges`), single-use, 5-minute TTL | Service |

### Services

- `src/lib/services/payments.ts` — intent creation, wallet binding, quote+intent preparation,
  attestor signing, expiry, prepared-hash history.
- `src/lib/services/quotes.ts` — fresh Blend portfolio fetch, quote calculation, quote storage.
- `src/lib/services/positions.ts` — portfolio overview, repay/withdraw preparation with projected
  health-factor checks.
- `src/lib/services/transactions.ts` — chain result application, event verification, intent/order
  state transitions, webhook emission, refresh.
- `src/lib/services/merchants.ts` — merchant creation, API key generation/HMAC hashing, key
  rotation/revocation with audit events, developer-safe merchant views, auth.
- `src/lib/services/developer.ts` — wallet challenge issuance/verification (SEP-53 + compatible
  fallbacks), hashed developer sessions, cookie handling, same-origin checks, session views.
- `src/lib/services/developer-onboarding.ts` — prepares `register_merchant` transactions and
  validates/submits the wallet-signed registration call.
- `src/lib/services/webhooks.ts` — endpoint management, HMAC signing, SSRF-safe delivery, retries,
  and `webhook.test` events from the developer console.
- `src/lib/services/idempotency.ts` — merchant-scoped idempotency key lifecycle.

### Transaction verification pipeline

1. `parseSignedTransaction` decodes with the configured network passphrase; fee-bump transactions
   are rejected because the user wallet must remain source/fee payer/authorizer.
2. Signed transactions require at least one signature and **exactly one operation**.
3. The operation must be a single `invokeHostFunction` calling either the configured adapter
   (`quick_borrow`, `borrow_and_pay`, `repay`, `withdraw_collateral`, `repay_and_withdraw`,
   `register_merchant`) or the configured USDC SAC (`transfer`).
4. `tx.source` must equal the operation's user/from address.
5. Backup/off-chain action parsing uses the transaction envelope; the result event verification uses
   actual chain events from `getTransaction`.
6. On `SUCCESS`, `verifyActionEvents` requires the adapter event matching the operation's fields
   **and** the matching USDC SAC `transfer` (except withdraw-only). A transaction without valid
   events is stored as `unverified`, never `success`.
7. Payment intents transition only on matching chain outcomes:
   - `pending` -> `processing` on `PENDING` result if the hash was prepared for that intent;
   - `pending`/`processing` -> `failed` on `FAILED` result when the hash matches a prepared attempt
     (or, for borrow_and_pay, the order hash matches);
   - -> `paid` only on verified `SUCCESS` whose action matches the intent's amount, bound customer
     wallet, and order hash (or a prepared transfer hash for wallet-USDC transfer).
8. Order rows mirror intent settlement (`paid`/`failed`) and `payment.paid` / `payment.failed`
   webhooks are emitted once.

Accepted transaction operations are intentionally narrow: there is no generic transaction relay
and no arbitrary contract invocation through the API.

### Payment intent state machine

```
pending ──prepare (binds customerWallet, records preparedTxHash[es])──> pending
   │                                                                       │
   │ submit pending on-chain                                               │ submit failed
   ▼                                                                       ▼
processing ──verified success + intent match──> paid                  failed
   │                                                                       
   └── failed on-chain ──> failed                                          
   
pending/processing ── expiresAt passed ──> expired (stale sweep)
```

- `customerWallet` is bound atomically with a conditional update (`WHERE customer_wallet IS NULL`).
  Concurrent prepares with different wallets cannot both succeed.
- Amount is fixed in `amountRaw` at intent creation; prepare never lets the caller change it.
- All prepared transaction hashes (last 10) are recorded so retries/prepares that differ still
  verify if one of them settles on-chain.
- `orderRef` is unique per merchant (`UNIQUE(merchant_id, order_ref)`); orderId format is validated
  (`^[A-Za-z0-9._:-]+$`, max 64 chars) so it can be safely emitted on-chain.

### Backend security controls

- **Auth:** merchant API key required for payment creation/get/list, merchant profile, and webhook
  endpoints. Keys are generated with 24 random bytes (`colx_test_` on testnet, `colx_live_`
  otherwise, plus hex), stored as `HMAC-SHA256(API_SECRET, key)`, looked up by full digest, and
  compared in constant time. The prefix displayed in UI is never used for authentication. Keys
  carry `active`/`revoked` status and created/last-used/revoked timestamps; rotation replaces the
  hash immediately (old key fails), revocation disables it, and each issued/rotated/revoked key
  event is appended to `merchant_key_events`.
- **Developer console auth:** `POST /api/developer/auth/challenge` issues a random nonce message
  bound to the configured domain and wallet with a 5-minute TTL. `POST /api/developer/auth/verify`
  accepts base64/hex 64-byte Ed25519 signatures over the SEP-53 digest
  `SHA-256("Stellar Signed Message:\n" + message)`, Albedo's web-wallet digest
  `SHA-256(wallet + ":" + message)`, or fallbacks over `SHA-256(message)` / raw message for
  wallets exposing lower-level signing. Challenges are wallet-bound and single-use
  (conditional update on `used_at`), so replays fail. Success creates a 32-byte session token;
  only its SHA-256 hash is stored (`developer_sessions`), sent as an HttpOnly, SameSite=Lax,
  `Secure` (HTTPS/production) cookie for 7 days. Logout revokes the session row. Mutating console
  routes enforce `Origin` against the request origin/`APP_URL`, require the session cookie, and
  are rate limited.
- **Self-serve onboarding:** `POST /api/developer/merchant` creates a `pending` merchant bound to
  the session wallet and returns the API key/`colx_test_` secret exactly once. Registration
  prepare/submit requires the session, targets only the configured adapter, requires the signed-in
  wallet to be the transaction source and operation authorizer, and activates the merchant only
  after `processSignedTransaction` records a verified success with the `merchant_registered` event
  (storing `on_chain_registered_at` and `registration_tx_hash`). Playground payment creation is
  blocked until activation, and the public API rejects pending/revoked keys.
- **Input validation:** Zod schemas for all bodies; Stellar `G...`/`C...` address regexes; contract
  ids validated; numeric strings parsed with decimal-aware `parseUnits`; JSON body size capped at
  1 MB (Content-Length and actual bytes), demo webhook at 256 KB.
- **Rate limiting:** in-memory fixed window per `ip:scope` on every API route, keyed by right-most
  `X-Forwarded-For` (proxy appended) or `X-Real-IP`; buckets capped and swept; returns 429 with
  retry hint.
- **Idempotency:** required on payment creation; key scoped to `(merchant, scope, key)`, request
  body hashed, complete responses replayed, mismatched body -> 409, expired keys reclaimed, failed
  handlers release their key.
- **Webhooks:** HMAC-SHA256 over `"<timestamp>.<raw payload>"` in `X-Colxpnd-Signature:
  t=...,v1=...`. Endpoint URLs are validated on creation and again before each delivery. `https`
  is required; `http://localhost` is allowed only when `NODE_ENV !== 'production'`. URL credentials
  are rejected. Hostnames are DNS-resolved and checked against a deny-list of loopback, private,
  link-local/metadata (`169.254.169.254`), CGNAT, multicast, reserved, documentation, `.local`,
  `.internal`, `.localhost`, `.home.arpa`, IPv4-mapped/compatible, NAT64, 6to4, and Teredo ranges.
  The outbound `https.request` uses a custom `lookup` that validates every resolved address at
  connect time (DNS rebinding defense), does not follow redirects (3xx is a failure), uses a fresh
  connection (`agent: false`), and times out after 5 s. Error details are stored without secrets.
- **Secret handling:** `.env.local`, `.secrets/`, and data files are gitignored. Production refuses
  to boot with missing/short/placeholder `API_SECRET` or `WEBHOOK_SIGNING_SECRET` (except during
  `next build`). The backend never stores private keys; only the attestor key is configured via
  environment (it can only sign payment intent metadata, not move funds).
- **HTTP headers:** See `next.config.ts`: `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, restrictive
  `Permissions-Policy`, `X-DNS-Prefetch-Control: off`, HSTS in production, `X-Powered-By` disabled.
- **SQLite:** WAL journal mode, `foreign_keys = ON`, `busy_timeout = 5000`, `synchronous = NORMAL`,
  migrations applied at start, online backup via SQLite Backup API.
- **SSRF note:** webhook URLs only allow public HTTPS; external HTTP calls to Stellar RPC/Horizon
  and Friendbot (testnet only) use fixed configured endpoints.

### Data model (SQLite)

| Table | Key fields |
|---|---|
| `merchants` | id, name, wallet_address (unique), api_key_hash (unique), api_key_prefix, api_key_status, api_key_created_at, api_key_last_used_at, api_key_revoked_at, on_chain_registered_at, registration_tx_hash, status |
| `merchant_key_events` | id, merchant_id, event (`issued`/`rotated`/`revoked`), key_prefix, actor_wallet, created_at |
| `developer_challenges` | id, wallet_address, message, expires_at, used_at, created_at |
| `developer_sessions` | id (SHA-256 of cookie token), wallet_address, expires_at, created_at, last_seen_at, revoked_at |
| `payment_intents` | id, merchant_id, order_ref (unique per merchant), amount_raw, currency, status, customer_wallet, order_hash, tx_hash, metadata (prepared hashes), expires_at, paid_at |
| `orders` | id, merchant_id, order_ref, items_json, amount_raw, status, payment_intent_id, customer_wallet |
| `transactions` | id, hash (unique), kind, wallet, merchant_id, payment_intent_id, status, ledger, amount_raw, asset, order_ref, metadata (action + verification), created/submitted/verified timestamps |
| `borrow_quotes` | id, wallet, collateral_asset, collateral_amount_raw, borrow_amount_raw, snapshot, expires_at, used_at |
| `webhook_endpoints` | id, merchant_id, url, secret, description, active |
| `webhook_deliveries` | id, endpoint_id, merchant_id, payment_intent_id, event_id, event_type, payload, status, attempts, last_status_code, last_error |
| `idempotency_keys` | id, merchant_id, scope, key, request_hash, status, status_code, response_body, expires_at |
| `app_settings` | key, value (seeded_at, demo webhook secret) |

`src/lib/db/schema.ts` is the source of truth; migrations live in `drizzle/`.

---

## 3. Deployment topology (Railway)

```
Railway project
└── colxpnd service (1 replica, Nixpacks)
    ├── build: npm run build  (SDK tsc -> next build)
    ├── start: node scripts/migrate.mjs && next start
    ├── healthcheck: GET /api/health
    ├── env: secrets + testnet config (APP_URL = https://<domain>)
    └── volume mounted at /data
        └── /data/colxpnd.db (+ -wal, -shm)
```

- **Single replica is a requirement**, not just a default: SQLite is a local file, and the rate
  limiter is in-memory. Railway's volume must not be mounted by multiple replicas.
- `/data/colxpnd.db` via `SQLITE_PATH`. WAL is enabled per connection; migrations run before each
  start; `busy_timeout` handles brief lock contention.
- Backups: `node scripts/backup.mjs /data/backups/<timestamp>.db` is online/WAL-safe; restore with
  `node scripts/restore.mjs <backup> /data/colxpnd.db` while stopped.
- Seed is idempotent and run once after first deploy (or whenever demo config changes): creates the
  demo merchant from `DEMO_MERCHANT_*` and creates the demo webhook endpoint at
  `APP_URL/api/demo/webhook?merchant=mer_demo`, persisting the endpoint signing secret into
  `app_settings` so the demo receiver can verify HMAC signatures.
- Railway env validation: `railway.json` sets build/start commands, health check, and
  on-failure restart with bounded retries.
- **Mainnet goal:** the long-term goal is to host COLXPND on **Stellar mainnet** with real
  Circle-issued USDC and a production Blend v2 pool. The current topology, configuration, and
  verification target testnet only. A mainnet launch would require an independent adapter audit,
  mainnet pool/USDC configuration, managed attestor keys, shared state and rate limiting for
  multi-instance hosting, a background webhook retry worker, and operational/compliance readiness.

---

## 4. Security model mapping (threats -> controls)

| Threat | Control |
|---|---|
| Backend or operator steals user funds | No custody; backend never holds keys; every user action requires the user's wallet signature; contract `user.require_auth()` |
| Forged merchant payment / wrong amount | Attestor signature over user, merchant, amount, expiry, nonce, order id, adapter, network; verified on-chain; backend re-verifies intent terms |
| Replay of intent on another deployment/network | Adapter address + network id in signed message; `INTENT_DOMAIN` V2 version prefix |
| Double settlement of same order | On-chain `Settled(order_hash)` marker written before Blend call; `OrderAlreadySettled` |
| Reentrancy on settled marker | Checks-effects-interactions; revert rolls back marker |
| Merchant receives funds but backend never marks paid | Chain event verification; prepared hash history; client polling + refresh; merchant webhook |
| Mark order paid without funds moving | Requires adapter `borrow_pay` event *and* USDC `transfer` to merchant for exact amount from pool; strict single-op transactions; event contract id checks |
| Payment marked paid by unrelated tx | Action amount/wallet/orderHash must match intent; prepared hash tracking for transfer attempts |
| Customer wallet race / hijack | First prepare atomically binds customer wallet; later different wallet -> 403 |
| Malicious or leaked merchant API key prefix | Auth uses full HMAC digest lookup + timing-safe compare; keys never sent to browsers |
| Stolen/replayed console sign-in challenge | Wallet-bound single-use challenge with 5-minute TTL; consumed atomically on verify; hashed HttpOnly session cookie; logout revokes session |
| Cross-site console requests / CSRF | SameSite=Lax cookie plus same-origin `Origin` check on mutating developer routes; CORS not opened |
| Unauthorized merchant self-registration or front-running | `register_merchant` requires the merchant's own wallet signature; backend requires the signed-in wallet as transaction source/authorizer and verifies the `merchant_registered` event before activation; admin can revoke or pause |
| Leaked/abused API key after rotation | Key rotate/revoke updates hash immediately; old key rejected; key usage and lifecycle events tracked |
| SSRF via webhook URL or redirect | Public HTTPS only; extensive private/reserved IP deny-list; DNS resolved at creation and pinned at connect; no redirects; 5 s timeout |
| Webhook forgery | HMAC-SHA256 over timestamp + raw body; 5-minute timestamp window in demo receiver; constant-time compare |
| Oversized/abusive requests | 1 MB body cap, Zod validation, per-route rate limits, SQLite concurrency limits |
| API key / billing abuse via retries | Idempotency keys with request body hash, 24 h TTL, scoped per merchant |
| Insecure production secrets | Fail-closed startup check in production; dev placeholders rejected |
| XSS/clickjacking/mimetype sniffing | React escaping by default; X-Frame-Options DENY, nosniff, referrer policy, permissions policy, HSTS |
| Storage expiry resetting merchant/settlement state | TTL extension on every mutation; settled/markers persistent and extended |
| Oracle/pool manipulation | Uses Blend's oracle and pool, no custom oracle or price logic; stale prices rejected |

### Residual risks and non-goals

- **Blend protocol risk:** smart-contract bugs, governance changes, or pool pauses in Blend are
  inherited. COLXPND builds on the existing audited protocol and adds only the thin adapter above.
- **Stellar/Soroban risk:** network congestion, ledger failures, or wallet bugs are outside this
  app's control.
- **Attestor availability / key compromise:** an attacker with the attestor key could sign arbitrary
  intents, but still cannot move a user's funds without that user's own wallet signature. They could
  create valid-looking payment authorizations for other users if combined with social engineering.
  Rotate via `set_attestor` if compromised.
- **Merchant endpoint compromise:** a malicious merchant can register arbitrary public HTTPS
  endpoints; the SSRF controls prevent access to internal networks, but outbound webhook traffic
  still leaves the service with event data.
- **Rate limiting** is per-process memory; restarting clears counters, and multiple replicas would
  not share limits (single replica is required).
- **Testnet today, mainnet as the goal.** No mainnet network or real-value assets are supported by
  this deployment yet; hosting on Stellar mainnet is the intended future milestone once the audit
  and hardening items above are complete.

---

## 5. Verification evidence

- `npm run test:contracts` — 16/16 contract tests pass (WSL + Rust/Soroban), including
  self-registration, admin revocation, and paused registration rejection.
- `npm test` — 60/60 backend Vitest tests pass (amount/i128 bounds, V2 intent byte layout and
  binding, order hash, input schemas, production SSRF URL blocking, SEP-53 / Albedo digest /
  signature fallback verification, challenge replay/expiry/wrong-wallet rejection, session
  cookies/revocation, same-origin checks, key lifecycle audit events, registration transaction
  matching).
- Local developer console E2E probe passed (challenge/verify, cookie, merchant creation, signed
  `register_merchant` submission on the new adapter, playground payment, hosted checkout, signed
  webhook test/retry, key rotate/revoke/reissue, logout) and responsive audit passed across
  320-1440 px and 12 routes with zero horizontal overflow.
- `npx tsc --noEmit` — clean.
- `npm run build` — succeeds (SDK build + Next.js production build).
- Testnet transaction `162f6ce6c1cbde94cf75c080b39b0911d7995751d982a1ee88af912a2f6b0a06`
  (ledger 6366900): borrow-and-pay on the hardened adapter; verified adapter `borrow_pay` +
  USDC transfer events; intent marked paid; merchant received 5 USDC.
- Testnet transaction `e5e09d05c19779ac277214650c0322cc826916b1fee7bc3e95e6384b3fdde95f`
  (ledger 6366906): quick borrow on the hardened adapter.
- Live Railway deployment (`https://colxpnd-production.up.railway.app`): 20/20 remote production
  checks passed (health/DB, security headers, pages, live Blend positions, merchant auth, seeded
  demo merchant/webhook, SSRF blocked, body cap).
- Live `@colxpnd/sdk` end-to-end against Railway: 45/45 checks passed, including signed testnet
  Borrow & Pay `ef9ff139…` (ledger 6369329, payment `paid`, merchant +0.25 USDC, signed webhook
  delivered and retried) and direct USDC payment `5e560e16…` (ledger 6369331, payment `paid`,
  merchant +0.10 USDC).
- Live lifecycle proof through `@colxpnd/sdk` (8/8 checks): repay `0065156a…` (ledger 6369668),
  withdraw `55c1adc9…` (ledger 6369670), and atomic repay + withdraw `78326b7a…` (ledger 6369671)
  all succeeded on-chain and were recorded as `success` in transaction history.
- API security checks (production-mode server and local dev server): health, security headers,
  wallet validation, merchant auth negative tests (missing/wrong/prefix-only key accepted/rejected
  correctly), 11 SSRF URL classes blocked, public HTTPS webhook accepted and deleted, oversized
  JSON -> 413, rate limiter -> 429, insecure production secrets refused, and signed webhook
  delivery to the local demo receiver succeeded with HTTP 200 and verified HMAC.
