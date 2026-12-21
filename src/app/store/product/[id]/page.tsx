import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Check, ShieldCheck, Sparkles, Truck, Zap } from 'lucide-react';
import { PRODUCT_BY_ID, formatUsdPrice, STORE_PRODUCTS, type StoreProduct } from '@/lib/store/catalog';
import { ProductArt } from '@/components/store/product-art';
import { AddToCartPanel } from '@/components/store/add-to-cart';
import { Pill } from '@/components/ui';

export function generateStaticParams() {
  return STORE_PRODUCTS.map((p) => ({ id: p.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const product = PRODUCT_BY_ID.get(id);
  if (!product) return { title: 'Product not found' };
  return { title: `${product.name} — Northstar Supply Co.`, description: product.tagline };
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product: StoreProduct | undefined = PRODUCT_BY_ID.get(id);
  if (!product) notFound();

  return (
    <div className="page-wrap pt-6 sm:pt-8">
      <Link href="/store" className="inline-flex items-center gap-1.5 text-sm font-bold text-muted transition hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Back to shop
      </Link>

      <div className="mt-5 grid gap-7 lg:grid-cols-2 lg:items-start">
        <div className="overflow-hidden rounded-[2rem] border border-line shadow-soft">
          <ProductArt product={product} className="aspect-square sm:aspect-[5/4]" />
        </div>

        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Pill>{product.category}</Pill>
            {product.badge && <Pill tone="lime">{product.badge}</Pill>}
            <Pill tone="ok"><ShieldCheck className="h-3.5 w-3.5" /> Pay with COLXPND</Pill>
          </div>
          <h1 className="mt-4 text-4xl font-extrabold leading-[0.98] tracking-tight sm:text-5xl">{product.name}</h1>
          <p className="mt-2 text-xl font-semibold text-muted">{product.tagline}</p>

          <div className="mt-5 flex items-baseline gap-3">
            <span className="text-3xl font-extrabold tnum">{formatUsdPrice(product.priceUsd)}</span>
            <span className="text-sm font-bold uppercase tracking-wide text-muted">USDC · demo price</span>
          </div>

          <p className="mt-5 text-[1.02rem] font-medium leading-relaxed text-ink-soft">{product.description}</p>

          <div className="mt-6">
            <AddToCartPanel productId={product.id} />
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-line bg-surface p-4">
              <div className="flex items-center gap-2 font-extrabold"><Zap className="h-4 w-4 text-brand dark:text-lime" /> Pay with COLXPND</div>
              <p className="mt-1.5 text-sm font-medium leading-snug text-muted">Borrow USDC against eligible collateral and pay Northstar in one atomic transaction at checkout.</p>
            </div>
            <div className="rounded-2xl border border-line bg-surface p-4">
              <div className="flex items-center gap-2 font-extrabold"><Truck className="h-4 w-4 text-brand dark:text-lime" /> Demo fulfilment</div>
              <p className="mt-1.5 text-sm font-medium leading-snug text-muted">This is a demonstration store on Stellar testnet. No physical goods are shipped.</p>
            </div>
          </div>

          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            <div>
              <div className="label mb-2">Highlights</div>
              <ul className="space-y-2">
                {product.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-[0.95rem] font-semibold text-ink-soft">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> {f}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="label mb-2">Specifications</div>
              <dl className="space-y-2">
                {product.specs.map((s) => (
                  <div key={s.label} className="flex items-baseline justify-between gap-3 border-b border-line/70 pb-2 text-sm">
                    <dt className="font-semibold text-muted">{s.label}</dt>
                    <dd className="text-right font-bold">{s.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-12 rounded-3xl border border-line bg-surface p-6 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="label">Want to try the full flow?</div>
            <div className="mt-1 text-2xl font-extrabold">Add it to your cart and check out with COLXPND.</div>
          </div>
          <Link href="/store/cart" className="btn-primary">
            <Sparkles className="h-4 w-4" /> Go to cart
          </Link>
        </div>
      </div>
    </div>
  );
}
