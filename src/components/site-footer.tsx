import Link from 'next/link';
import { LogoMark } from './logo';

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface/60">
      <div className="page-wrap flex flex-col gap-8 py-10 md:flex-row md:items-start md:justify-between">
        <div className="max-w-sm">
          <div className="flex items-center gap-2.5">
            <LogoMark className="h-8 w-8" />
            <div>
              <div className="text-lg font-extrabold tracking-[0.06em]">COLXPND</div>
              <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-muted">Hold More. Do More.</div>
            </div>
          </div>
          <p className="mt-4 text-[0.95rem] font-medium leading-relaxed text-muted">
            A non-custodial borrowing and merchant payment layer built on Blend v2 and Stellar. Your keys, your collateral, your signature.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-10 text-sm sm:grid-cols-3">
          <div>
            <div className="label mb-3">Product</div>
            <ul className="space-y-2 font-semibold text-ink-soft">
              <li><Link href="/" className="hover:text-ink">Dashboard</Link></li>
              <li><Link href="/borrow" className="hover:text-ink">Borrow USDC</Link></li>
              <li><Link href="/repay" className="hover:text-ink">Repay</Link></li>
              <li><Link href="/store" className="hover:text-ink">Demo store</Link></li>
            </ul>
          </div>
          <div>
            <div className="label mb-3">Business</div>
            <ul className="space-y-2 font-semibold text-ink-soft">
              <li><Link href="/merchant" className="hover:text-ink">Merchant dashboard</Link></li>
              <li><Link href="/developer" className="hover:text-ink">Developer console</Link></li>
              <li><Link href="/developers" className="hover:text-ink">Developer API</Link></li>
              <li><Link href="/developers#sdk" className="hover:text-ink">@colxpnd/sdk</Link></li>
              <li><Link href="/developers#webhooks" className="hover:text-ink">Webhooks</Link></li>
            </ul>
          </div>
          <div>
            <div className="label mb-3">Network</div>
            <ul className="space-y-2 font-semibold text-ink-soft">
              <li>Stellar Testnet</li>
              <li>Blend v2 TestnetV2 pool</li>
              <li>Testnet assets only</li>
            </ul>
          </div>
        </div>
      </div>
      <div className="border-t border-line/70">
        <div className="page-wrap flex flex-col gap-2 py-5 text-xs font-semibold text-muted sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} COLXPND. Testnet demonstration — no real funds.</span>
          <span>Borrowing creates debt. Collateral may be liquidated if risk thresholds are breached.</span>
        </div>
      </div>
    </footer>
  );
}
