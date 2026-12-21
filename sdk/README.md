# @colxpnd/sdk

Official TypeScript SDK for **COLXPND — Hold More. Do More.**

COLXPND lets users borrow USDC against eligible collateral on an existing Blend v2
lending pool and pay merchants atomically on Stellar. The SDK is a thin, typed client
for the public COLXPND REST API. It has **no access to private keys**: every borrowing,
payment, repayment, and withdrawal transaction is returned unsigned and must be signed
by the user's wallet.

## Install

```bash
npm install @colxpnd/sdk
```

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
// Return payment.id to your checkout page (never return your API key).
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
| `repayment` | `prepare` |
| `withdraw` | `prepare` |
| `transactions` | `submit`, `get`, `verify`, `list`, `waitForTransaction` |
| `webhooks` | `list`, `create`, `remove`, `retryDelivery` (requires API key) |
| `merchants` | `me` (requires API key) |

## Errors

All non-2xx responses throw `ColxpndApiError` with `status`, `code`, `message`, and
optional `details`.

## Security notes

- Keep `apiKey` server-side. Browser checkout flows use only a payment intent id.
- Never ask a user to paste a seed phrase or private key.
- Always verify `result.payment.status === "paid"` (or your signed webhook) before
  fulfilling an order. A successful submission is not a confirmed payment.
