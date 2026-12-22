export function AssetIcon({ symbol, size = 'md' }: { symbol: string; size?: 'sm' | 'md' | 'lg' }) {
  const s = (symbol || '').toUpperCase();
  const dims = size === 'sm' ? 'h-7 w-7 text-xs' : size === 'lg' ? 'h-12 w-12 text-lg' : 'h-9 w-9 text-sm';
  let bg = 'bg-ink/8 text-ink dark:bg-white/10';
  let glyph = s.slice(0, 2) || '•';
  if (s === 'XLM') {
    bg = 'bg-ink text-paper dark:bg-lime dark:text-on-accent';
    glyph = '✦';
  } else if (s === 'USDC') {
    bg = 'bg-[#2775CA] text-white';
    glyph = '$';
  } else if (s === 'WETH' || s === 'ETH') {
    bg = 'bg-[#6B7CFF] text-white';
    glyph = 'Ξ';
  } else if (s === 'WBTC' || s === 'BTC') {
    bg = 'bg-[#F7931A] text-white';
    glyph = '₿';
  } else if (s === 'BLND') {
    bg = 'bg-lime text-on-accent';
    glyph = 'B';
  }
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full font-extrabold leading-none ${dims} ${bg}`} aria-hidden="true">
      {glyph}
    </span>
  );
}
