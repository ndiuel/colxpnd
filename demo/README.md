# COLXPND demo video

- **File:** [`COLXPND-demo.mp4`](./COLXPND-demo.mp4) - 3:54, 1920x1080, 30 fps, H.264 + AAC
- **Voice:** natural US English male narration (`en-US-AndrewNeural`), with a subtle music bed
- **Captions:** [`COLXPND-demo.srt`](./COLXPND-demo.srt) (upload alongside the video)
- **Poster:** [`COLXPND-demo-poster.jpg`](./COLXPND-demo-poster.jpg)

The video was recorded from the live deployment at
[colxpnd-production.up.railway.app](https://colxpnd-production.up.railway.app) on Stellar testnet.
All amounts are test USDC and test XLM; no real funds are involved. The goal is to eventually host
COLXPND on Stellar mainnet with real USDC and a production Blend v2 pool.

## Chapters

1. **Intro + the product** (0:00) - collateral that keeps earning, Borrow & Pay at checkout, repay and release.
2. **Non-custodial onboarding with Albedo** (0:18) - connect wallet sheet, Albedo web-wallet connect popup, and live Blend portfolio; every transaction is prepared unsigned and signed in the user's wallet.
3. **Borrow & Pay checkout with Albedo** (0:42) - demo store, cart, checkout, Albedo connection, real `borrow_and_pay` signature, verified on-chain receipt with ledger, and live API usage trace.
4. **One atomic transaction** (1:22) - a fresh testnet Borrow & Pay proof through the current adapter (34 USDC, ledger 6503977), with merchant settlement, verification steps, and signed webhook delivery.
5. **Full borrowing lifecycle** (1:42) - Quick Borrow, repay with interest breakdown, withdraw, and atomic repay + withdraw proofs.
6. **Merchant dashboard, hosted checkout & webhooks** (2:03) - payments, settlement totals, hosted checkout page, on-chain verification, and signed webhook deliveries with retry.
7. **Self-serve onboarding** (2:27) - developer console Albedo connect and single-use challenge signature creating an HttpOnly session; no admin approval required.
8. **Developer console** (2:46) - fresh merchant creation with masked one-time API key, Albedo-signed `register_merchant` registration (ledger 6504057), key lifecycle, payment playground hosted checkout intent, and signed webhook test delivered HTTP 200.
9. **Developer API & SDK** (3:20) - typed REST API, `@colxpnd/sdk` installed from the `sdk-v1.0.0` GitHub release, webhooks, testnet configuration, and security model.
10. **Close** (3:44) - live URL, repo, docs, console, and SDK release links.

## Notes

- The video shows the live app and real on-chain proof transactions. Recorded wallet approvals
  use disposable fresh testnet accounts in the Albedo web wallet (no extension required), so no
  real funds or production merchant secret are involved.
- No API keys, webhook secrets, secret keys, seed phrases, or `.env` values appear on screen:
  one-time key and signing-secret values are masked.
- The MP4, SRT, and poster are included in the repository so judges can download and watch the demo directly.
- Submission logos exported from `src/app/icon.svg`: [`colxpnd-logo.png`](./colxpnd-logo.png)
  (1024x1024, 32.5 KB) and [`colxpnd-logo-512.png`](./colxpnd-logo-512.png) (512x512).
- Links: [live app](https://colxpnd-production.up.railway.app) -
  [source](https://github.com/ndiuel/colxpnd) -
  [developer docs](https://colxpnd-production.up.railway.app/developers) -
  [developer console](https://colxpnd-production.up.railway.app/developer) -
  [SDK release](https://github.com/ndiuel/colxpnd/releases/tag/sdk-v1.0.0)
