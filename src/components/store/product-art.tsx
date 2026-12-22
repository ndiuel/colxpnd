import { Backpack, BookOpen, Briefcase, Cable, Coffee, Lamp, type LucideIcon } from 'lucide-react';
import type { StoreProduct } from '@/lib/store/catalog';

const ICONS: Record<StoreProduct['icon'], LucideIcon> = {
  cup: Coffee,
  lamp: Lamp,
  pouch: Briefcase,
  notebook: BookOpen,
  cable: Cable,
  backpack: Backpack,
};

const ACCENTS: Record<StoreProduct['accent'], { bg: string; blob: string; icon: string }> = {
  lime: { bg: 'from-[#dff3b8] via-[#eef9dc] to-[#f8fbf0]', blob: 'bg-[#c6f06b]', icon: 'text-[#173a2c]' },
  sky: { bg: 'from-[#cfe5fb] via-[#e4f0fc] to-[#f4f9fe]', blob: 'bg-[#8fc4f5]', icon: 'text-[#1f3b5c]' },
  sand: { bg: 'from-[#f3e3c8] via-[#f8eedf] to-[#fdfaf3]', blob: 'bg-[#e9c78f]', icon: 'text-[#5b3c1c]' },
  rose: { bg: 'from-[#f8d7d5] via-[#fbe9e7] to-[#fff8f7]', blob: 'bg-[#f0a9a3]', icon: 'text-[#6a2420]' },
  mint: { bg: 'from-[#cdeee2] via-[#e3f7ef] to-[#f4fdf9]', blob: 'bg-[#86d8b9]', icon: 'text-[#134a39]' },
  violet: { bg: 'from-[#ddd6fb] via-[#ece8fd] to-[#f9f7ff]', blob: 'bg-[#b5a5f5]', icon: 'text-[#3a2a74]' },
};

export function ProductArt({ product, className = 'aspect-[4/3]' }: { product: StoreProduct; className?: string }) {
  const Icon = ICONS[product.icon];
  const accent = ACCENTS[product.accent];
  return (
    <div className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br ${accent.bg} ${className}`}>
      <div className={`absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-60 blur-2xl ${accent.blob}`} />
      <div className={`absolute -bottom-12 -left-8 h-36 w-36 rounded-full opacity-50 blur-2xl ${accent.blob}`} />
      <div className="absolute inset-0 opacity-[0.35] [background-image:radial-gradient(rgba(16,20,24,0.35)_1px,transparent_1px)] [background-size:16px_16px]" />
      {product.badge && (
        <span className="absolute left-4 top-4 rounded-full bg-white/85 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-[#101418] shadow-soft backdrop-blur">
          {product.badge}
        </span>
      )}
      <div className="relative flex h-28 w-28 items-center justify-center rounded-[2rem] bg-white/75 shadow-lift backdrop-blur-sm">
        <Icon className={`h-14 w-14 ${accent.icon}`} strokeWidth={1.6} />
      </div>
    </div>
  );
}
