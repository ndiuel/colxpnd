# COLXPND - Demo Video Script

- **Rendered length:** 3:54 (234.4 s)
- **Format:** screen recording with voiceover and designed proof cards, 1080p30, browser at 100% zoom
- **Live app:** https://colxpnd-production.up.railway.app

> **Rendered cut:** `demo/COLXPND-demo.mp4` - 3:54, 1080p30, natural US English male narration,
> with captions in `demo/COLXPND-demo.srt` and a poster in `demo/COLXPND-demo-poster.jpg`.
> The chapters below match the rendered video and use the current deployed app, current
> self-registering adapter, and fresh production proofs signed with the Albedo web wallet
> (no browser extension required).

> Do not show `.env.local`, API keys, secret keys, or seed phrases on screen. The app never asks
> for a seed phrase. The recorded wallet confirmations use disposable fresh testnet accounts in
> Albedo; one-time API key and webhook signing secret values are masked on screen, and no
> production or demo-merchant secret is used in the recording.

## Timeline and voiceover

### 0:00-0:04 - Opening card

**Screen:** Designed intro card: "Hold more. Do more." with live-on-testnet, non-custodial,
Blend v2 + USDC, self-serve onboarding, and `@colxpnd/sdk` pills.

**Voiceover:** Music only.

### 0:04-0:18 - The product

**Screen:** Live landing page tour: hero, "Spend without selling.", the three product cards, the
"Existing liquidation. Existing oracle. Existing USDC." panel, and "Three steps. One signature."

**Voiceover:**
> "On Stellar, your collateral can do more than sit there. This is COLXPND: borrow USDC against
> your Blend collateral, and pay a merchant atomically, in a single transaction, from your own
> wallet. It's live on Stellar testnet today."

### 0:18-0:42 - Non-custodial onboarding with Albedo

**Screen:** Borrow page. Open **Connect wallet**, show the Stellar Wallets Kit wallet list, choose
**Albedo**, and confirm the connection in the Albedo web-wallet popup (password field stays
masked). The app shows the connected wallet and live Blend portfolio (collateral, debt, health
factor), then hovers **Quick Borrow**.

**Voiceover:**
> "COLXPND is fully non-custodial. It never sees your seed phrase or private key. Every action is
> prepared as an unsigned Soroban transaction, and signed in your own wallet through Stellar
> Wallets Kit. Albedo is a web wallet that works right in the browser, with no extension required.
> For a new testnet wallet, Friendbot funds testnet XLM, and a one-time trustline enables test USDC."

### 0:42-1:22 - Borrow & Pay checkout with real Albedo signature

**Screen:** Northstar Supply Co. demo store. Open the Meridian Tumbler, add it to the cart, go to
checkout, connect Albedo, and choose **Pay with COLXPND**. Review the quote, confirm the
`borrow_and_pay` transaction in the Albedo **Sign transaction** popup, and wait for the verified
receipt with the on-chain transaction hash and ledger. The checkout traces each live SDK call:
create, prepare, submit, verify.

**Voiceover:**
> "Here's the core flow in the Northstar Supply demo store. Add the Meridian Tumbler and check out
> with Pay with COLXPND. Connect Albedo and confirm the payment in your wallet. The store calls the
> live API with the official SDK, and the checkout traces each call: create, prepare, submit,
> verify. Every quote is simulated against live pool state before anything is signed. The adapter
> verifies an attestor-signed order and calls the live Blend v2 pool. Borrowed USDC goes straight
> to the merchant, atomically. No USDC touches my wallet. When the transaction confirms, the order
> page verifies the on-chain receipt and shows the ledger number."

**On-screen result:** Order `NSC-MY8MD3H2-5CED22`, payment `pi_9fc2b3dd3b73a8b7b4f89166`, 34 USDC,
tx `c694832b15f9949a993d48c620f512cc311f36c01e394fcabcd0ccdce3a0878f`, ledger `6503977`.

### 1:22-1:42 - One atomic transaction (fresh proof)

**Screen:** Designed proof card for the current adapter:
- Transaction: `c694832b15f9949a993d48c620f512cc311f36c01e394fcabcd0ccdce3a0878f`
- Ledger: `6503977`
- Borrowed: `34.00 USDC`; merchant received: `+34.00 USDC`; status: `PAID`
- Verification checklist animates in: adapter `borrow_pay` event, exact USDC transfer to merchant,
  order marked paid on-chain, signed `payment.paid` webhook delivered HTTP 200.
- Right side illustrates one atomic transaction: collateral in Blend -> live Blend v2 pool ->
  merchant paid directly.

**Voiceover:**
> "An order is marked paid only after COLXPND verifies the adapter's borrow and pay event, and the
> exact USDC transfer to the merchant, on chain. Here is a real testnet transaction through the
> current adapter: one ledger, one atomic borrow and payment, and the signed payment.paid webhook
> delivered with HTTP 200."

### 1:42-2:03 - Full borrowing lifecycle

**Screen:** Designed lifecycle proof card with four verified testnet transactions: Quick Borrow,
Repay, Withdraw collateral, and atomic Repay + Withdraw. Each card shows the action, amount, hash,
and ledger.

**Voiceover:**
> "The lifecycle doesn't stop at checkout. Quick Borrow supplies collateral and borrows USDC in one
> transaction. On Repay, COLXPND separates principal from accrued interest, previews withdrawable
> collateral after repayment, and can repay, withdraw, or do both atomically. Every flow is
> verified end to end with real wallet-signed transactions."

### 2:03-2:27 - Merchant dashboard, hosted checkout and signed webhooks

**Screen:** Merchant dashboard: settlement totals and payments table with hosted pay links and
on-chain verification. Open a hosted `/pay/...` checkout page ("Pay Northstar Supply Co."), then
return to the dashboard and scroll to signed event delivery (`payment.paid`, HTTP 200, retry).

**Voiceover:**
> "This is the merchant side. The dashboard shows payments, orders, settlement totals, hosted pay
> links, and live on-chain verification. Every payment intent also gets a hosted checkout page
> with no integration code. When a payment is confirmed, COLXPND sends a signed payment.paid
> webhook using HMAC-SHA256, and failed deliveries can be retried."

### 2:27-2:46 - Self-serve merchant onboarding: Albedo connect and sign-in

**Screen:** Developer console at `/developer`: open the wallet sheet, connect **Albedo** in the
web-wallet popup, then sign the single-use challenge in the Albedo **Sign text message** popup to
create the HttpOnly session.

**Voiceover:**
> "Merchants can onboard themselves. Open the developer console, connect Albedo, a web wallet that
> needs no extension, or any supported Stellar wallet, and sign a single-use challenge. COLXPND
> verifies the signature and sets an HttpOnly session cookie, with no admin approval required."

### 2:46-3:20 - Developer console: merchant, keys, playground and webhooks

**Screen:** Authenticated developer console for a fresh merchant (`Orbital Goods Co.`):
- create the merchant account bound to the connected settlement wallet; reveal the one-time
  `colx_test_` API key (masked on screen) and dismiss it
- sign the `register_merchant` transaction in the Albedo web-wallet popup; console shows
  **Wallet registered.** and **On-chain registered** with the transaction hash
- **Merchant key lifecycle** with key prefix, status, rotate/revoke controls, and key history
- **Create a test payment** playground creating a hosted checkout intent, then recent intents
- add an HTTPS webhook endpoint, send a signed test event, and show the delivered delivery with
  **HTTP 200**; the one-time webhook signing secret is masked on screen

**Voiceover:**
> "From there, create a merchant account bound to your settlement wallet and receive a one-time API
> key stored only as an HMAC hash. Your wallet authorizes register_merchant on chain with one
> signed transaction, and COLXPND verifies the merchant_registered event before activating
> payments. Then open the playground to create a hosted checkout intent, and add an HTTPS webhook
> endpoint to send a signed test event. The console also manages key rotation. Webhook deliveries
> are signed with HMAC, record the HTTP response, and can be retried."

### 3:20-3:44 - Developer API and SDK

**Screen:** Developer docs at `/developers`: "Borrowing and checkout as an API.", transaction flow
diagram, quickstart, `@colxpnd/sdk` section with the `sdk-v1.0.0` GitHub release install, endpoints
table, signed replay-protected webhook verification, live contract addresses and network config,
and the "An API key can never move a user's funds." security panel.

**Voiceover:**
> "For developers, everything is exposed as a typed REST API and the official COLXPND SDK, now
> installed from the sdk-v1.0.0 GitHub release. Create payment intents, prepare transactions,
> repay and withdraw quotes, and manage webhooks. The backend adds SEP-53 sessions, same-origin
> checks, SSRF-safe webhooks, and rate limits."

### 3:44-3:54 - Close

**Screen:** Designed end card: "Hold more. Do more.", live URL, live-on-testnet line, links to
GitHub source, `/developers` docs, `/developer` console, and the `sdk-v1.0.0` release.

**Voiceover:**
> "COLXPND is testnet only today, built for mainnet next. Hold more. Do more. Try it live at
> colxpnd-production.up.railway.app."

## Verified proof transactions used in the rendered cut

Current adapter: `CBTMWD2MPOJFQB35OFT2C4EFVNT34OORV4PXGGWN2SVDMGAG2GHA4ILT`

- **Borrow & Pay checkout in the demo store (real Albedo web-wallet signature, current adapter):**
  `c694832b15f9949a993d48c620f512cc311f36c01e394fcabcd0ccdce3a0878f` (ledger `6503977`) -
  34 test USDC, order `NSC-MY8MD3H2-5CED22`, payment `pi_9fc2b3dd3b73a8b7b4f89166` marked `paid`,
  signed `payment.paid` webhook delivered HTTP 200.
- **Self-serve merchant registration via the developer console (Albedo, fresh merchant
  `Orbital Goods Co.`, `mer_f98689e9b37533d64de5`):**
  `6fb6e2165ed81c3dd4b3e65f5a1fda9fbf34443043a8163bc8b5a0e87a3fa2d3` (ledger `6504057`) -
  wallet-signed `register_merchant`, `merchant_registered` event verified, merchant activated,
  playground payment `pi_38d1bf013d29b538a0ea1b7a` / order `PLAY-8MKOJS` created (25 USDC), signed
  webhook test delivered HTTP 200.
- **Earlier demo merchant self-registration (`register_merchant`):**
  `409c846c440e3a2097727169a1d2044a6873105bed6bb6e15efb8ea7ebab600d` (ledger `6421647`) -
  wallet-signed registration, `merchant_registered` event verified.
- **Earlier Borrow & Pay via `@colxpnd/sdk`:**
  `161c1a54ee70356d9073ea57efe13a4372b840d02aed24be18b8cf7fa91c7a18` (ledger `6495366`) -
  0.50 test USDC, payment `pi_90cbf467eee269d8465ddbdb` marked `paid`, signed `payment.paid`
  webhook delivered HTTP 200.
- **Quick Borrow:** `e5e09d05c19779ac277214650c0322cc826916b1fee7bc3e95e6384b3fdde95f`
  (ledger `6366906`).
- **Repay:** `0065156a3c3f080acf8509a4fbedc94c1098caeceec862dc403453055fb098c2`
  (ledger `6369668`).
- **Withdraw collateral:** `55c1adc954f79cc229b90929c0a3d0045082bf8625e38e11f388440978c58f56`
  (ledger `6369670`).
- **Atomic repay + withdraw:** `78326b7acc00a1428f3ce08ba93699a90009990d27f3988cb63be04ebfb8b823`
  (ledger `6369671`).

The Quick Borrow, Repay, Withdraw, and atomic Repay + Withdraw proofs were recorded during the
earlier adapter deployment and remain valid testnet transactions; the Albedo checkout and
self-serve merchant registration above were completed through the current adapter.

## Backup shots if live testnet is slow

- Borrow & Pay proof (current adapter, 34 USDC, Albedo):
  `c694832b15f9949a993d48c620f512cc311f36c01e394fcabcd0ccdce3a0878f` (ledger 6503977).
- Earlier Borrow & Pay proof (current adapter, 0.50 USDC):
  `161c1a54ee70356d9073ea57efe13a4372b840d02aed24be18b8cf7fa91c7a18` (ledger 6495366).
- Direct USDC payment proof:
  `5e560e163824619b8ebc2f483bac593e5badb34afcea501c3221afea77251017` (ledger 6369331).
- Earlier Borrow & Pay proof:
  `ef9ff1399d81fdb4e1b9c12cd0825e29a96f3adecee37c74f7e1289f0e9037d2` (ledger 6369329).

## Short submission description (copy/paste starter)

> COLXPND lets Stellar users borrow test USDC against Blend v2 collateral and pay merchants
> atomically in one transaction. A thin Soroban adapter composes the live Blend TestnetV2 pool with
> the USDC Stellar Asset Contract, sending borrowed USDC directly to the merchant only after an
> attestor-signed order intent is verified. The product includes a consumer app (Quick Borrow,
> Borrow & Pay, repay/withdraw), a demo storefront with hosted checkout links, a merchant dashboard
> with HMAC-signed webhooks, a self-serve developer console with wallet sign-in and on-chain
> merchant registration, and a typed REST API + `@colxpnd/sdk` published via GitHub release.
> Non-custodial by design: the backend prepares unsigned transactions and the user signs with their
> own wallet. Live on Stellar testnet; mainnet next after audit.
