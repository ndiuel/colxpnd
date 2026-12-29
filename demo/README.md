# COLXPND demo video

- **File:** [`COLXPND-demo.mp4`](./COLXPND-demo.mp4) - 3:19, 1920x1080, 30 fps, H.264 + AAC
- **Voice:** natural US English male narration (`en-US-AndrewNeural`), with a subtle music bed
- **Captions:** [`COLXPND-demo.srt`](./COLXPND-demo.srt) (upload alongside the video)
- **Poster:** [`COLXPND-demo-poster.jpg`](./COLXPND-demo-poster.jpg)

The video was recorded from the live deployment at
[colxpnd-production.up.railway.app](https://colxpnd-production.up.railway.app) on Stellar testnet.
All amounts are test USDC and test XLM; no real funds are involved. The goal is to eventually host
COLXPND on Stellar mainnet with real USDC and a production Blend v2 pool.

## Chapters

1. **Intro + the product** (0:00) - collateral that keeps earning, Borrow & Pay at checkout, repay and release.
2. **Non-custodial by design** (0:18) - wallet connect sheet; every transaction is prepared unsigned and signed in the user's wallet.
3. **Borrow & Pay checkout** (0:37) - demo store, cart, checkout, prepared payment widget, hosted pay link, and the live API usage trace.
4. **One atomic transaction** (1:03) - a fresh testnet Borrow & Pay proof through the current adapter, with ledger, merchant settlement, verification steps, and signed webhook delivery.
5. **Full borrowing lifecycle** (1:24) - Quick Borrow, repay with interest breakdown, withdraw, and atomic repay + withdraw proofs.
6. **Merchant dashboard, hosted checkout & webhooks** (1:45) - payments, settlement totals, hosted checkout page, on-chain verification, and signed webhook deliveries with retry.
7. **Self-serve onboarding** (2:09) - developer console wallet sign-in using a single-use SEP-53 challenge; no admin approval required.
8. **Developer console** (2:22) - on-chain registered merchant, API key lifecycle, payment playground, recent intents, and signed webhook testing.
9. **Developer API & SDK** (2:44) - typed REST API, `@colxpnd/sdk` installed from the `sdk-v1.0.0` GitHub release, webhooks, testnet configuration, and security model.
10. **Close** (3:09) - live URL, repo, docs, console, and SDK release links.

## Notes

- The video shows the live app and real on-chain proof transactions. It does not automate a browser
  wallet signature; wallet approval is intentionally manual and non-custodial, so the recorded
  wallet modal is shown without approving a transaction.
- No API keys, secret keys, seed phrases, or `.env` values appear on screen.
- The MP4 and poster are build artifacts and are ignored by Git. The SRT and this README are tracked.
- Links: [live app](https://colxpnd-production.up.railway.app) -
  [source](https://github.com/ndiuel/colxpnd) -
  [developer docs](https://colxpnd-production.up.railway.app/developers) -
  [developer console](https://colxpnd-production.up.railway.app/developer) -
  [SDK release](https://github.com/ndiuel/colxpnd/releases/tag/sdk-v1.0.0)
