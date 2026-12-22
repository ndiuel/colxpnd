# COLXPND — Demo Video Script

**Target length:** 2:45–3:15  
**Format:** screen recording with voiceover, 1080p, browser at 100% zoom  
**Live app:** https://colxpnd-production.up.railway.app

> **Rendered cut:** `demo/COLXPND-demo.mp4` — 2:46, 1080p30, natural US English male narration,
> with captions in `demo/COLXPND-demo.srt` and a poster in `demo/COLXPND-demo-poster.jpg`.
> The chapters below match the rendered video.

> Do not show `.env.local`, API keys, secret keys, or seed phrases on screen. The app never asks
> for a seed phrase; use a fresh testnet wallet for the recording.

## Before recording (5-minute checklist)

1. Open the live app in a clean browser window with a Stellar testnet wallet extension
   (e.g. Freighter) installed and set to **Testnet**.
2. Use a fresh testnet wallet so the onboarding steps (Friendbot + USDC trustline) appear on camera.
   If the wallet is already funded, keep a second fresh wallet for the onboarding shot or mention
   that setup is a one-time step.
3. Open these tabs in advance:
   - App: https://colxpnd-production.up.railway.app
   - Demo store: https://colxpnd-production.up.railway.app/store
   - Merchant dashboard: https://colxpnd-production.up.railway.app/merchant
   - Developer docs: https://colxpnd-production.up.railway.app/developers
   - Stellar Expert testnet: https://stellar.expert/explorer/testnet
4. Empty the store cart and close any open modals.
5. Do one dry run of Borrow & Pay on testnet before recording so you know the wallet approval
   prompts and timing.
6. If testnet RPC is slow during recording, cut to the pre-recorded transaction hash on Stellar
   Expert (hashes are in `README.md` → "Verified on-chain proofs").

## Timeline and voiceover

### 0:00–0:18 — Hook and problem

**Screen:** App landing page. Slowly scroll the hero and the "How it works" cards.

**Voiceover:**
> "This is COLXPND — Hold More. Do More. On Stellar, your collateral can do more than sit there.
> COLXPND lets you borrow USDC against your Blend collateral and pay a merchant atomically — in one
> transaction, from your own wallet. It's live on Stellar testnet today."

### 0:18–0:45 — Non-custodial onboarding

**Screen:** Click **Connect wallet** → pick the wallet → approve. On the dashboard, click
**Fund with Friendbot**, then **Enable USDC** and approve the trustline in the wallet.

**Voiceover:**
> "COLXPND is fully non-custodial. The app never sees my seed phrase or private key — every
> transaction is prepared as unsigned Soroban XDR and signed in my own wallet through Stellar
> Wallets Kit. For a new testnet wallet, onboarding is two clicks: Friendbot gives me free testnet
> XLM for fees and collateral, and a one-time USDC trustline lets me receive borrowed USDC."

### 0:45–1:35 — Borrow & Pay: the hero flow

**Screen:** Open **Store**. Open a product (e.g. Meridian Tumbler). Click **Add to cart** → open
cart → **Checkout** → choose **Pay with COLXPND**. Show the auto-suggested XLM collateral and the
health-factor summary. Click pay/confirm → approve in wallet → wait for "Order paid on-chain".
Click **View order receipt**, then click the transaction link to Stellar Expert.

**Voiceover:**
> "Here's the core idea: Borrow & Pay. I'm buying a product from the Northstar Supply Co. demo
> store. COLXPND creates a payment intent and prepares one atomic transaction. The adapter verifies
> an attestor-signed order intent, marks that order as settled, supplies any extra XLM collateral,
> and calls the live Blend v2 pool — borrowing USDC and sending it directly from the pool to the
> merchant in the same transaction. No USDC ever touches my wallet. The order is marked paid only
> after COLXPND verifies both the adapter's `borrow_pay` event and the exact USDC transfer to the
> merchant on-chain. Here it is on Stellar Expert: one transaction, ledger confirmed."

**On-screen caption:** `borrow + pay = 1 atomic Soroban transaction`

### 1:35–1:50 — Wallet USDC checkout

**Screen:** Return to the store, add another item, choose **Pay in USDC** (or in the recording say
"the checkout also supports paying with existing USDC") and show the prepared summary. You can
prepare the transaction briefly without signing, or mention it over the store screen.

**Voiceover:**
> "Already holding USDC? The same checkout can pay the merchant directly with a single USDC
> transfer — no borrowing involved. Both methods use the same intent, verification, and webhook
> pipeline."

### 1:50–2:15 — Merchant dashboard and signed webhooks

**Screen:** Open the **Merchant** dashboard. Point to the paid payment and tx hash, the order, and
the **Signed event delivery** section showing the `payment.paid` delivery with HTTP 200. Click
retry on a delivery if available; show the updated attempts count.

**Voiceover:**
> "This is the merchant side. The dashboard shows payments, orders, and on-chain settlement. When
> a payment is verified, COLXPND sends a signed `payment.paid` webhook — HMAC-SHA256 with a
> timestamp. The demo receiver verifies the signature and rejects stale deliveries. If a webhook
> fails, the merchant can retry it from the dashboard or API."

### 2:15–2:35 — Full borrowing lifecycle

**Screen:** Open **Borrow** and show the Quick Borrow form with a live quote and health factor.
Then open **Repay** and show the repay form with the optional "withdraw collateral" section (repay,
withdraw, or both atomically).

**Voiceover:**
> "The lifecycle doesn't stop at borrowing. Quick Borrow lets me supply collateral and borrow USDC
> in one transaction. On the Repay page I can repay USDC, withdraw collateral, or do both
> atomically — all signed from my wallet. Every flow has been verified end to end on testnet."

### 2:35–2:55 — Developer surface and architecture

**Screen:** Open **Developers**. Show the REST endpoints, the `@colxpnd/sdk` snippet, and the
security section. Optional quick cut to the adapter code or architecture doc.

**Voiceover:**
> "For developers, everything is exposed as a typed REST API and the `@colxpnd/sdk`: create
> payment intents with idempotency keys, prepare unsigned transactions, submit and verify signed
> transactions, read live Blend positions, and manage webhooks. Behind it is a thin Soroban adapter
> over the existing Blend v2 pool, with attester signatures bound to the adapter and network,
> single-operation transaction checks, SSRF-safe webhooks, rate limiting, and production secret
> checks."

### 2:55–3:15 — Close

**Screen:** Back to the landing page or a simple end card with the live URL and repo/docs links.

**Voiceover:**
> "COLXPND runs on Stellar testnet right now — test USDC, one replica, and manual webhook retry are
> honest current limits — with the goal of hosting on mainnet next. The core promise is live:
> hold more, do more — borrow against collateral and pay in one atomic, non-custodial transaction.
> Try it at colxpnd-production.up.railway.app. Thank you."

**End card:** `COLXPND — Hold More. Do More.`  
`Live: https://colxpnd-production.up.railway.app`  
`Docs: /developers · SDK: @colxpnd/sdk · Testnet today · Mainnet next`

## Backup shots if live testnet is slow

- Borrow & Pay proof: Stellar Expert tx
  `ef9ff1399d81fdb4e1b9c12cd0825e29a96f3adecee37c74f7e1289f0e9037d2` (ledger 6369329).
- Direct USDC payment proof: tx
  `5e560e163824619b8ebc2f483bac593e5badb34afcea501c3221afea77251017` (ledger 6369331).
- Repay proof: tx `0065156a3c3f080acf8509a4fbedc94c1098caeceec862dc403453055fb098c2` (ledger 6369668).
- Withdraw proof: tx `55c1adc954f79cc229b90929c0a3d0045082bf8625e38e11f388440978c58f56` (ledger 6369670).
- Atomic repay + withdraw proof: tx
  `78326b7acc00a1428f3ce08ba93699a90009990d27f3988cb63be04ebfb8b823` (ledger 6369671).

## Short submission description (copy/paste starter)

> COLXPND lets Stellar users borrow test USDC against Blend v2 collateral and pay merchants
> atomically in one transaction. A thin Soroban adapter composes the live Blend TestnetV2 pool with
> the USDC Stellar Asset Contract, sending borrowed USDC directly to the merchant only after an
> attestor-signed order intent is verified. The product includes a consumer app (Quick Borrow,
> Borrow & Pay, repay/withdraw), a demo storefront, a merchant dashboard with HMAC-signed webhooks,
> and a typed REST API + `@colxpnd/sdk`. Non-custodial by design: the backend prepares unsigned
> transactions and the user signs with their own wallet. Live on Stellar testnet.
