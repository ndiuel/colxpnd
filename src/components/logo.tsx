import Link from 'next/link';

export function LogoMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="18" fill="rgb(var(--brand))" />
      <path
        d="M43.5 22.5A16 16 0 1 0 43.5 41.5"
        fill="none"
        stroke="rgb(var(--lime))"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path d="M31 32h15" stroke="rgb(var(--lime))" strokeWidth="7" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="group inline-flex items-center gap-2.5" aria-label="COLXPND home">
      <LogoMark className="h-9 w-9 transition-transform duration-300 group-hover:-rotate-3" />
      <span className="flex flex-col leading-none">
        <span className="text-[1.35rem] font-extrabold tracking-[0.06em] text-ink">COLXPND</span>
        {!compact && (
          <span className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.22em] text-muted">
            Hold More. Do More.
          </span>
        )}
      </span>
    </Link>
  );
}
