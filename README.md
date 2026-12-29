# COLXPND — Hold More. Do More.

**Borrow USDC against your Blend collateral and pay merchants atomically on Stellar testnet.**

COLXPND is a non-custodial fintech app built on existing Stellar infrastructure. It does not
recreate lending, stablecoins, DEXs, oracles, liquidations, or custody. Instead, a thin Soroban
adapter composes the live **Blend v2 TestnetV2 pool** with Stellar's **USDC Stellar Asset Contract**
so a user can:

1. **Quick Borrow** — supply eligible collateral and borrow USDC in one atomic Blend `submit`.
2. **Borrow & Pay** — borrow USDC and send it directly from the Blend pool to a registered merchant
   in one atomic transaction, verified on-chain before an order is marked paid.
3. **Checkout** — pay a merchant with borrowed USDC or with USDC already in the wallet.
4. **Repay / Withdraw** — repay & withdraw in one atomic transaction (default), with principal vs accrued interest displayed and withdrawable collateral recalculated from the post-repayment debt and health threshold.
5. **Merchant tools** — payment intents with hosted payment links (`/pay/:paymentId`), signed webhooks, deliveries, retry, and a dashboard.
6. **Developer surface** — public REST API, `@colxpnd/sdk`, docs, a reusable checkout widget, live API usage shown in the demo store checkout, and a self-serve developer console (`/developer`) where a merchant signs in with their wallet, creates an account, registers on-chain from their own wallet, and manages API keys, payments, and webhooks.

COLXPND never holds user funds and never stores private keys or seed phrases. Every state-changing
action is prepared as an unsigned Soroban transaction by the backend and signed by the user's own
wallet through Stellar Wallets Kit.

> **Testnet today, mainnet next.** The deployed contracts and demo store currently run on Stellar
> testnet with Blend test USDC. The goal is to eventually host COLXPND on **Stellar mainnet** with
> real USDC and a production Blend v2 pool; nothing in this repository is deployed to mainnet yet.

## Who it is for

- **Stellar borrowers and shoppers** who hold Blend collateral and want USDC liquidity or to pay
  at checkout without selling their collateral.
- **Merchants** who want hosted checkout links, on-chain-verified payments, and HMAC-signed
  webhooks without running their own lending stack.
- **Developers** building on Stellar who want a typed REST API, `@colxpnd/sdk`, a reusable
  checkout widget, and a self-serve developer console.

## How to run

**Fastest check:** open the live testnet deployment at
[colxpnd-production.up.railway.app](https://colxpnd-production.up.railway.app). It is seeded and
ready for **Albedo** (web wallet, no extension required) or any Stellar Wallets Kit wallet on
Testnet.

**Run locally from a fresh clone** (Node.js >= 22.12 and npm; Windows, Linux, or macOS):

```bash
npm install
npm run demo
```

Dependencies ship prebuilt native binaries and the repo `.npmrc` skips dependency install
scripts, so `npm install` does not require a C++ toolchain. `npm run demo` is the one command
that starts the local demo. It:

1. creates a gitignored `.env.local` from `.env.example` if needed, filling random local
   development values for `API_SECRET`, `WEBHOOK_SIGNING_SECRET`, and `DEMO_MERCHANT_API_KEY`
   (no secret is committed);
2. applies SQLite migrations and seeds the demo merchant and demo webhook receiver;
3. builds the SDK and starts Next.js at http://localhost:3000.

Environment variables for local runs (no real secrets are needed):

- `STELLAR_NETWORK=testnet`, the Soroban/Horizon URLs, Blend TestnetV2 pool, USDC SAC, and the
  deployed testnet adapter are pre-filled in `.env.example`.
- `API_SECRET`, `WEBHOOK_SIGNING_SECRET`, and `DEMO_MERCHANT_API_KEY` are generated locally by
  `npm run demo`; `DEMO_MERCHANT_WALLET` defaults to the demo merchant wallet and
  `DEMO_MERCHANT_REGISTRATION_TX` records its verified on-chain registration.
- `INTENT_SIGNER_SECRET` stays blank by default. The deployed adapter only accepts Borrow & Pay
  intents signed by its configured attestor, and that secret is intentionally not committed.
  A local clone can exercise the UI, wallet connection, Quick Borrow/Repay/Withdraw, direct USDC
  checkout, SDK, and developer console; for the full attestor-signed Borrow & Pay flow use the
  live deployment or deploy your own adapter and attestor key (see
  [`contracts/README.md`](./contracts/README.md)).
- Full list and purposes: [Environment variables](#environment-variables).

Open http://localhost:3000, click **Connect wallet**, and choose **Albedo** or another supported
Testnet wallet. Manual path if you prefer: `npm install`, copy `.env.example` to `.env.local`,
then run `npm run db:migrate && npm run seed && npm run dev`.

## Live testnet deployment (Railway)

- **App:** https://colxpnd-production.up.railway.app
- **Health check:** https://colxpnd-production.up.railway.app/api/health
- **Demo store:** https://colxpnd-production.up.railway.app/store
- **Merchant dashboard:** https://colxpnd-production.up.railway.app/merchant
- **Developer docs:** https://colxpnd-production.up.railway.app/developers
- **Developer console:** https://colxpnd-production.up.railway.app/developer
- **SDK release:** https://github.com/ndiuel/colxpnd/releases/tag/sdk-v1.0.0

Railway runs one replica with a persistent volume mounted at `/data` and
`SQLITE_PATH=/data/colxpnd.db`. Migrations run on start and the idempotent seed has been run, so
the demo merchant (`mer_demo`) and its HTTPS webhook endpoint are already provisioned.

## Roadmap: mainnet goal

COLXPND is intentionally deployed on Stellar testnet today so every flow can be demonstrated with
free test assets. The goal is to eventually host COLXPND on **Stellar mainnet** — settling in
Circle-issued USDC against a production Blend v2 pool — after the remaining hardening work:

- independent audit of the `ColxpndAdapter` contract and a mainnet deployment rehearsal
- mainnet Blend v2 pool/oracle configuration and mainnet USDC SAC wiring
- managed attestor key (HSM or multisig) with rotation, monitoring, and alerting
- shared database and rate limiter, plus a background webhook retry worker for multi-instance hosting
- operational monitoring, incident response, and legal/compliance review for real-value flows

Mainnet is a future milestone, not a current capability: this codebase and deployment support
testnet only until those steps are completed.

## Judge quickstart (5 minutes)

Browsable without a wallet: the **demo store** (`/store`), **merchant dashboard** (`/merchant`),
and **developer docs** (`/developers`).

To try the wallet flows you need a Stellar **testnet** wallet supported by Stellar Wallets Kit.
**Albedo** is a web wallet that works in the browser with no extension required (choose **Albedo**
in the connect sheet); Freighter and other Stellar Wallets Kit wallets switched to Testnet also
work. COLXPND never asks for a seed phrase or private key; it prepares unsigned transactions and
your wallet signs them.

1. **Connect + activate (about 20 s).** Open the app → **Connect wallet** → choose your wallet.
   On the dashboard use **Fund with Friendbot** (free testnet XLM) and **Enable USDC** (one-time
   USDC trustline; sign in your wallet).
2. **Borrow & Pay in the demo store.** Open **Store** → add a product (e.g. the 34 test-USDC
   Meridian Tumbler) → **Checkout** → choose **Pay with COLXPND**. Review the auto-suggested XLM
   collateral and health factor, confirm in your wallet, and wait for **Order paid on-chain**. Open
   the receipt and the Stellar Expert link. The order is marked paid only after COLXPND verifies
   the adapter `borrow_pay` event and the merchant's USDC transfer in the same successful
   transaction.
   The checkout page also shows the live API trace (intent creation, prepare, submit, on-chain
   verification) and the hosted payment link returned by the API (`checkoutUrl` → `/pay/:paymentId`).
3. **Quick Borrow.** Open **Borrow**, enter a USDC amount, review the quote and health factor, and
   confirm in your wallet. Borrowed USDC arrives in your wallet.
4. **Repay / Withdraw.** Open **Repay** for the default **Repay & withdraw** flow (atomic), or choose
   repay-only or withdraw-only. The preview shows principal vs accrued interest, remaining debt,
   health factor, and the maximum collateral you can withdraw after a full or partial repayment.
5. **Merchant view.** Open **Merchant** to see the demo merchant's payments, orders, hosted pay
   links, explorer hashes, and HMAC-signed webhook deliveries (`payment.paid` → demo receiver
   HTTP 200). Visit `/developers` for the REST API and `@colxpnd/sdk`.

6. **Developer console.** Open `/developer`, sign in by signing the single-use challenge with your
   wallet, create a merchant account bound to your settlement wallet, fund it on testnet if needed,
   sign the `register_merchant` transaction from your own wallet, and use the one-time
   `colx_test_` API key for the payment playground and webhooks. Rotate or revoke the key at any
   time; every key event is recorded.

Presenting or recording a demo? [`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md) has the 3:54 demo video
script, shot list, and backup transaction proofs. The rendered cut is in
[`demo/COLXPND-demo.mp4`](./demo/COLXPND-demo.mp4) with captions in
[`demo/COLXPND-demo.srt`](./demo/COLXPND-demo.srt).

---

## On-chain testnet deployment

| Item | Value |
|---|---|
| Network | Stellar Testnet (`Test SDF Network ; September 2015`) |
| `ColxpndAdapter` | `CBTMWD2MPOJFQB35OFT2C4EFVNT34OORV4PXGGWN2SVDMGAG2GHA4ILT` |
| Adapter WASM hash | `8c075f494b6b20be60ebe6ce9d1b7f5a7618e4262443c51a38cf0ad0d0cdb95d` |
| Blend v2 pool | `CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF` |
| USDC (Blend test USDC SAC) | `CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU` |
| USDC issuer | `GATALTGTWIOT6BUDBCZM3Q4QO4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56` |
| XLM SAC (collateral) | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| wETH SAC | `CAZAQB3D7KSLSNOSQKYD2V4JP5V2Y3B4RDJZRLBFCCIXDCTE3WHSY3UE` |
| wBTC SAC | `CAP5AMC2OHNVREO66DFIN6DHJMPOBAJ2KCDDIMFBR7WWJH5RZBFM3UEI` |
| Oracle | `CAZOKR2Y5E2OSWSIBRVZMJ47RUTQPIGVWSAQ2UISGAVC46XKPGDG5PKI` |
| Backstop | `CBDVWXT433PRVTUNM56C3JREF3HIZHRBA64NB2C3B2UNCKIS65ZYCLZA` |
| Attestor public key | `GBWGILTI4ZLUDEPMR2ZYVK5N6JAARPL5Y5ADPC5LALBAJMPX2HOMQKWD` |
| Demo merchant wallet | `GBG6KJAUXNKOQDTWYNUWOC7RQI24GBE2L2OQVTUGQVS66GQUVQHWND6S` |

The adapter is initialized with admin `GAOSKVBSITNPEWMZQ2KOXJBCBI7WPKC74R6RTSPXOTSWBZHJEAAMPFTK`,
the testnet Blend pool, the USDC SAC, and the attestor key. This deployment adds permissionless
self-registration: `register_merchant(merchant)` requires `merchant.require_auth()`, is rejected
while the adapter is paused, and emits `merchant_registered`; the admin keeps `set_merchant` to
pause or revoke any merchant. The demo merchant wallet self-registered via
[`register_merchant` tx `409c846c440e3a2097727169a1d2044a6873105bed6bb6e15efb8ea7ebab600d`](https://stellar.expert/explorer/testnet/tx/409c846c440e3a2097727169a1d2044a6873105bed6bb6e15efb8ea7ebab600d).
The previous adapter deployment (`CBUAIQIF...`) had no upgrade entry point and was replaced by
this deployment.

### Verified on-chain proofs

Current adapter deployment (`CBTMWD2MPOJFQB35OFT2C4EFVNT34OORV4PXGGWN2SVDMGAG2GHA4ILT`):

| Flow | Transaction | Ledger | Result |
|---|---|---|---|
| Self-serve merchant registration via developer console (`register_merchant`, Albedo web wallet, merchant `Orbital Goods Co.`) | [`6fb6e2165ed81c3dd4b3e65f5a1fda9fbf34443043a8163bc8b5a0e87a3fa2d3`](https://stellar.expert/explorer/testnet/tx/6fb6e2165ed81c3dd4b3e65f5a1fda9fbf34443043a8163bc8b5a0e87a3fa2d3) | 6504057 | Wallet-signed `register_merchant`; `merchant_registered` event verified; merchant activated; playground payment and signed webhook test delivered HTTP 200 |
| Borrow & Pay checkout in demo store (real Albedo web-wallet signature, 34 USDC, order `NSC-MY8MD3H2-5CED22`) | [`c694832b15f9949a993d48c620f512cc311f36c01e394fcabcd0ccdce3a0878f`](https://stellar.expert/explorer/testnet/tx/c694832b15f9949a993d48c620f512cc311f36c01e394fcabcd0ccdce3a0878f) | 6503977 | Albedo-signed `borrow_and_pay`; adapter `borrow_pay` event + exact 34 USDC transfer to merchant verified; payment `pi_9fc2b3dd3b73a8b7b4f89166` `paid`; order marked paid; signed `payment.paid` webhook delivered HTTP 200 |
| Self-serve merchant registration (`register_merchant`, demo merchant wallet) | [`409c846c440e3a2097727169a1d2044a6873105bed6bb6e15efb8ea7ebab600d`](https://stellar.expert/explorer/testnet/tx/409c846c440e3a2097727169a1d2044a6873105bed6bb6e15efb8ea7ebab600d) | 6421647 | Wallet-signed `register_merchant`; `merchant_registered` event verified; demo merchant activated |
| Earlier Borrow & Pay via `@colxpnd/sdk` + hosted checkout link (0.50 USDC against existing XLM collateral) | [`161c1a54ee70356d9073ea57efe13a4372b840d02aed24be18b8cf7fa91c7a18`](https://stellar.expert/explorer/testnet/tx/161c1a54ee70356d9073ea57efe13a4372b840d02aed24be18b8cf7fa91c7a18) | 6495366 | SDK-prepared, wallet-signed, SDK-submitted; adapter `borrow_pay` event + exact USDC transfer to merchant verified; payment `paid`; signed `payment.paid` webhook delivered HTTP 200 |

Earlier hardened adapter deployment (`CBUAIQIF...`, replaced by the current deployment):

| Flow | Transaction | Ledger | Result |
|---|---|---|---|
| Borrow & Pay (supply 200 XLM collateral, borrow 5 USDC straight to merchant) | [`162f6ce6c1cbde94cf75c080b39b0911d7995751d982a1ee88af912a2f6b0a06`](https://stellar.expert/explorer/testnet/tx/162f6ce6c1cbde94cf75c080b39b0911d7995751d982a1ee88af912a2f6b0a06) | 6366900 | Adapter `borrow_pay` event + USDC `transfer` to merchant verified; payment intent marked `paid`; merchant USDC balance `10.0000000` |
| Quick Borrow (supply 100 XLM collateral, borrow 10 USDC) | [`e5e09d05c19779ac277214650c0322cc826916b1fee7bc3e95e6384b3fdde95f`](https://stellar.expert/explorer/testnet/tx/e5e09d05c19779ac277214650c0322cc826916b1fee7bc3e95e6384b3fdde95f) | 6366906 | Adapter `quick_borrow` event emitted in atomic Blend `submit` |
| Borrow & Pay via `@colxpnd/sdk` (0.25 USDC against existing XLM collateral) | [`ef9ff1399d81fdb4e1b9c12cd0825e29a96f3adecee37c74f7e1289f0e9037d2`](https://stellar.expert/explorer/testnet/tx/ef9ff1399d81fdb4e1b9c12cd0825e29a96f3adecee37c74f7e1289f0e9037d2) | 6369329 | SDK-prepared, wallet-signed, SDK-submitted; payment `paid`; merchant +0.25 test USDC; signed webhook delivered HTTP 200 and retried |
| Direct USDC checkout via `@colxpnd/sdk` (0.10 USDC) | [`5e560e163824619b8ebc2f483bac593e5badb34afcea501c3221afea77251017`](https://stellar.expert/explorer/testnet/tx/5e560e163824619b8ebc2f483bac593e5badb34afcea501c3221afea77251017) | 6369331 | Single USDC SAC transfer verified; payment `paid`; merchant +0.10 test USDC |
| Repay via `@colxpnd/sdk` (0.05 USDC) | [`0065156a3c3f080acf8509a4fbedc94c1098caeceec862dc403453055fb098c2`](https://stellar.expert/explorer/testnet/tx/0065156a3c3f080acf8509a4fbedc94c1098caeceec862dc403453055fb098c2) | 6369668 | Verified `repay`; debt and USDC balance reduced |
| Withdraw via `@colxpnd/sdk` (0.1 XLM) | [`55c1adc954f79cc229b90929c0a3d0045082bf8625e38e11f388440978c58f56`](https://stellar.expert/explorer/testnet/tx/55c1adc954f79cc229b90929c0a3d0045082bf8625e38e11f388440978c58f56) | 6369670 | Verified `withdraw_collateral`; collateral reduced |
| Atomic repay + withdraw via `@colxpnd/sdk` (0.05 USDC + 0.1 XLM) | [`78326b7acc00a1428f3ce08ba93699a90009990d27f3988cb63be04ebfb8b823`](https://stellar.expert/explorer/testnet/tx/78326b7acc00a1428f3ce08ba93699a90009990d27f3988cb63be04ebfb8b823) | 6369671 | Verified `repay_and_withdraw` in one adapter operation |

The contract unit suite has 16 tests covering request construction, atomic merchant settlement,
duplicate-order rejection, self-registration (`merchant_can_self_register`), admin revocation of a
self-registered merchant, paused-adapter registration rejection, expiry, amounts, signatures,
pause behavior, admin config, and TTL/extension safety.

---

## Repository layout

```
contracts/colxpnd-adapter/   Soroban adapter contract (Rust) + unit tests
src/app/                     Next.js App Router UI and API routes
src/lib/stellar/             Stellar/Soroban integration (adapter, Blend, intent, tx)
src/lib/services/            Payments, quotes, positions, merchants, webhooks, idempotency
src/lib/db/                  SQLite/Drizzle schema and client
sdk/                         @colxpnd/sdk typed TypeScript client
scripts/                     Migrations, seed, backup/restore, contract test runner
railway.json                 Railway build/deploy configuration
ARCHITECTURE.md              Detailed design, flows, and security model
DEMO_SCRIPT.md               Demo video script, shot list, and backup proofs
LICENSE                      MIT license
contracts/README.md          Contract interface and deployment instructions
```

---

## Environment variables

`npm run demo` writes local development values into `.env.local` (gitignored). For production,
set real values through environment variables; `NODE_ENV=production` fails closed when
`API_SECRET` or `WEBHOOK_SIGNING_SECRET` is missing, shorter than 32 characters, or a development
placeholder. In local development the demo webhook receiver is
`http://localhost:3000/api/demo/webhook?merchant=mer_demo`; production requires public HTTPS
webhook URLs.

| Variable | Purpose | Notes |
|---|---|---|
| `NODE_ENV` | Runtime mode | `production` enforces secret checks |
| `PORT` | HTTP port | Next.js default 3000 |
| `APP_URL` | Public origin | Used for SDK self-calls and the seeded webhook URL; must be the public HTTPS URL in production |
| `SQLITE_PATH` | SQLite file path | Railway: `/data/colxpnd.db` |
| `STELLAR_NETWORK` | `testnet` or `public` | Keep `testnet` |
| `SOROBAN_RPC_URL` | Soroban RPC endpoint | Defaults to testnet RPC |
| `STELLAR_HORIZON_URL` | Horizon endpoint | Defaults to testnet Horizon |
| `BLEND_POOL_ADDRESS` | Blend pool | Defaults to TestnetV2 pool |
| `USDC_CONTRACT_ADDRESS` | USDC SAC | Defaults to Blend test USDC SAC |
| `USDC_ISSUER` | USDC classic issuer | Defaults to Blend test USDC issuer |
| `COLXPND_ADAPTER_ADDRESS` | Adapter contract | Defaults to deployed testnet adapter |
| `INTENT_SIGNER_SECRET` | Attestor secret key | Required for Borrow & Pay prepare |
| `INTENT_SIGNER_PUBLIC_KEY` | Attestor public key | Optional override |
| `API_SECRET` | HMAC pepper for merchant API keys | Required in production, >=32 chars, not a placeholder |
| `WEBHOOK_SIGNING_SECRET` | Fallback webhook HMAC key | Required in production, >=32 chars |
| `DEMO_MERCHANT_NAME` | Demo merchant display name | Used by seed |
| `DEMO_MERCHANT_WALLET` | Demo merchant wallet | Used by seed |
| `DEMO_MERCHANT_API_KEY` | Demo merchant API key | Used by seed and server-side demo store checkout |
| `DEMO_MERCHANT_REGISTRATION_TX` | Demo merchant `register_merchant` tx hash | Optional; lets `npm run seed` backfill `on_chain_registered_at` / `registration_tx_hash` for the demo merchant |

If `NODE_ENV=production` and either signing/pepper secret is missing, shorter than 32 characters,
or a known development placeholder, the server refuses to start. `next build` is exempt so builds
can run without runtime secrets.

---

## Scripts

| Command | Description |
|---|---|
| `npm run demo` | One-command local demo: create local env defaults, migrate, seed, build SDK, start Next.js |
| `npm run dev` | Build the SDK and start Next.js in development |
| `npm run build` | Build the SDK and production Next.js bundle |
| `npm run start` | Apply migrations, then start the production server |
| `npm run db:migrate` | Apply SQLite migrations (`drizzle/`) |
| `npm run seed` | Create/refresh the demo merchant and its signed demo webhook endpoint |
| `npm run test` | Vitest backend security and unit tests (`tests/`) |
| `npm run test:contracts` | Run `cargo test` for the adapter via bash/Rust (see `scripts/test-contracts.sh`; on Windows run inside WSL) |
| `npm run backup` | WAL-safe SQLite online backup to `backups/` (or `scripts/backup.mjs <dest>`) |
| `node scripts/restore.mjs <backup> [dest]` | Restore a backup safely |

---

## Product flows

### Quick Borrow

1. User requests a quote (`POST /api/v1/quotes`) from fresh Blend state and live oracle prices.
2. Backend re-simulates and returns an unsigned `quick_borrow` transaction
   (`POST /api/v1/borrow/prepare`).
3. User signs in their wallet; backend relays to Soroban RPC (`POST /api/v1/transactions`).
4. Adapter calls Blend `submit(from=user, spender=user, to=user, [supply_collateral?, borrow USDC])`
   in one transaction. Success is verified from adapter and USDC transfer events.

### Borrow & Pay (atomic checkout)

1. Merchant creates a payment intent (`POST /api/v1/payments`, API key required).
2. Checkout prepares the payment (`POST /api/v1/payments/:id/prepare`). The backend binds the intent
   to the first customer wallet, quotes the borrow against fresh pool state, signs the intent with
   the attestor key, and returns an unsigned `borrow_and_pay` transaction.
3. User signs and submits. The adapter verifies:
   - `user.require_auth()` (transaction source must be the wallet);
   - the attestor Ed25519 signature over domain, **adapter address**, **network id**, user,
     merchant, amount, expiry, nonce, and order id;
   - the merchant is registered on-chain;
   - the `(merchant, order_id)` hash has not already settled.
4. The adapter marks the order hash as settled **before** calling Blend (checks-effects-interactions),
   then calls `BlendPoolClient.submit(user, user, merchant, [supply_collateral?, borrow USDC])`.
   Borrowed USDC goes from the pool directly to the merchant.
5. The backend marks the intent `paid` and emits `payment.paid` only after confirming the adapter
   `borrow_pay` event and the exact USDC `transfer` to the merchant in the same successful
   transaction. Otherwise the intent can only become `failed` or remain unverified.

### Self-serve merchant onboarding (Option B)

1. Merchant opens `/developer` and connects their Stellar wallet (no admin approval or seed phrase).
2. Signing in: the backend issues a single-use, 5-minute challenge; the wallet signs it (SEP-53
   message signing, Albedo's native `sha256(wallet + ":" + message)` digest, or raw/sha256
   fallbacks); the backend verifies it and sets an HttpOnly session cookie whose token hash is
   stored in `developer_sessions`.
3. The merchant creates their account bound to that settlement wallet and receives a one-time
   `colx_test_` API key (only its HMAC digest is stored).
4. After funding the wallet on testnet if needed, the merchant signs the prepared
   `register_merchant(merchant)` adapter transaction from their own wallet. The backend submits
   it and activates the merchant only after verifying the `merchant_registered` event on-chain.
5. The console unlocks the payment playground (hosted checkout links), webhook setup/test/retry,
   delivery logs, and API key rotation/revocation with audit history. Admin `set_merchant` can
   still revoke or pause any merchant on-chain.

### Wallet USDC checkout

If the user already holds USDC, the checkout prepares a single USDC SAC `transfer` from the user to
the merchant. Only a single `invokeHostFunction` operation is accepted, the source must equal the
transfer sender, and the intent is marked paid only after the matching USDC `transfer` event is
verified and the transaction hash matches a prepared attempt for that intent.

---

## Public API and SDK

Base URL: `/api/v1`. Responses include `{ error: { code, message, details? } }` on failure.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/payments` | Merchant API key | Create a payment intent (idempotent via `Idempotency-Key`) |
| `GET` | `/payments` | Merchant API key | List merchant payment intents |
| `GET` | `/payments/:id` | Merchant API key | Get one intent for the merchant |
| `GET` | `/payments/:id/status` | Public (unguessable id) | Customer checkout status |
| `POST` | `/payments/:id/prepare` | Public | Prepare unsigned payment transaction |
| `POST` | `/quotes` | Public | Create a borrow quote |
| `POST` | `/borrow/prepare` | Public | Prepare unsigned quick-borrow transaction |
| `POST` | `/repay/prepare` | Public | Prepare unsigned repay / repay-and-withdraw transaction |
| `POST` | `/withdraw/prepare` | Public | Prepare unsigned collateral withdrawal |
| `GET` | `/positions?wallet=` | Public | Blend position, balances, reserves, warnings |
| `GET` | `/transactions?wallet=` | Public | Recent wallet transactions |
| `POST` | `/transactions` | Public | Relay a signed single-operation transaction |
| `GET` | `/transactions/:hash` | Public | Refresh and return transaction status |
| `GET` | `/merchants/me` | Merchant API key | Merchant profile |
| `GET/POST` | `/webhooks` | Merchant API key | List endpoints/deliveries; create endpoint |
| `DELETE` | `/webhooks/:id` | Merchant API key | Delete endpoint and its deliveries |
| `POST` | `/webhooks/deliveries/:id/retry` | Merchant API key | Retry a webhook delivery |

Other routes: `GET /api/health`, `POST /api/testnet/fund` (Friendbot, testnet only),
`POST /api/wallet/trustline/prepare`, `POST /api/wallet/trustline`,
`POST /api/store/checkout` (demo store server-side SDK usage), and
`POST /api/demo/webhook` (signed demo webhook receiver).

```ts
import { Colxpnd } from "@colxpnd/sdk";

const colxpnd = new Colxpnd({ apiKey: process.env.COLXPND_API_KEY, baseUrl: "https://your-app" });

const payment = await colxpnd.payments.create(
  { amount: "5.00", currency: "USDC", orderId: "ORDER-1001", description: "Order 1001" },
  { idempotencyKey: "order-1001-payment" },
);

// Browser-safe checkout using the payment id:
const browser = new Colxpnd({ baseUrl: "https://your-app" });
const prepared = await browser.checkout.prepare({
  paymentId: payment.id,
  wallet: userWallet,
  method: "colxpnd",
  collateralAsset: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  collateralAmount: "0",
});
// Sign `prepared.xdr` with the user's wallet, then:
const result = await browser.transactions.submit(signedXdr);
```

Webhook signatures use `X-Colxpnd-Signature: t=<unix>,v1=<hex hmac-sha256(secret, "<t>.<raw body>")>`.
Verify the HMAC, reject timestamps older than 5 minutes, and fulfill only on `payment.paid`. See
`sdk/README.md` for the complete SDK surface.

The SDK is distributed from the GitHub release for now (`sdk-v1.0.0`, asset
`colxpnd-sdk-1.0.0.tgz`); npm publishing is deferred:

```bash
npm install https://github.com/ndiuel/colxpnd/releases/download/sdk-v1.0.0/colxpnd-sdk-1.0.0.tgz
```

### Developer console API (`/api/developer`)

The console uses wallet sign-in instead of an admin password: the wallet signs a single-use,
5-minute challenge (SEP-53 digest or raw/sha256 message fallback) and receives an HttpOnly,
SameSite=Lax session cookie (hashed token stored server-side, 7-day TTL). Mutating routes reject
cross-origin `Origin` headers and are rate limited.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/developer/auth/challenge` | Public | Issue a single-use sign-in challenge for a wallet |
| `POST` | `/api/developer/auth/verify` | Signature | Verify the signed challenge and set the session cookie |
| `POST` | `/api/developer/auth/logout` | Session | Revoke the session and clear the cookie |
| `GET` | `/api/developer/session` | Optional | Signed-in wallet, merchant, key history, network config |
| `POST` | `/api/developer/merchant` | Session | Create a pending merchant for the signed-in wallet; returns one-time `colx_test_` key |
| `POST` | `/api/developer/merchant/register/prepare` | Session | Prepare an unsigned `register_merchant` transaction |
| `POST` | `/api/developer/merchant/register/submit` | Session | Submit the wallet-signed transaction and verify the `merchant_registered` event |
| `POST` | `/api/developer/api-key/rotate` | Session | Rotate/reissue the API key; returns the new key once |
| `POST` | `/api/developer/api-key/revoke` | Session | Revoke the API key |
| `GET/POST` | `/api/developer/payments` | Session | List playground payments / create a payment intent once registered |
| `GET/POST` | `/api/developer/webhooks` | Session | List endpoints and deliveries / create an endpoint |
| `DELETE` | `/api/developer/webhooks/:id` | Session | Delete an endpoint |
| `POST` | `/api/developer/webhooks/test` | Session | Deliver a signed `webhook.test` event |
| `POST` | `/api/developer/webhooks/deliveries/:id/retry` | Session | Retry a delivery |

Self-serve merchant onboarding: creating a merchant leaves it `pending` (its API key cannot
authenticate yet). The wallet then signs and submits `register_merchant` on the configured adapter;
only after the backend verifies the `merchant_registered` event in a successful transaction does
the merchant become `active` and its key usable.

---

## Security hardening

The codebase was hardened in a dedicated pass; details are in [`ARCHITECTURE.md`](./ARCHITECTURE.md).

**Contract**

- Intent signatures bind the deployment (`adapter address`) and network (`network_id`), preventing
  cross-deployment or cross-network replay.
- Merchant registry, settled-order markers, admin-only config, and pause switch.
- Self-registration: `register_merchant(merchant)` requires `merchant.require_auth()`, rejects
  registration while paused, and emits `merchant_registered`; admin `set_merchant` can still
  override or revoke any merchant.
- Exact order-hash uniqueness per merchant; effects (settled marker) written before the external
  Blend call, with atomic rollback on failure.
- Validated positive amounts, bounded order ids, expiry checks, and strict zero-arg/no-unknown ops.
- Storage TTL extension policy for instance config and persistent registry/settled entries, with a
  constructor that is safe under simulation.
- 16 unit tests pass, including merchant self-registration, admin revocation of self-registered
  merchants, and paused-adapter registration rejection.

**Backend**

- Signed transactions must contain exactly one operation, must target the configured adapter or
  USDC SAC, and must have the connected wallet as both transaction source and operation authorizer.
  Fee-bump transactions are rejected.
- Payment intents are settled only after event verification against the actual contract ids and
  amounts; additionally the action must match the intent's amount, bound customer wallet, and order
  hash. Multiple prepared attempts are tracked so any legitimate prepared transaction verifies.
- Customer wallet binding is atomic on first prepare, preventing wallet race conditions.
- Merchant API keys are 192-bit random values, stored only as HMAC-SHA256 digests and looked up by
  full digest with a timing-safe comparison (not by the displayed prefix). API keys are never sent
  to browsers; self-serve testnet keys use the `colx_test_` prefix (`colx_live_` outside testnet).
  Latest key creation/last-used/revocation state is tracked, and keys can be rotated or revoked in
  the developer console with an append-only `merchant_key_events` audit trail.
- Developer console sign-in uses single-use, 5-minute wallet challenges (SEP-53 message signing and
  compatible raw/sha256 fallbacks), server-side hashed session tokens in HttpOnly SameSite=Lax
  cookies, same-origin enforcement on mutating routes, and rate limits. Self-registration
  transactions must target the configured adapter with the signed-in wallet as source and
  authorizer, and the merchant is activated only after the `merchant_registered` event is verified.
- Idempotency keys are scoped per merchant and operation, expire after 24 hours (expired rows are
  reclaimed), reject body mismatches, and release on failure.
- Webhook SSRF protection: HTTPS-only (HTTP localhost permitted only outside production), URL
  credentials rejected, loopback/private/link-local/CGNAT/multicast/reserved/documentation/IPv4-
  mapped/NAT64/6to4/Teredo targets blocked, DNS resolved and validated at creation **and** pinned
  at connect time to close DNS-rebinding gaps, redirects never followed, 5 s timeout, 256 KB
  response limit implicitly discarded. Delivery errors record the code instead of a blank string.
- Request bodies are capped at 1 MB (256 KB for the demo receiver) and parsed with Zod schemas;
  wallet addresses, amounts, contract ids, order ids, and webhook URLs are validated before RPC.
- Rate limiting keyed by the right-most proxy-appended `X-Forwarded-For` entry (falling back to
  `X-Real-IP`) and applied to all API routes including webhook deletion/retry and the demo receiver.
- Production fails closed on missing, short, or placeholder `API_SECRET` / `WEBHOOK_SIGNING_SECRET`.
- Global security headers: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`,
  `Permissions-Policy`, `X-DNS-Prefetch-Control`, and HSTS in production; `X-Powered-By` removed.
- SQLite runs in WAL mode with foreign keys and busy timeout; migrations run before start.

---

## Deploy to Railway

The app is designed as a **single Next.js service with one replica** and a persistent volume for
SQLite.

1. Create a Railway project from this repository (Nixpacks builder, config in `railway.json`).
2. Add a volume and mount it at `/data`.
3. Set service variables (at minimum):
   - `NODE_ENV=production`
   - `APP_URL=https://<your-railway-domain>` (must be the public HTTPS origin)
   - `SQLITE_PATH=/data/colxpnd.db`
   - `STELLAR_NETWORK=testnet`
   - `SOROBAN_RPC_URL`, `STELLAR_HORIZON_URL`, `BLEND_POOL_ADDRESS`, `USDC_CONTRACT_ADDRESS`,
     `COLXPND_ADAPTER_ADDRESS` (or rely on the testnet defaults)
   - `INTENT_SIGNER_SECRET` (attestor secret), `INTENT_SIGNER_PUBLIC_KEY`
   - `API_SECRET`, `WEBHOOK_SIGNING_SECRET` (>= 32 random characters each)
   - `DEMO_MERCHANT_WALLET`, `DEMO_MERCHANT_API_KEY`, `DEMO_MERCHANT_NAME`
   - `DEMO_MERCHANT_REGISTRATION_TX` (optional; verified `register_merchant` tx for the demo wallet)
4. Keep **one replica** (SQLite and the in-memory rate limiter are single-instance by design).
5. The start command runs `node scripts/migrate.mjs && next start`; health check is `/api/health`.
6. After the first deploy, run the idempotent seed once from a Railway shell or locally against the
   volume:
   ```bash
   railway run npm run seed
   ```
   This creates/refreshes the demo merchant and stores the demo webhook signing secret in SQLite.
7. Verify `https://<your-domain>/api/health` returns `{"status":"ok",...}` and that the security
   headers are present.

**Backups:** schedule `node scripts/backup.mjs /data/backups/colxpnd-$(date +%F).db` from a Railway
cron/one-off job or download backups from the volume. Restore with
`node scripts/restore.mjs <backup> /data/colxpnd.db` while the service is stopped.

**Rotating secrets:** rotating `API_SECRET` invalidates existing merchant API-key hashes (re-seed or
re-issue keys). Rotating `WEBHOOK_SIGNING_SECRET` only affects endpoints without a per-endpoint
secret. Rotating the attestor requires `set_attestor` on the adapter (admin) and updating
`INTENT_SIGNER_SECRET`.

---

## Scope, limitations, and honest notes

- **Testnet only today; mainnet is the eventual goal.** This deployment supports Stellar testnet
  only. Hosting on Stellar mainnet is the planned next milestone and requires the audit,
  configuration, infrastructure, and compliance work listed in [Roadmap: mainnet goal](#roadmap-mainnet-goal).
- **USDC** is Blend's testnet USDC asset (issuer `GATAL...`), not Circle-issued mainnet USDC.
- **Blend v2** handles lending, interest, oracle pricing, liquidations, and pool liquidity. COLXPND
  never reimplements these; if the pool is paused, oracle prices are stale, liquidity is
  insufficient, or a borrow would breach the health factor, the transaction is rejected.
- **Price and liquidation risk** remain with the user. Borrowing USDC against volatile collateral
  can lead to liquidation by Blend if the health factor falls below 1.00.
- **Attestor key** is central to Borrow & Pay: it signs intent metadata but cannot move user funds
  or act without the user's wallet signature. Protect `INTENT_SIGNER_SECRET` as a production secret.
- **SQLite + in-memory rate limiting** fit a single replica; horizontal scaling would need a shared
  database and a shared limiter (e.g., Redis).
- **Webhook delivery** attempts once on event and supports manual retry through the API/dashboard;
  there is no background retry daemon.
- **Demo webhook receiver** verifies signatures and logs verified events; it does not fulfill real
  orders.
- **Transaction submission is best-effort within ~9 s**; if still pending, the client polls
  `GET /api/v1/transactions/:hash` or `/payments/:id/status`.

---

## Verification checklist

```bash
npx tsc --noEmit          # type-check
npm run build             # SDK + Next.js production build
npm run test              # 60 backend security/unit tests
npm run test:contracts    # 16 Soroban unit tests (bash + Rust; on Windows run inside WSL)
npm run demo              # one-command local demo setup + dev server
```

Verified in this workspace:

- Contract: `cargo test` 16/16 passing; WASM `8c075f49…` deployed to testnet at
  `CBTMWD2MPOJFQB35OFT2C4EFVNT34OORV4PXGGWN2SVDMGAG2GHA4ILT`, including `register_merchant`.
- Backend: `tsc --noEmit` clean; `npm run build` succeeds; `npm test` 60/60 passing (amount bounds,
  intent message layout/signature binding, input validation, SSRF URL blocking, wallet SEP-53 /
  Albedo digest challenge verification/replay/expiry, session cookies, key lifecycle audit events,
  registration transaction matching).
- Live Albedo web-wallet E2E on production: connected without a browser extension, signed the
  single-use console challenge, created merchant `Orbital Goods Co.` (`mer_f98689e9b37533d64de5`)
  with a masked one-time key, signed `register_merchant` tx `6fb6e216…` (ledger 6504057), created
  a playground hosted payment intent, and delivered a signed test webhook (HTTP 200). Also signed
  Borrow & Pay checkout tx `c694832b…` (ledger 6503977, 34 USDC, payment
  `pi_9fc2b3dd3b73a8b7b4f89166`) in the demo store.
- Local developer-console end-to-end probe passed: challenge/verify (SEP-53 + fallback, wrong
  signer, cross-origin, replay), merchant creation, one-time key, Friendbot funding, signed
  `register_merchant` submission and event verification, playground payment + hosted checkout,
  webhook HMAC delivery/test/retry/SSRF rejection/delete, key rotate/revoke/reissue, logout
  revocation.
- Responsive audit passed with zero horizontal overflow across 9 viewport widths (320-1440 px)
  and 12 routes including `/developer`, `/developers`, `/merchant`, store/cart/checkout, hosted
  payment, `/borrow`, and `/repay`.
- End-to-end testnet proofs: borrow-and-pay tx `162f6ce6…` (payment marked `paid`, merchant
  received 5 USDC) and quick-borrow tx `e5e09d05…`.
- Security checks: 25 checks covering health, security headers, wallet validation, auth failures,
  11 SSRF URL classes, oversized body 413, rate limiter 429, production secret guard, and signed
  webhook delivery to the demo receiver (HMAC verified).
- Remote Railway production checks: 20/20 passed — health + DB, HSTS/security headers, all main
  pages 200, store catalog render, invalid-wallet rejection, live Blend positions via Soroban RPC
  (health factor fetched), merchant API auth (missing/wrong/prefix-only rejected, valid accepted),
  seeded demo merchant + HTTPS webhook persisted, SSRF blocked, payments list readable, oversized
  body 413.
- Live `@colxpnd/sdk` end-to-end against the deployed Railway API: 45/45 checks passed, including:
  - `positions.get`, `borrowing.quote`/`prepare` (unsigned tx decoded + hash verified),
    `repayment.prepare`, `withdraw.prepare`, and their 4xx error paths.
  - `payments.create` (idempotent replay + 409 conflict), `get`, `list`, `checkout.getPayment`,
    wallet-binding enforcement (403 on wrong wallet).
  - `webhooks.create`/`list`/`remove`, one-time secret handling, SSRF rejection, `retryDelivery`.
  - Real signed testnet flows through the SDK: Borrow & Pay tx
    `ef9ff1399d81fdb4e1b9c12cd0825e29a96f3adecee37c74f7e1289f0e9037d2` (ledger 6369329, payment
    `paid`, merchant +0.25 test USDC, signed webhook delivered HTTP 200 and retried) and direct
    USDC payment tx `5e560e163824619b8ebc2f483bac593e5badb34afcea501c3221afea77251017`
    (ledger 6369331, payment `paid`, merchant +0.10 test USDC).
  - `borrowing.prepare` returns the stored quote's id and expiry with refreshed terms, so
    `prepared.quote.id` remains re-preparable until expiry (found and fixed by the E2E run).
- Live lifecycle proof through `@colxpnd/sdk`: 8/8 checks passed — real wallet-signed testnet
  repay tx `0065156a…` (ledger 6369668), withdraw tx `55c1adc9…` (ledger 6369670), and atomic
  repay + withdraw tx `78326b7a…` (ledger 6369671). Debt/collateral deltas were verified within
  Blend interest accrual, and all three appear as `success` in wallet transaction history.
- Responsive UI pass on the live deployment: header, mobile nav, landing, store, borrow, repay,
  merchant dashboard, and developer docs checked at 390 px mobile and 1440 px desktop in light and
  dark themes; hero bleed, mobile header wrapping, and grid overflow on the developers/merchant
  pages were fixed and redeployed.

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for the full security model and [`contracts/README.md`](./contracts/README.md) for contract details.

## License

MIT — see [`LICENSE`](./LICENSE).
