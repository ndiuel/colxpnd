# COLXPND demo video

**File:** [`COLXPND-demo.mp4`](./COLXPND-demo.mp4) — 2:46, 1920×1080, 30 fps, H.264 + AAC  
**Voice:** natural US English male narration (`en-US-AndrewNeural`), with a subtle music bed  
**Captions:** [`COLXPND-demo.srt`](./COLXPND-demo.srt) (upload alongside the video)  
**Poster:** [`COLXPND-demo-poster.jpg`](./COLXPND-demo-poster.jpg)

The video was recorded from the live deployment at
[colxpnd-production.up.railway.app](https://colxpnd-production.up.railway.app) on Stellar testnet.
All amounts are test USDC and test XLM; no real funds are involved. The goal is to eventually host
COLXPND on Stellar mainnet with real USDC and a production Blend v2 pool.

## Chapters

1. **The product** — collateral that keeps earning, Borrow & Pay at checkout, repay and release.
2. **Non-custodial by design** — wallet connect sheet; every transaction is signed in the user's wallet.
3. **Borrow & Pay checkout** — demo store, cart, checkout, and the prepared COLXPND payment widget.
4. **One atomic transaction** — a real testnet Borrow & Pay hash, ledger, merchant credit, and signed webhook.
5. **Full borrowing lifecycle** — Quick Borrow, repay, withdraw, and atomic repay + withdraw proofs.
6. **Merchant dashboard** — payments, settlement totals, on-chain verification, signed webhook deliveries.
7. **Developer API & SDK** — typed REST API, `@colxpnd/sdk`, signed webhooks, live network config.

## Notes

- The video shows the live app and real on-chain proof transactions. It does not automate a browser
  wallet signature; wallet approval is intentionally manual and non-custodial.
- The MP4 and poster are build artifacts and are ignored by Git. The SRT and this README are tracked.
- Links: [live app](https://colxpnd-production.up.railway.app) ·
  [source](https://github.com/ndiuel/colxpnd) · [developer docs](https://colxpnd-production.up.railway.app/developers)
