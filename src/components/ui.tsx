import { clsx } from 'clsx';
import { AlertTriangle, CheckCircle2, Info, Loader2, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';

export function Card({
  children,
  className,
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'article' | 'aside';
}) {
  return <Tag className={clsx('card', className)}>{children}</Tag>;
}

export function Pill({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'ok' | 'warn' | 'danger' | 'brand' | 'lime';
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: 'border-line bg-surface text-muted',
    ok: 'border-ok/25 bg-ok/10 text-ok',
    warn: 'border-warn/25 bg-warn/10 text-warn',
    danger: 'border-danger/25 bg-danger/10 text-danger',
    brand: 'border-brand/25 bg-brand/10 text-brand dark:text-lime',
    lime: 'border-lime/50 bg-lime/25 text-ink dark:border-lime/30 dark:bg-lime/15 dark:text-lime',
  };
  return <span className={clsx('pill', tones[tone], className)}>{children}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const s = (status || '').toLowerCase();
  if (s === 'paid' || s === 'success' || s === 'delivered' || s === 'verified') {
    return (
      <Pill tone="ok">
        <CheckCircle2 className="h-3.5 w-3.5" /> {s === 'paid' ? 'Paid' : s === 'success' ? 'Confirmed' : s === 'delivered' ? 'Delivered' : 'Verified'}
      </Pill>
    );
  }
  if (s === 'failed' || s === 'unverified') {
    return (
      <Pill tone="danger">
        <XCircle className="h-3.5 w-3.5" /> {s === 'failed' ? 'Failed' : 'Unverified'}
      </Pill>
    );
  }
  if (s === 'expired') {
    return <Pill tone="warn">Expired</Pill>;
  }
  if (s === 'pending' || s === 'processing' || s === 'submitted') {
    return (
      <Pill tone="warn">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> {s === 'submitted' ? 'Confirming' : s === 'processing' ? 'Processing' : 'Pending'}
      </Pill>
    );
  }
  return <Pill>{status || 'Unknown'}</Pill>;
}

export function Alert({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: 'info' | 'warn' | 'danger' | 'success';
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  const styles: Record<string, { box: string; icon: ReactNode }> = {
    info: {
      box: 'border-line bg-surface2 text-ink',
      icon: <Info className="h-5 w-5 text-brand dark:text-lime" />,
    },
    warn: {
      box: 'border-warn/30 bg-warn/10 text-ink',
      icon: <AlertTriangle className="h-5 w-5 text-warn" />,
    },
    danger: {
      box: 'border-danger/30 bg-danger/10 text-ink',
      icon: <XCircle className="h-5 w-5 text-danger" />,
    },
    success: {
      box: 'border-ok/30 bg-ok/10 text-ink',
      icon: <CheckCircle2 className="h-5 w-5 text-ok" />,
    },
  };
  const s = styles[tone];
  return (
    <div className={clsx('flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-[0.95rem] font-semibold leading-snug', s.box, className)}>
      <span className="mt-0.5 shrink-0">{s.icon}</span>
      <div className="min-w-0">
        {title && <div className="font-extrabold">{title}</div>}
        {children && <div className={clsx('font-medium text-ink-soft', title && 'mt-0.5')}>{children}</div>}
      </div>
    </div>
  );
}

export function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return <Loader2 className={clsx('animate-spin', className)} />;
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-line bg-surface2 px-6 py-12 text-center">
      {icon && <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface text-ink shadow-soft">{icon}</div>}
      <h3 className="text-xl font-extrabold">{title}</h3>
      {children && <div className="mt-1.5 max-w-md text-[0.95rem] font-medium leading-relaxed text-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <div className="label mb-2">{eyebrow}</div>}
        <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h2>
        {description && <p className="mt-2 max-w-2xl text-[1.02rem] font-medium leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function HealthMeter({ value }: { value: number | null }) {
  if (value === null) {
    return (
      <div>
        <div className="flex items-baseline justify-between">
          <span className="text-3xl font-extrabold sm:text-4xl">—</span>
          <span className="text-xs font-bold uppercase tracking-wide text-muted">No debt</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-line">
          <div className="h-full w-full rounded-full bg-ok/25" />
        </div>
      </div>
    );
  }
  const pct = Math.max(4, Math.min(100, (Math.min(value, 4) / 4) * 100));
  const tone = value < 1.25 ? 'bg-danger' : value < 1.75 ? 'bg-warn' : 'bg-ok';
  const label = value < 1 ? 'Liquidatable' : value < 1.25 ? 'At risk' : value < 1.75 ? 'Watch' : 'Healthy';
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-3xl font-extrabold sm:text-4xl">{value.toFixed(2)}</span>
        <span className="text-xs font-bold uppercase tracking-wide text-muted">{label}</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-line">
        <div className={clsx('h-full rounded-full transition-all', tone)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
