import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, ShieldCheck, Sparkles, Truck, Zap } from 'lucide-react';
import { STORE_PRODUCTS, formatUsdPrice } from '@/lib/store/catalog';
import { ProductArt } from '@/components/store/product-art';
import { AddToCartButton } from '@/components/store/add-to-cart';
import { Pill } from '@/components/ui';

export const metadata: Metadata = {
  title: 'Northstar Supply Co. — Demo Store',
  description: 'Shop the COLXPND demo merchant and pay with COLXPND — borrow USDC against your collateral and pay atomically at checkout.',
};

export default function StorePage() {
  return (
    <div>
      <section className="page-wrap pt-8 sm:pt-12">
        <div className="relative overflow-hidden rounded-[2rem] border border-line bg-surface p-7 shadow-soft sm:p-10">
          <div className="hero-grid absolute inset-0 -z-10 opacity-50 [mask-image:linear-gradient(to_bottom_right,black,transparent_70%)]" />
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone="lime"><Sparkles className="h-3.5 w-3.5" /> Participating merchant</Pill>
              <Pill>Stellar testnet · demo prices in USDC</Pill>
            </div>
            <h1 className="mt-4 text-4xl font-extrabold leading-[0.98] tracking-tight sm:text-6xl">
              Northstar Supply Co.
            </h1>
            <p className="mt-4 max-w-xl text-lg font-medium leading-relaxed text-ink-soft">
              Considered everyday objects for desk and carry. At checkout, choose <span className="font-extrabold text-ink">Pay with COLXPND</span> to borrow USDC against your collateral and settle with the merchant in one atomic Stellar transaction.
            </p>
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-muted">
              <span className="inline-flex items-center gap-1.5"><Zap className="h-4 w-4 text-brand dark:text-lime" /> Atomic borrow & pay</span>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-ok" /> On-chain verified orders</span>
              <span className="inline-flex items-center gap-1.5"><Truck className="h-4 w-4 text-ink-soft" /> Free demo shipping</span>
            </div>
          </div>
        </div>
      </section>

      <section className="page-wrap mt-10 pb-4">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <div className="label">The collection</div>
            <h2 className="mt-1 text-3xl font-extrabold sm:text-4xl">Six things worth keeping</h2>
          </div>
          <Link href="/store/cart" className="btn-secondary btn-sm hidden sm:inline-flex">
            View cart <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {STORE_PRODUCTS.map((product) => (
            <article key={product.id} className="group flex flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-soft transition duration-300 hover:-translate-y-1 hover:shadow-lift">
              <Link href={`/store/product/${product.id}`} className="block">
                <ProductArt product={product} />
              </Link>
              <div className="flex flex-1 flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">{product.category}</div>
                    <Link href={`/store/product/${product.id}`} className="mt-1 block text-2xl font-extrabold leading-tight transition group-hover:text-brand dark:group-hover:text-lime">
                      {product.name}
                    </Link>
                  </div>
                  <div className="shrink-0 rounded-full bg-surface2 px-3 py-1.5 text-base font-extrabold tnum">{formatUsdPrice(product.priceUsd)}</div>
                </div>
                <p className="mt-2 flex-1 text-[0.95rem] font-medium leading-relaxed text-muted">{product.tagline}</p>
                <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
                  <AddToCartButton productId={product.id} compact />
                  <Link
                    href={`/store/product/${product.id}`}
                    className="flex h-9 items-center justify-center rounded-full border border-line px-4 text-sm font-bold text-ink-soft transition hover:border-ink/30 hover:text-ink"
                  >
                    Details
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="page-wrap mt-12 pb-6">
        <div className="flex flex-col items-start justify-between gap-5 rounded-[2rem] border border-line bg-ink p-7 text-paper sm:flex-row sm:items-center sm:p-9 dark:bg-[#0e1215]">
          <div className="max-w-2xl">
            <div className="text-xs font-bold uppercase tracking-[0.16em] text-lime">Checkout with COLXPND</div>
            <h2 className="mt-2 text-3xl font-extrabold leading-tight">Hold your assets. Still buy the tumbler.</h2>
            <p className="mt-2 text-[0.98rem] font-medium leading-relaxed text-paper/65">
              Select Pay with COLXPND at checkout, choose which eligible collateral to use, review your health factor, and sign once. The merchant receives USDC directly from Blend.
            </p>
          </div>
          <Link href="/developers" className="btn-accent shrink-0">
            How it works <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
