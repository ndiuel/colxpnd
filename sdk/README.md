# @colxpnd/sdk

Official TypeScript SDK for **COLXPND — Hold More. Do More.**

COLXPND lets users borrow USDC against eligible collateral on an existing Blend v2
lending pool and pay merchants atomically on Stellar. The SDK is a thin, typed client
for the public COLXPND REST API. It has **no access to private keys**: every borrowing,
payment, repayment, and withdrawal transaction is returned unsigned and must be signed
by the user's wallet.

## Install

The package is distributed as a built tarball on GitHub releases (`sdk-v1.0.0`); npm publishing is
deferred for now:

```bash
npm install https://github.com/ndiuel/colxpnd/releases/download/sdk-v1.0.0/colxpnd-sdk-1.0.0.tgz
```

Or build it from this repository:

```bash
npm --prefix sdk install
npm --prefix sdk run build
npm install ./sdk
```

Merchants can create an account and get a testnet API key (`colx_test_...`) through the
self-serve developer console at `/developer` on the COLXPND app: sign in with a Stellar wallet,
create the merchant, sign `register_merchant` from that wallet, then copy the one-time key.

## Quick start

```ts
import { Colxpnd } from "@colxpnd/sdk";

// Server-side: keep merchant API keys out of browsers.
const colxpnd = new Colxpnd({
  apiKey: process.env.COLXPND_API_KEY,
  baseUrl: "https://your-colxpnd-app.example",
});

const quote = await colxpnd.borrowing.quote({
  wallet: "G...",
  collateralAsset: "CDLZ...", // XLM SAC (or any eligible Blend pool reserve)
  collateralAmount: "100",
  borrowAmount: "10",
});

const prepared = await colxpnd.borrowing.prepare({ quoteId: quote.id });
// prepared.xdr is an unsigned Soroban transaction. Sign it in the user's wallet,
// then relay the signed XDR:
const result = await colxpnd.transactions.submit(signedXdr);
```

## Merchant payment (server-side intent creation)

```ts
const payment = await colxpnd.payments.create({
  amount: "100",
  currency: "USDC",
  orderId: "ORDER-1001",
  description: "Northstar Supply Co. order",
});
// Return payment.id to your checkout page, or send payment.checkoutUrl to the
// customer for a ready-made hosted checkout page. Never return your API key.
console.log(payment.checkoutUrl); // https://your-colxpnd-app.example/pay/pi_...
```

## Checkout (browser-safe methods)

```ts
const browser = new Colxpnd({ baseUrl: "https://your-colxpnd-app.example" });

const prepared = await browser.checkout.prepare({
  paymentId: paymentId,
  wallet: userWallet,
  method: "colxpnd", // or "usdc"
  collateralAsset: "CDLZ...",
  collateralAmount: "0", // 0 = borrow against collateral already supplied to Blend
});

const signed = await wallet.signTransaction(prepared.xdr);
let result = await browser.transactions.submit(signed.signedTxXdr);
if (result.transaction.status === "submitted") {
  result = await browser.transactions.waitForTransaction(result.transaction.hash);
}
if (result.payment?.status !== "paid") throw new Error("Payment not confirmed on-chain");
```

## Methods

| Namespace | Methods |
|---|---|
| `borrowing` | `quote`, `prepare` |
| `payments` | `create`, `get`, `list` (requires API key) |
| `checkout` | `getPayment`, `prepare` (browser-safe, bound to a payment intent id) |
| `positions` | `get(wallet)` |
| `repayment` | `quote`, `prepare` |
| `withdraw` | `prepare` |
| `transactions` | `submit`, `get`, `verify`, `list`, `waitForTransaction` |
| `webhooks` | `list`, `create`, `remove`, `retryDelivery` (requires API key) |
| `merchants` | `me` (requires API key) |

## Repayment previews and partial repayments

```ts
const preview = await browser.repayment.quote({
  wallet: userWallet,
  amount: "100", // omit or set repayFull: true to close the full debt
});

console.log({
  principal: preview.summary.principalBefore,
  accruedInterest: preview.summary.accruedInterestBefore,
  repayPrincipal: preview.summary.interest.repayPrincipal,
  repayInterest: preview.summary.interest.repayInterest,
  totalRepay: preview.summary.interest.totalRepay,
  remainingDebt: preview.summary.debtAfter,
  withdrawable: preview.summary.withdrawable, // per-asset max after this repayment
});

// Pass withdrawAsset + withdrawAmount (at most summary.withdrawable) to
// repayment.prepare to repay and release collateral atomically.
```

`repayment.quote` and `repayment.prepare` return the same `summary` shape, so
preview numbers match what is signed. After a partial repayment, `withdrawable`
is recalculated from the remaining debt, Blend collateral factors and health
threshold — it never assumes the full collateral is free.

## Errors

All non-2xx responses throw `ColxpndApiError` with `status`, `code`, `message`, and
optional `details`.

## Security notes

- Keep `apiKey` server-side. Browser checkout flows use only a payment intent id.
- Never ask a user to paste a seed phrase or private key.
- Always verify `result.payment.status === "paid"` (or your signed webhook) before
  fulfilling an order. A successful submission is not a confirmed payment.
