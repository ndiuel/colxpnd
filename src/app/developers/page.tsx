import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Braces,
  CheckCircle2,
  Code2,
  ExternalLink,
  KeyRound,
  Layers,
  LockKeyhole,
  Package,
  ShieldCheck,
  SquareTerminal,
  Terminal,
  Webhook,
  Zap,
} from 'lucide-react';
import { getConfig } from '@/lib/config';
import { Card, Pill } from '@/components/ui';
import { CopyButton } from '@/components/copy-button';

export const dynamic = 'force-dynamic';

const SDK_TARBALL_URL =
  'https://github.com/ndiuel/colxpnd/releases/download/sdk-v1.0.0/colxpnd-sdk-1.0.0.tgz';

export const metadata: Metadata = {
  title: 'Developer API & SDK',
  description: 'COLXPND public REST API, @colxpnd/sdk, checkout integration and signed webhooks for Stellar merchants and wallets.',
};

function Code({ children, label }: { children: string; label?: string }) {
  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-white/10 bg-[#0d1216] shadow-soft">
      {label && (
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
          <span className="min-w-0 truncate font-mono text-[11px] font-bold uppercase tracking-wider text-[#8fa39a]">{label}</span>
          <CopyButton value={children} label="Copy" />
        </div>
      )}
      <pre className="w-full max-w-full overflow-x-auto p-4 font-mono text-[12px] leading-relaxed text-[#dbe6df] sm:p-5 sm:text-[12.5px]"><code>{children}</code></pre>
    </div>
  );
}

const QUICKSTART_SERVER = `import { Colxpnd } from "@colxpnd/sdk";

// Server-side only: keep your merchant API key out of the browser.
const colxpnd = new Colxpnd({
  apiKey: process.env.COLXPND_API_KEY,
  baseUrl: "https://your-colxpnd-app.example",
});

// 1. Create a payment intent bound to merchant, amount, order ref and expiry.
const payment = await colxpnd.payments.create(
  {
    amount: "64.00",
    currency: "USDC",
    orderId: "ORDER-1001",
    description: "Transit Tech Pouch",
  },
  { idempotencyKey: "ORDER-1001" },
);

// Return payment.id to your checkout page, or send the hosted pay link
// directly — no checkout UI to build. Never expose your API key.
console.log(payment.id, payment.status, payment.checkoutUrl, payment.expiresAt);`;

const QUICKSTART_BROWSER = `import { Colxpnd } from "@colxpnd/sdk";
import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit";

const colxpnd = new Colxpnd({ baseUrl: "https://your-colxpnd-app.example" });

// 2. Prepare an unsigned atomic borrow-and-pay transaction.
const prepared = await colxpnd.checkout.prepare({
  paymentId: paymentId,
  wallet: userAddress,
  method: "colxpnd",            // or "usdc" to pay from wallet balance
  collateralAsset: "CDLZ...",   // any eligible Blend pool reserve
  collateralAmount: "0",        // 0 = use collateral already supplied
});

// 3. The user signs in their own wallet. The SDK never sees a private key.
const { signedTxXdr } = await StellarWalletsKit.signTransaction(prepared.xdr, {
  address: userAddress,
  networkPassphrase: prepared.networkPassphrase,
});

// 4. Relay the signed transaction and wait for on-chain verification.
let result = await colxpnd.transactions.submit(signedTxXdr);
if (result.transaction.status === "submitted") {
  result = await colxpnd.transactions.waitForTransaction(result.transaction.hash);
}
if (result.payment?.status !== "paid") {
  throw new Error("Order is not paid until verified on-chain.");
}`;

const QUOTE_EXAMPLE = `const quote = await colxpnd.borrowing.quote({
  wallet: "G...",
  collateralAsset: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC", // XLM SAC
  collateralAmount: "120",
  borrowAmount: "25",
});

console.log({
  healthFactor: quote.position.healthFactorAfter,
  borrowApr: quote.borrow.borrowApr,
  collateralValueUsd: quote.collateral.valueUsd,
  warnings: quote.warnings,
});

const prepared = await colxpnd.borrowing.prepare({ quoteId: quote.id });
// prepared.xdr -> user signs -> transactions.submit(signedXdr)`;

const WEBHOOK_VERIFY = `import crypto from "node:crypto";

const timestamp = req.headers["x-colxpnd-timestamp"];
const signature = req.headers["x-colxpnd-signature"]; // "t=...,v1=..."
const expected = crypto
  .createHmac("sha256", process.env.COLXPND_WEBHOOK_SECRET)
  .update(timestamp + "." + rawBody)
  .digest("hex");

// Reject if timestamp is more than 5 minutes old (replay protection),
// compare with timingSafeEqual, and de-duplicate on X-Colxpnd-Event-Id.`;

const ENDPOINTS: Array<[string, string, string, string]> = [
  ['POST', '/api/v1/quotes', 'Public', 'Estimate collateral, health factor and borrowing APR from live Blend state. Persists a 2-minute quote.'],
  ['POST', '/api/v1/borrow/prepare', 'Public', 'Re-validate a quote, simulate and return an unsigned Quick Borrow Soroban transaction.'],
  ['GET', '/api/v1/positions?wallet=G...', 'Public', 'Live collateral, debt, health factor, balances, supported reserves and recent transactions.'],
  ['POST', '/api/v1/repay/quote', 'Public', 'Preview principal vs accrued interest, remaining debt, post-repay health factor and the collateral amount withdrawable after a full or partial repayment.'],
  ['POST', '/api/v1/repay/prepare', 'Public', 'Prepare full or partial repayment, optionally with collateral withdrawal capped by post-repay health, in one transaction.'],
  ['POST', '/api/v1/withdraw/prepare', 'Public', 'Prepare a collateral-only withdrawal transaction.'],
  ['POST', '/api/v1/payments', 'Merchant key + Idempotency-Key', 'Create a payment intent bound to order ref, amount, currency, expiry and optional customer wallet. Response includes a hosted checkoutUrl.'],
  ['GET', '/api/v1/payments', 'Merchant key', 'List this merchant’s payment intents.'],
  ['GET', '/api/v1/payments/:id', 'Merchant key', 'Retrieve one payment intent with ownership check.'],
  ['POST', '/api/v1/payments/:id/prepare', 'Public (intent id)', 'Prepare an unsigned atomic borrow-and-pay or USDC transfer transaction for checkout.'],
  ['GET', '/api/v1/payments/:id/status', 'Public (intent id)', 'Sanitized payment status for the checkout widget.'],
  ['GET', '/pay/:paymentId', 'Public', 'Hosted payment link generated from a payment intent (payment.checkoutUrl). Customers pay with COLXPND or USDC with no merchant UI code.'],
  ['POST', '/api/v1/transactions', 'Public', 'Submit a signed XDR, verify adapter events + USDC transfer, update payment status, trigger webhooks.'],
  ['GET', '/api/v1/transactions/:hash', 'Public', 'Refresh and verify a transaction from Stellar RPC.'],
  ['GET', '/api/v1/transactions?wallet=G...', 'Public', 'Recorded COLXPND transaction history for a wallet.'],
  ['GET / POST / DELETE', '/api/v1/webhooks', 'Merchant key', 'Manage signed webhook endpoints and view deliveries.'],
  ['POST', '/api/v1/webhooks/deliveries/:id/retry', 'Merchant key', 'Re-deliver a failed webhook with a fresh signature timestamp.'],
  ['GET / POST', '/api/developer/auth/challenge · /verify', 'Wallet signature', 'Developer console sign-in: request a single-use challenge, sign it with the merchant wallet and receive an HttpOnly session cookie.'],
  ['POST', '/api/developer/merchant', 'Wallet session', 'Self-serve merchant creation bound to the signed-in settlement wallet. Returns a one-time colx_test_ API key.'],
  ['POST', '/api/developer/merchant/register/prepare · /submit', 'Wallet session', 'Prepare an unsigned register_merchant transaction and submit the wallet-signed XDR; verified on-chain before merchant activation.'],
  ['POST', '/api/developer/api-key/rotate · /revoke', 'Wallet session', 'Rotate or revoke the merchant API key immediately, with key lifecycle history and audit events.'],
  ['GET / POST', '/api/developer/payments', 'Wallet session', 'Payment playground and recent intents for the signed-in merchant, including hosted checkout links.'],
  ['GET / POST / DELETE', '/api/developer/webhooks', 'Wallet session', 'Manage webhook endpoints, send signed webhook.test events, inspect deliveries and retry failed deliveries.'],
  ['GET', '/api/health', 'Public', 'Health check for Railway and uptime monitors.'],
];

export default function DevelopersPage() {
  const c = getConfig();
  const baseUrl = c.appUrl.replace(/\/$/, '');
  const addresses = [
    { label: 'Network', value: c.isTestnet ? 'Stellar Testnet' : 'Stellar Mainnet', copy: false },
    { label: 'Network passphrase', value: c.networkPassphrase, copy: true },
    { label: 'Soroban RPC', value: c.rpcUrl, copy: true },
    { label: 'Horizon', value: c.horizonUrl, copy: true },
    { label: 'Blend pool', value: c.poolAddress, copy: true },
    { label: 'USDC contract (SAC)', value: c.usdcAddress, copy: true },
    { label: 'USDC classic issuer', value: c.usdcIssuer, copy: true },
    { label: 'COLXPND adapter', value: c.adapterAddress, copy: true },
  ];

  return (
    <div>
      <section className="page-wrap pt-8 sm:pt-12">
        <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
          <div className="min-w-0">
            <Pill tone="lime" className="mb-4"><Code2 className="h-3.5 w-3.5" /> Developer platform</Pill>
            <h1 className="text-balance text-4xl font-extrabold leading-[0.98] tracking-tight sm:text-6xl">
              Borrowing and checkout as an API.
            </h1>
            <p className="mt-5 max-w-xl text-lg font-medium leading-relaxed text-ink-soft">
              Everything the COLXPND app does is available to other wallets, apps and merchants. Create payment intents server-side, prepare unsigned Soroban transactions, let users sign in their own wallet, and rely on on-chain verification before fulfilling an order.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Pill tone="brand"><Braces className="h-3.5 w-3.5" /> REST API</Pill>
              <Pill tone="brand"><Package className="h-3.5 w-3.5" /> @colxpnd/sdk</Pill>
              <Pill tone="brand"><Webhook className="h-3.5 w-3.5" /> Signed webhooks</Pill>
              <Pill tone="brand"><Layers className="h-3.5 w-3.5" /> Checkout widget</Pill>
            </div>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/developer" className="btn-primary">Open developer console <ArrowRight className="h-4 w-4" /></Link>
              <Link href="/merchant" className="btn-secondary">View merchant dashboard</Link>
              <Link href="/store" className="btn-secondary">Open demo store</Link>
            </div>
            <div className="mt-5 flex min-w-0 items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3 font-mono text-sm text-ink-soft">
              <Terminal className="h-4 w-4 shrink-0 text-brand dark:text-lime" />
              <span className="min-w-0 flex-1 truncate">Base URL: {baseUrl}</span>
              <CopyButton value={baseUrl} />
            </div>
          </div>

          <Card className="min-w-0 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="label">Why developers integrate</div>
                <h2 className="mt-1 text-2xl font-extrabold">No lending logic to rebuild</h2>
              </div>
              <Zap className="h-6 w-6 shrink-0 text-brand dark:text-lime" />
            </div>
            <div className="mt-5 space-y-3">
              {[
                { icon: <ShieldCheck className="h-4 w-4" />, title: 'Atomic borrow & pay', body: 'One Soroban transaction supplies collateral (optional), borrows USDC and pays the merchant. Failure reverts everything.' },
                { icon: <LockKeyhole className="h-4 w-4" />, title: 'Non-custodial by construction', body: 'The API only returns unsigned XDR. The user remains transaction source, fee payer and authorizer.' },
                { icon: <KeyRound className="h-4 w-4" />, title: 'Self-serve merchant onboarding', body: 'Merchants sign in with their wallet, create a merchant account, register on-chain from their own wallet and manage API keys in the developer console. No admin approval is needed.' },
                { icon: <CheckCircle2 className="h-4 w-4" />, title: 'Verified settlement', body: 'Orders are marked paid only after adapter events and the pool → merchant USDC transfer are verified on-chain.' },
              ].map((item) => (
                <div key={item.title} className="flex items-start gap-3 rounded-2xl border border-line bg-surface2 p-3.5">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-lime/40 text-ink dark:bg-lime/20 dark:text-lime">{item.icon}</span>
                  <div>
                    <div className="font-extrabold">{item.title}</div>
                    <div className="mt-0.5 text-sm font-medium leading-snug text-muted">{item.body}</div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </section>

      <section id="quickstart" className="page-wrap mt-16 scroll-mt-24">
        <div className="mb-5">
          <div className="label">Quick start</div>
          <h2 className="mt-1 text-3xl font-extrabold sm:text-4xl">From cart to on-chain settlement</h2>
        </div>
        <div className="surface-note mb-5 flex flex-col gap-3 leading-relaxed sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <span className="font-extrabold text-ink">No code to get started?</span> Open the self-serve{' '}
            <Link href="/developer" className="link">developer console</Link>: sign in with your merchant wallet, create a merchant account, register it on-chain from your own wallet, reveal an API key once, create a test payment and send signed webhook events.
          </div>
          <Link href="/developer" className="btn-primary btn-sm shrink-0">
            <SquareTerminal className="h-4 w-4" /> Open console <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0">
            <div className="mb-2 flex items-start gap-2 text-sm font-extrabold"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs text-paper dark:bg-lime dark:text-ink">1</span> <span>Server — create the payment intent</span></div>
            <Code label="merchant-server.ts">{QUICKSTART_SERVER}</Code>
          </div>
          <div className="min-w-0">
            <div className="mb-2 flex items-start gap-2 text-sm font-extrabold"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs text-paper dark:bg-lime dark:text-ink">2</span> <span>Browser — prepare, sign, submit, verify</span></div>
            <Code label="checkout.ts">{QUICKSTART_BROWSER}</Code>
          </div>
        </div>
        <div className="mt-4 surface-note leading-relaxed">
          <span className="font-extrabold text-ink">Hosted payment links.</span> Every <code className="font-mono text-xs">POST /api/v1/payments</code> response includes <code className="font-mono text-xs">checkoutUrl</code> (for example <code className="font-mono text-xs break-all">{baseUrl}/pay/pi_…</code>). Share that link and the customer gets a complete public checkout page with no merchant integration code; the page only needs the unguessable payment intent id.
        </div>
        <div className="mt-3 surface-note leading-relaxed">
          The demo store checkout (<code className="font-mono text-xs">/store/checkout</code>) renders the same reusable <code className="font-mono text-xs">ColxpndCheckout</code> widget (<code className="font-mono text-xs">src/components/colxpnd-checkout.tsx</code>) and talks to the same public API using <code className="font-mono text-xs">@colxpnd/sdk</code>. Its live API usage panel shows each real request: server-side intent creation, public prepare, signed submission and on-chain verification. An external merchant needs to add the SDK, host the widget, use the hosted link, or build their own UI, and keep their API key server-side.
        </div>
        <div className="mt-3 surface-note leading-relaxed">
          <span className="font-extrabold text-ink">Repayment previews.</span> <code className="font-mono text-xs">POST /api/v1/repay/quote</code> and <code className="font-mono text-xs">/repay/prepare</code> return a <code className="font-mono text-xs">summary</code> with principal and accrued interest before and applied to the repayment, remaining debt, health factor before/after, and <code className="font-mono text-xs">withdrawable[]</code> — the maximum collateral per asset that keeps the remaining debt above the 1.01 health threshold after that repayment. Partial repayments never unlock the full collateral backing the remaining debt.
        </div>
      </section>

      <section id="sdk" className="page-wrap mt-16 scroll-mt-24">
        <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="min-w-0">
            <div className="label">SDK</div>
            <h2 className="mt-1 text-3xl font-extrabold sm:text-4xl">@colxpnd/sdk</h2>
            <p className="mt-3 text-[1.02rem] font-medium leading-relaxed text-muted">
              A typed, dependency-free TypeScript client for the API. Browser-safe methods never take an API key; the SDK cannot access user private keys and never signs transactions.
            </p>
            <div className="mt-5 rounded-2xl border border-line bg-surface p-4">
              <div className="label mb-2">Install from the GitHub release</div>
              <div className="flex flex-col gap-2 rounded-xl bg-surface2 px-3 py-2.5 font-mono text-xs sm:flex-row sm:items-center sm:justify-between sm:text-sm">
                <code className="min-w-0 break-all">npm install {SDK_TARBALL_URL}</code>
                <CopyButton value={`npm install ${SDK_TARBALL_URL}`} />
              </div>
              <div className="mt-2 text-xs font-semibold leading-relaxed text-muted">
                The built <code className="font-mono">colxpnd-sdk-1.0.0.tgz</code> package is attached to the{' '}
                <a href="https://github.com/ndiuel/colxpnd/releases/tag/sdk-v1.0.0" target="_blank" rel="noreferrer" className="link">
                  sdk-v1.0.0 GitHub release <ExternalLink className="inline h-3 w-3" />
                </a>. Published to GitHub releases for now; npm publishing is deferred. It is also built from <code className="font-mono">sdk/</code> in this repository (<code className="font-mono">npm install ./sdk</code>).
              </div>
            </div>
            <div className="mt-4 grid gap-2 text-sm font-semibold sm:grid-cols-2">
              {['borrowing.quote', 'borrowing.prepare', 'payments.create', 'payments.get', 'checkout.prepare', 'checkout.getPayment', 'positions.get', 'repayment.quote', 'repayment.prepare', 'withdraw.prepare', 'transactions.submit', 'transactions.verify', 'webhooks.create'].map((m) => (
                <div key={m} className="min-w-0 break-all rounded-xl border border-line bg-surface px-3 py-2 font-mono text-xs text-ink-soft">{m}</div>
              ))}
            </div>
            <div className="mt-4">
              <a href="https://github.com/ndiuel/colxpnd/blob/main/sdk/README.md" target="_blank" rel="noreferrer" className="link inline-flex items-center gap-1.5 text-sm">SDK README <ExternalLink className="h-3.5 w-3.5" /></a>
            </div>
          </div>
          <div className="min-w-0">
            <Code label="quick-borrow.ts">{QUOTE_EXAMPLE}</Code>
          </div>
        </div>
      </section>

      <section id="api" className="page-wrap mt-16 scroll-mt-24">
        <div className="mb-5">
          <div className="label">REST API</div>
          <h2 className="mt-1 text-3xl font-extrabold sm:text-4xl">Endpoints</h2>
          <p className="mt-2 max-w-2xl text-[1.02rem] font-medium leading-relaxed text-muted">
            JSON request/response bodies. Errors use <code className="rounded bg-surface2 px-1.5 py-0.5 font-mono text-xs">{'{ error: { code, message, details } }'}</code>. Merchant routes accept <code className="rounded bg-surface2 px-1.5 py-0.5 font-mono text-xs">Authorization: Bearer &lt;api-key&gt;</code>; browser-safe routes use only an unguessable payment intent id.
          </p>
        </div>
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-muted">
                  <th className="px-5 py-3.5">Method</th>
                  <th className="px-4 py-3.5">Path</th>
                  <th className="px-4 py-3.5">Auth</th>
                  <th className="px-5 py-3.5">Purpose</th>
                </tr>
              </thead>
              <tbody>
                {ENDPOINTS.map(([method, path, auth, purpose]) => (
                  <tr key={`${method}-${path}`} className="table-row-hover border-b border-line/60 align-top last:border-0">
                    <td className="whitespace-nowrap px-5 py-3.5"><span className="rounded-md bg-ink px-2 py-1 font-mono text-[11px] font-bold text-lime dark:bg-lime dark:text-ink">{method}</span></td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs font-semibold text-ink">{path}</td>
                    <td className="px-4 py-3.5 text-xs font-bold text-muted">{auth}</td>
                    <td className="px-5 py-3.5 text-sm font-medium leading-snug text-ink-soft">{purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>

      <section id="webhooks" className="page-wrap mt-16 scroll-mt-24">
        <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
          <div className="min-w-0">
            <div className="label">Webhooks</div>
            <h2 className="mt-1 text-3xl font-extrabold sm:text-4xl">Signed, timestamped, replay-protected</h2>
            <p className="mt-3 text-[1.02rem] font-medium leading-relaxed text-muted">
              Register a webhook with <code className="font-mono text-xs">POST /api/v1/webhooks</code> or in the <Link href="/developer" className="link">developer console</Link>. The signing secret is returned once. COLXPND sends <code className="font-mono text-xs">payment.paid</code>, <code className="font-mono text-xs">payment.failed</code> and testable <code className="font-mono text-xs">webhook.test</code> events with retry support.
            </p>
            <div className="mt-5 space-y-2.5">
              {[
                ['X-Colxpnd-Signature', 't=<unix-seconds>,v1=<hmac-sha256(secret, "<t>.<raw-body>")>'],
                ['X-Colxpnd-Timestamp', 'Unix seconds; reject requests older than 5 minutes'],
                ['X-Colxpnd-Event-Id', 'Stable event id — de-duplicate deliveries'],
                ['X-Colxpnd-Event-Type', 'payment.paid, payment.failed or webhook.test'],
              ].map(([h, desc]) => (
                <div key={h} className="rounded-2xl border border-line bg-surface p-3.5">
                  <div className="font-mono text-xs font-bold text-ink">{h}</div>
                  <div className="mt-1 text-sm font-medium text-muted">{desc}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 surface-note">
              The demo merchant’s webhook points to <code className="font-mono text-xs">/api/demo/webhook</code>, which verifies the HMAC, checks timestamp freshness and acknowledges valid events with HTTP 200. Delivery attempts are visible on the merchant dashboard.
            </div>
          </div>
          <div className="min-w-0">
            <Code label="verify-webhook.ts">{WEBHOOK_VERIFY}</Code>
          </div>
        </div>
      </section>

      <section id="testnet" className="page-wrap mt-16 scroll-mt-24">
        <div className="mb-5">
          <div className="label">Testnet deployment</div>
          <h2 className="mt-1 text-3xl font-extrabold sm:text-4xl">Live contract addresses & network config</h2>
          <p className="mt-2 max-w-2xl text-[1.02rem] font-medium leading-relaxed text-muted">
            All values are configured through environment variables (<code className="font-mono text-xs">.env.example</code>). Testnet assets have no real value. Testnet USDC is the Blend test asset, not Circle USDC.
          </p>
        </div>
        <Card className="overflow-hidden">
          <div className="divide-y divide-line">
            {addresses.map((row) => (
              <div key={row.label} className="flex flex-col gap-1.5 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <span className="text-sm font-bold text-muted">{row.label}</span>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="break-all font-mono text-xs font-semibold text-ink">{row.value || 'Not configured'}</span>
                  {row.copy && row.value && <CopyButton value={row.value} />}
                </div>
              </div>
            ))}
          </div>
        </Card>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="surface-note"><span className="font-extrabold text-ink">XLM SAC</span><div className="mt-1 break-all font-mono text-[11px]">CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC</div></div>
          <div className="surface-note"><span className="font-extrabold text-ink">wETH SAC</span><div className="mt-1 break-all font-mono text-[11px]">CAZAQB3D7KSLSNOSQKYD2V4JP5V2Y3B4RDJZRLBFCCIXDCTE3WHSY3UE</div></div>
          <div className="surface-note"><span className="font-extrabold text-ink">wBTC SAC</span><div className="mt-1 break-all font-mono text-[11px]">CAP5AMC2OHNVREO66DFIN6DHJMPOBAJ2KCDDIMFBR7WWJH5RZBFM3UEI</div></div>
        </div>
      </section>

      <section id="security" className="page-wrap mt-16">
        <div className="overflow-hidden rounded-[2rem] border border-line bg-ink p-7 text-paper sm:p-10 dark:bg-[#0e1215]">
          <div className="grid gap-8 lg:grid-cols-[1fr_1fr]">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.18em] text-lime">Security model</div>
              <h2 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">An API key can never move a user&apos;s funds.</h2>
              <p className="mt-4 text-[1.02rem] font-medium leading-relaxed text-paper/70">
                API keys authenticate merchants creating payment intents. They never authorize borrowing. Every borrowing, payment, repayment and withdrawal transaction requires the user&apos;s own wallet signature, and the user remains the transaction source and fee payer.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {['User-signed Soroban XDR', 'Ed25519-attested payment intents', 'On-chain merchant registry', 'Unique order settlement', 'Server-side cart pricing', 'Idempotency keys', 'Rate limiting', 'Timestamped HMAC webhooks'].map((tag) => (
                  <span key={tag} className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-paper/85">{tag}</span>
                ))}
              </div>
            </div>
            <div className="min-w-0 overflow-x-auto rounded-3xl border border-white/10 bg-white/[0.04] p-5 font-mono text-[11px] leading-relaxed text-paper/75 sm:text-xs">
              <div className="text-lime">// Atomic borrow-and-pay, in one transaction</div>
              <div className="mt-3">User wallet <span className="text-paper/40">→</span> signs <span className="text-paper">adapter.borrow_and_pay</span></div>
              <div className="mt-1">Adapter <span className="text-paper/40">→</span> verifies user auth, merchant, signed intent, expiry, unused order ref</div>
              <div className="mt-1">Adapter <span className="text-paper/40">→</span> BlendPool.submit(from=user, spender=user, to=merchant, [</div>
              <div className="ml-5 mt-1">SupplyCollateral(asset, amount), <span className="text-paper/40">// optional</span></div>
              <div className="ml-5">Borrow(USDC, amount) <span className="text-paper/40">// pool transfers USDC → merchant</span></div>
              <div>])</div>
              <div className="mt-3 text-lime">// Any failure reverts the whole transaction</div>
              <div>Backend <span className="text-paper/40">→</span> verifies SUCCESS + adapter event + USDC transfer</div>
              <div>Backend <span className="text-paper/40">→</span> marks order paid, emits signed webhook</div>
            </div>
          </div>
        </div>
        <p className="mt-6 text-center text-xs font-semibold text-muted">
          More detail: <code className="font-mono">ARCHITECTURE.md</code>, <code className="font-mono">README.md</code> and the <a href="https://github.com/ndiuel/colxpnd/blob/main/sdk/README.md" target="_blank" rel="noreferrer" className="underline underline-offset-2">SDK README</a> in the repository.
        </p>
      </section>
    </div>
  );
}
