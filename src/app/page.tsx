'use client';

import Link from 'next/link';
import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  CircleDollarSign,
  Clock,
  CreditCard,
  ExternalLink,
  HandCoins,
  Layers,
  LockKeyhole,
  ReceiptText,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Wallet,
  Zap,
} from 'lucide-react';
import { useWallet } from '@/components/wallet-provider';
import { OnboardingActions } from '@/components/onboarding-actions';
import { AssetIcon } from '@/components/asset-icon';
import { Alert, Card, EmptyState, HealthMeter, Pill, SectionHeading, Spinner, StatusBadge } from '@/components/ui';
import { usePositions } from '@/lib/client/use-positions';
import { formatSmartAmount, formatUnits, formatUsd, shortAddress } from '@/lib/amount';
import { kindLabel } from '@/lib/sdk-client';
import type { PositionOverview, TransactionView } from '@colxpnd/sdk';

function Landing({ onConnect, connecting }: { onConnect: () => void; connecting: boolean }) {
  return (
    <div>
      <section className="page-wrap pt-10 sm:pt-16">
        <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="animate-rise">
            <Pill tone="lime" className="mb-5">
              <Sparkles className="h-3.5 w-3.5" /> Collateral · Exchange · Spend
            </Pill>
            <h1 className="text-balance text-[3.4rem] font-extrabold leading-[0.95] tracking-tight sm:text-[4.6rem] lg:text-[5.2rem]">
              Hold more.
              <br />
              <span className="relative inline-block">
                Do more.
                <span className="absolute -bottom-1 left-0 -z-10 h-3 w-full rounded-full bg-lime sm:h-4 dark:bg-lime/25" />
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-lg font-medium leading-relaxed text-ink-soft sm:text-xl">
              Unlock spending power from the assets you already hold. Borrow USDC against eligible collateral on Blend and pay merchants in one atomic Stellar transaction — without selling your position.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button type="button" onClick={onConnect} disabled={connecting} className="btn-primary px-6 py-3.5 text-lg">
                {connecting ? <Spinner className="h-5 w-5" /> : <Wallet className="h-5 w-5" />}
                {connecting ? 'Connecting…' : 'Connect wallet'}
              </button>
              <Link href="/store" className="btn-secondary px-6 py-3.5 text-lg">
                <Store className="h-5 w-5" /> Try the demo store
              </Link>
            </div>
            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold text-muted">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-ok" /> Non-custodial</span>
              <span className="inline-flex items-center gap-1.5"><LockKeyhole className="h-4 w-4 text-ok" /> You sign every transaction</span>
              <span className="inline-flex items-center gap-1.5"><Zap className="h-4 w-4 text-ok" /> Live on Stellar testnet</span>
            </div>
          </div>

          <div className="animate-rise [animation-delay:120ms]">
            <div className="relative mx-auto max-w-md">
              <div className="hero-grid absolute -inset-4 -z-10 rounded-[2.5rem] opacity-60 sm:-inset-6 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
              <Card className="relative overflow-hidden p-6 sm:p-7">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="label">One atomic transaction</div>
                    <div className="mt-1 text-2xl font-extrabold">Borrow. Pay. Done.</div>
                  </div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-lime text-on-accent">
                    <Zap className="h-5 w-5" />
                  </div>
                </div>

                <div className="mt-6 space-y-2.5">
                  <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface2 p-3.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ink text-paper dark:bg-lime/15 dark:text-lime"><Layers className="h-5 w-5" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="text-base font-extrabold">Your eligible collateral</div>
                      <div className="text-sm font-medium text-muted">XLM, wETH, wBTC or USDC in Blend</div>
                    </div>
                    <div className="hidden text-right text-xs font-bold uppercase tracking-wide text-muted sm:block">Stays supplied</div>
                  </div>
                  <div className="flex justify-center"><ArrowDownToLine className="h-4 w-4 text-muted" /></div>
                  <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface2 p-3.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2775CA] text-white"><CircleDollarSign className="h-5 w-5" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="text-base font-extrabold">Blend v2 pool</div>
                      <div className="text-sm font-medium text-muted">Existing lending market & oracle</div>
                    </div>
                    <Pill tone="ok">Live</Pill>
                  </div>
                  <div className="flex justify-center"><ArrowDownToLine className="h-4 w-4 text-muted" /></div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-2xl border border-line bg-surface2 p-3.5">
                      <Wallet className="h-5 w-5 text-brand dark:text-lime" />
                      <div className="mt-2 text-sm font-extrabold">Quick Borrow</div>
                      <div className="text-xs font-medium text-muted">USDC to your wallet</div>
                    </div>
                    <div className="rounded-2xl border border-lime/60 bg-lime/20 p-3.5">
                      <Store className="h-5 w-5 text-ink dark:text-lime" />
                      <div className="mt-2 text-sm font-extrabold">Pay with COLXPND</div>
                      <div className="text-xs font-medium text-muted">USDC straight to merchant</div>
                    </div>
                  </div>
                </div>
                <div className="mt-5 flex items-center gap-2 rounded-2xl bg-ink px-4 py-3 text-sm font-bold text-paper dark:bg-lime/15 dark:text-lime">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  If the payment fails, the borrow reverts. No debt without delivery.
                </div>
              </Card>
            </div>
          </div>
        </div>
      </section>

      <section className="page-wrap mt-20 sm:mt-28">
        <SectionHeading
          eyebrow="Why COLXPND"
          title="Spend without selling."
          description="Keep your exposure to the assets you believe in. COLXPND composes existing Stellar infrastructure into one clean consumer experience."
        />
        <div className="grid gap-4 md:grid-cols-3">
          {[
            {
              icon: <HandCoins className="h-6 w-6" />,
              title: 'Borrow against what you hold',
              body: 'Supply eligible collateral to an existing Blend pool and borrow USDC up to your live borrowing capacity. Your collateral keeps earning.',
            },
            {
              icon: <CreditCard className="h-6 w-6" />,
              title: 'Pay at checkout, atomically',
              body: 'Choose Pay with COLXPND at a participating merchant. Borrowing and merchant settlement happen in the same Soroban transaction.',
            },
            {
              icon: <ArrowDownToLine className="h-6 w-6" />,
              title: 'Repay and release',
              body: 'Repay your USDC debt through Blend at any time, then withdraw your collateral. No hidden custody, no new liquidation engine.',
            },
          ].map((f) => (
            <Card key={f.title} className="p-6 transition duration-300 hover:-translate-y-1 hover:shadow-lift">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-lime/40 text-ink dark:bg-lime/15 dark:text-lime">{f.icon}</div>
              <h3 className="mt-5 text-2xl font-extrabold">{f.title}</h3>
              <p className="mt-2 text-[0.98rem] font-medium leading-relaxed text-muted">{f.body}</p>
            </Card>
          ))}
        </div>
      </section>

      <section className="page-wrap mt-20 sm:mt-24">
        <div className="overflow-hidden rounded-[2rem] border border-line bg-[#101418] text-[#f4f3ee] shadow-lift dark:border-line dark:bg-[#111a19] dark:text-ink">
          <div className="grid gap-8 p-8 sm:p-10 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#a8c76a] dark:text-lime">Built on real infrastructure</div>
              <h2 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">
                Existing liquidation. Existing oracle. Existing USDC.
              </h2>
              <p className="mt-4 max-w-xl text-[1.02rem] font-medium leading-relaxed text-[#f4f3ee]/70 dark:text-ink/70">
                COLXPND is an application layer, not a new lending protocol. It routes every supply, borrow, repay and withdrawal call through Blend v2's own pool contract and uses Blend's risk and oracle configuration.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                {['Blend v2 Pool', 'Soroban', 'Stellar Wallets Kit', 'TypeScript SDK', 'Signed Webhooks'].map((tag) => (
                  <span key={tag} className="rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-sm font-bold text-[#f4f3ee]/90 dark:text-ink/90">{tag}</span>
                ))}
              </div>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/developers" className="btn-accent">
                  Explore the developer API <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/merchant" className="btn border border-white/20 bg-white/5 text-[#f4f3ee] hover:bg-white/10 dark:text-ink">
                  View merchant dashboard
                </Link>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { title: 'No new stablecoin', body: 'USDC is the settlement asset from the selected Blend pool.' },
                { title: 'No new oracle', body: 'Blend prices collateral and debt in its own pool.' },
                { title: 'No new liquidation engine', body: 'Blend risk parameters and liquidations apply unchanged.' },
                { title: 'No backend custody', body: 'Funds move only via user-signed Soroban transactions.' },
              ].map((item) => (
                <div key={item.title} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                  <div className="flex items-center gap-2 text-base font-extrabold"><CheckCircle2 className="h-4 w-4 text-[#a8c76a] dark:text-lime" /> {item.title}</div>
                  <p className="mt-1.5 text-sm font-medium leading-snug text-[#f4f3ee]/65 dark:text-ink/65">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="page-wrap mt-20 sm:mt-24">
        <SectionHeading eyebrow="How it works" title="Three steps. One signature." />
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { n: '01', title: 'Connect your wallet', body: 'Use any compatible Stellar wallet on testnet. COLXPND never asks for your seed phrase or private key.' },
            { n: '02', title: 'Choose collateral & amount', body: 'See live borrowing capacity, health factor and interest before you sign. Supply collateral in the same transaction if needed.' },
            { n: '03', title: 'Sign once. Verify on-chain.', body: 'Every operation is a real Soroban transaction you can inspect in Stellar Expert. Payments are marked paid only after verification.' },
          ].map((step) => (
            <Card key={step.n} className="p-6">
              <div className="text-sm font-extrabold tracking-[0.18em] text-muted">{step.n}</div>
              <h3 className="mt-3 text-2xl font-extrabold">{step.title}</h3>
              <p className="mt-2 text-[0.98rem] font-medium leading-relaxed text-muted">{step.body}</p>
            </Card>
          ))}
        </div>
        <div className="mt-10 flex flex-col items-center justify-between gap-4 rounded-3xl border border-line bg-surface p-6 shadow-soft sm:flex-row sm:p-8">
          <div>
            <div className="text-2xl font-extrabold">Ready to see it work?</div>
            <div className="mt-1 text-[0.98rem] font-medium text-muted">Connect a testnet wallet and try a real borrow on Blend.</div>
          </div>
          <button type="button" onClick={onConnect} disabled={connecting} className="btn-primary px-6 py-3.5 text-lg">
            {connecting ? <Spinner className="h-5 w-5" /> : <Wallet className="h-5 w-5" />}
            {connecting ? 'Connecting…' : 'Connect wallet'}
          </button>
        </div>
        <p className="mx-auto mt-8 max-w-3xl text-center text-sm font-medium leading-relaxed text-muted">
          Borrowing creates a debt and accrues interest. Your collateral may be liquidated if the pool's risk thresholds are breached. COLXPND runs on Stellar testnet for demonstration — assets have no real value.
        </p>
      </section>
    </div>
  );
}

function txAmount(tx: TransactionView, overview: PositionOverview): string {
  if (!tx.amountRaw) return '—';
  const raw = BigInt(tx.amountRaw);
  let symbol = 'USDC';
  if (tx.kind === 'withdraw_collateral' || tx.kind === 'trustline') {
    const reserve = overview.reserves.find((r) => r.assetId === tx.asset);
    symbol = reserve?.symbol ?? (tx.kind === 'trustline' ? '' : 'asset');
  } else if (tx.kind === 'borrow_and_pay' || tx.kind === 'quick_borrow') {
    symbol = 'USDC';
  }
  if (tx.kind === 'borrow_and_pay' || tx.kind === 'usdc_transfer' || tx.kind === 'repay' || tx.kind === 'repay_and_withdraw' || tx.kind === 'quick_borrow') {
    return `${formatUnits(raw, 7, 2)} ${symbol}`;
  }
  return `${formatSmartAmount(raw, 7)} ${symbol}`.trim();
}

function ConnectedDashboard() {
  const { address, connecting, connect } = useWallet();
  const { data, loading, error, refresh } = usePositions(address);

  if (!address) return null;

  if (!data && loading) {
    return (
      <div className="page-wrap pt-8">
        <div className="h-8 w-56 animate-pulse-soft rounded-full bg-line" />
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-36 animate-pulse-soft rounded-3xl border border-line bg-surface" />
          ))}
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <div className="h-80 animate-pulse-soft rounded-3xl border border-line bg-surface lg:col-span-2" />
          <div className="h-80 animate-pulse-soft rounded-3xl border border-line bg-surface" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="page-wrap pt-10">
        <Alert tone="danger" title="Could not load your position">
          {error}
          <button type="button" onClick={() => void refresh()} className="btn-secondary btn-sm mt-3">
            <RefreshCw className="h-4 w-4" /> Try again
          </button>
        </Alert>
      </div>
    );
  }

  if (!data) return null;

  const t = data.totals;
  const needsSetup = !data.balances.funded || !data.balances.usdcTrustline;
  const usdcReserve = data.reserves.find((r) => r.isUsdc);
  const collateralValue = formatUsd(t.collateralValueUsd);
  const capacity = t.borrowingCapacityUsdc;
  const debt = t.liabilityValueUsd;

  return (
    <div className="page-wrap pt-6 sm:pt-8">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="lime"><Activity className="h-3.5 w-3.5" /> {data.network.name === 'testnet' ? 'Stellar Testnet' : 'Stellar'}</Pill>
            <Pill>{shortAddress(address, 5)}</Pill>
          </div>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">Your spending power</h1>
          <p className="mt-2 text-[1.02rem] font-medium text-muted">
            Live collateral, debt and health from {data.pool.name} on Blend v2.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void refresh()} disabled={loading} className="btn-secondary btn-sm" title="Refresh live data">
            {loading ? <Spinner /> : <RefreshCw className="h-4 w-4" />}
            Refresh
          </button>
          <Link href="/borrow" className="btn-primary btn-sm">
            <Banknote className="h-4 w-4" /> Borrow USDC
          </Link>
          <Link href="/store" className="btn-secondary btn-sm">
            <Store className="h-4 w-4" /> Pay at store
          </Link>
        </div>
      </div>

      {needsSetup && (
        <Card className="mt-6 border-lime/60 p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime text-on-accent"><Sparkles className="h-4 w-4" /></div>
            <div>
              <div className="text-xl font-extrabold">Finish setting up your testnet wallet</div>
              <div className="text-sm font-medium text-muted">Two quick steps before your first borrow.</div>
            </div>
          </div>
          <OnboardingActions
            wallet={address}
            funded={data.balances.funded}
            usdcTrustline={data.balances.usdcTrustline}
            onDone={async () => {
              await new Promise((r) => setTimeout(r, 1200));
              await refresh();
            }}
          />
        </Card>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="label">Collateral supplied</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-lime/35 text-ink dark:bg-lime/15 dark:text-lime"><Layers className="h-4 w-4" /></span>
          </div>
          <div className="stat-value mt-5">{collateralValue}</div>
          <div className="mt-2 text-sm font-semibold text-muted">Borrow limit {formatUsd(t.borrowLimitUsd)}</div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="label">Borrowing capacity</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand/10 text-brand dark:bg-lime/15 dark:text-lime"><HandCoins className="h-4 w-4" /></span>
          </div>
          <div className="stat-value mt-5 tnum">
            {capacity.toLocaleString('en-US', { maximumFractionDigits: 2 })} <span className="text-lg font-bold text-muted">USDC</span>
          </div>
          <div className="mt-2 text-sm font-semibold text-muted">{formatUsd(t.borrowingCapacityUsd)} available to borrow</div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="label">Outstanding debt</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-warn/15 text-warn"><ReceiptText className="h-4 w-4" /></span>
          </div>
          <div className="stat-value mt-5">{formatUsd(debt)}</div>
          <div className="mt-2 text-sm font-semibold text-muted">
            {data.liabilities.length === 0 ? 'No active borrowing' : `Effective liability ${formatUsd(t.effectiveLiabilityUsd)}`}
          </div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="label">Health factor</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-ok/15 text-ok"><ShieldCheck className="h-4 w-4" /></span>
          </div>
          <div className="mt-4">
            <HealthMeter value={t.healthFactor} />
          </div>
          <div className="mt-2 text-sm font-semibold text-muted">Liquidation below 1.00</div>
        </Card>
      </div>

      {data.warnings.length > 0 && (
        <div className="mt-4 space-y-2">
          {data.warnings.map((warning) => (
            <Alert key={warning} tone="warn"><ShieldAlert className="hidden" />{warning}</Alert>
          ))}
        </div>
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="text-xl font-extrabold">Collateral positions</h2>
                <p className="text-sm font-medium text-muted">Assets working for you inside Blend.</p>
              </div>
              <Link href="/borrow" className="btn-secondary btn-sm hidden sm:inline-flex">Add collateral <ArrowUpRight className="h-4 w-4" /></Link>
            </div>
            {data.collateral.length === 0 ? (
              <div className="p-5 sm:p-6">
                <EmptyState
                  icon={<Layers className="h-5 w-5" />}
                  title="No collateral supplied yet"
                  action={<Link href="/borrow" className="btn-primary btn-sm">Borrow USDC <ArrowRight className="h-4 w-4" /></Link>}
                >
                  Choose an eligible asset, supply it to Blend and borrow USDC — all in one transaction.
                </EmptyState>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left">
                  <thead>
                    <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-muted">
                      <th className="px-6 py-3">Asset</th>
                      <th className="px-4 py-3 text-right">Supplied</th>
                      <th className="px-4 py-3 text-right">Value</th>
                      <th className="px-4 py-3 text-right">Collateral factor</th>
                      <th className="px-6 py-3 text-right">Supply APY</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.collateral.map((item) => {
                      const reserve = data.reserves.find((r) => r.assetId === item.assetId);
                      return (
                        <tr key={item.assetId} className="table-row-hover border-b border-line/60 last:border-0">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <AssetIcon symbol={item.symbol} />
                              <div>
                                <div className="font-extrabold">{item.symbol}</div>
                                <div className="text-xs font-semibold text-muted">{item.name}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-4 text-right font-bold tnum">{formatSmartAmount(BigInt(item.collateralRaw), item.decimals)}</td>
                          <td className="px-4 py-4 text-right font-bold tnum">{formatUsd(item.collateralValueUsd)}</td>
                          <td className="px-4 py-4 text-right font-bold tnum">{(item.cFactor * 100).toFixed(0)}%</td>
                          <td className="px-6 py-4 text-right font-bold tnum text-ok">{reserve ? `${reserve.supplyApr.toFixed(2)}%` : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="text-xl font-extrabold">Supported collateral</h2>
                <p className="text-sm font-medium text-muted">Read dynamically from the pool's reserve configuration.</p>
              </div>
              <Pill>{data.supportedCollateral.length} assets</Pill>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left">
                <thead>
                  <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-muted">
                    <th className="px-6 py-3">Asset</th>
                    <th className="px-4 py-3 text-right">Wallet balance</th>
                    <th className="px-4 py-3 text-right">Price</th>
                    <th className="px-4 py-3 text-right">Collateral factor</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.supportedCollateral.map((asset) => (
                    <tr key={asset.assetId} className="table-row-hover border-b border-line/60 last:border-0">
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-3">
                          <AssetIcon symbol={asset.symbol} size="sm" />
                          <div>
                            <div className="font-extrabold">{asset.symbol}</div>
                            <div className="text-xs font-semibold text-muted">{asset.name}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold tnum">
                        {formatSmartAmount(BigInt(asset.walletBalanceRaw), asset.decimals)} {asset.symbol}
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold tnum">{formatUsd(asset.priceUsd)}</td>
                      <td className="px-4 py-3.5 text-right font-bold tnum">{(asset.cFactor * 100).toFixed(0)}%</td>
                      <td className="px-6 py-3.5 text-right">
                        <Link href={`/borrow?asset=${asset.assetId}`} className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1.5 text-sm font-bold transition hover:border-ink/30 hover:bg-surface2">
                          Borrow <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="text-xl font-extrabold">Recent transactions</h2>
                <p className="text-sm font-medium text-muted">Every entry links to its Stellar transaction.</p>
              </div>
              <Link href="/repay" className="btn-ghost btn-sm hidden sm:inline-flex">Repay debt <ArrowRight className="h-4 w-4" /></Link>
            </div>
            {data.recentTransactions.length === 0 ? (
              <div className="p-5 sm:p-6">
                <EmptyState icon={<Clock className="h-5 w-5" />} title="No transactions yet">
                  Your borrowing, payments and repayments will appear here with verifiable transaction hashes.
                </EmptyState>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left">
                  <thead>
                    <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-muted">
                      <th className="px-6 py-3">Type</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">When</th>
                      <th className="px-6 py-3 text-right">Transaction</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentTransactions.map((tx) => (
                      <tr key={tx.hash} className="table-row-hover border-b border-line/60 last:border-0">
                        <td className="px-6 py-3.5 font-extrabold">{kindLabel(tx.kind)}</td>
                        <td className="px-4 py-3.5 text-right font-bold tnum">{txAmount(tx, data)}</td>
                        <td className="px-4 py-3.5"><StatusBadge status={tx.status} /></td>
                        <td className="px-4 py-3.5 text-sm font-semibold text-muted">
                          {new Date(tx.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <a href={tx.explorerUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-muted transition hover:text-ink">
                            {shortAddress(tx.hash, 5)} <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <div className="label">USDC market</div>
              <Pill tone="ok"><span className="h-1.5 w-1.5 rounded-full bg-ok" /> Live</Pill>
            </div>
            <div className="mt-3 flex items-center gap-3">
              <AssetIcon symbol="USDC" size="lg" />
              <div>
                <div className="text-2xl font-extrabold">USDC</div>
                <div className="text-sm font-semibold text-muted">{data.pool.name}</div>
              </div>
            </div>
            <dl className="mt-5 space-y-3 text-[0.95rem]">
              <div className="flex items-center justify-between gap-3">
                <dt className="font-semibold text-muted">Available liquidity</dt>
                <dd className="font-extrabold tnum">{formatUsd(usdcReserve?.availableLiquidity ?? 0)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="font-semibold text-muted">Borrow APR</dt>
                <dd className="font-extrabold tnum">{(usdcReserve?.borrowApr ?? 0).toFixed(2)}%</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="font-semibold text-muted">Supply APY</dt>
                <dd className="font-extrabold tnum text-ok">{(usdcReserve?.supplyApr ?? 0).toFixed(2)}%</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="font-semibold text-muted">Pool status</dt>
                <dd><Pill tone={data.pool.status <= 1 ? 'ok' : 'warn'}>{data.pool.status <= 1 ? 'Active' : `Status ${data.pool.status}`}</Pill></dd>
              </div>
            </dl>
            <div className="mt-4 rounded-2xl bg-surface2 p-3 text-xs font-semibold leading-relaxed text-muted">
              Pool <span className="font-mono">{shortAddress(data.contracts.pool, 5)}</span> · Oracle <span className="font-mono">{shortAddress(data.pool.oracle, 5)}</span>
            </div>
          </Card>

          {data.liabilities.length > 0 && (
            <Card className="p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <div className="label">Outstanding borrowing</div>
                <Link href="/repay" className="text-sm font-bold underline decoration-line underline-offset-4 hover:decoration-brand">Repay</Link>
              </div>
              <div className="mt-4 space-y-3">
                {data.liabilities.map((liability) => (
                  <div key={liability.assetId} className="rounded-2xl border border-line bg-surface2 p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <AssetIcon symbol={liability.symbol} size="sm" />
                        <span className="font-extrabold">{liability.symbol}</span>
                      </div>
                      <span className="font-extrabold tnum">{formatSmartAmount(BigInt(liability.liabilitiesRaw), liability.decimals)}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs font-semibold text-muted">
                      <span>{formatUsd(liability.liabilityValueUsd)}</span>
                      <span>{liability.borrowApr.toFixed(2)}% APR</span>
                    </div>
                  </div>
                ))}
              </div>
              <Link href="/repay" className="btn-primary mt-4 w-full">
                <ArrowDownToLine className="h-4 w-4" /> Repay USDC
              </Link>
            </Card>
          )}

          <Card className="p-5 sm:p-6">
            <div className="label">Quick actions</div>
            <div className="mt-4 space-y-2.5">
              <Link href="/borrow" className="group flex items-center gap-3 rounded-2xl border border-line bg-surface2 p-3.5 transition hover:border-ink/25 hover:shadow-soft">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-lime text-on-accent"><Banknote className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-extrabold">Quick Borrow</span>
                  <span className="block text-sm font-medium text-muted">Get USDC in your wallet</span>
                </span>
                <ArrowUpRight className="h-4 w-4 text-muted transition group-hover:text-ink" />
              </Link>
              <Link href="/store" className="group flex items-center gap-3 rounded-2xl border border-line bg-surface2 p-3.5 transition hover:border-ink/25 hover:shadow-soft">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ink text-paper dark:bg-lime/15 dark:text-lime"><Store className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-extrabold">Pay with COLXPND</span>
                  <span className="block text-sm font-medium text-muted">Shop at the demo merchant</span>
                </span>
                <ArrowUpRight className="h-4 w-4 text-muted transition group-hover:text-ink" />
              </Link>
              <Link href="/repay" className="group flex items-center gap-3 rounded-2xl border border-line bg-surface2 p-3.5 transition hover:border-ink/25 hover:shadow-soft">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface text-ink shadow-soft"><ArrowDownToLine className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-extrabold">Repay & release</span>
                  <span className="block text-sm font-medium text-muted">Reduce debt, withdraw collateral</span>
                </span>
                <ArrowUpRight className="h-4 w-4 text-muted transition group-hover:text-ink" />
              </Link>
            </div>
          </Card>

          <div className="surface-note leading-relaxed">
            <span className="font-extrabold text-ink">Risk notice.</span> Borrowing creates a debt that accrues interest. If the value of your collateral falls, Blend may liquidate it. COLXPND does not change Blend's risk parameters or liquidation rules.
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { address, connecting, connect } = useWallet();
  if (!address) return <Landing onConnect={() => void connect()} connecting={connecting} />;
  return <ConnectedDashboard />;
}
