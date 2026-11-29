import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('card-sheen rounded-3xl bg-surface p-4', className)} {...rest} />;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between px-1">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">{children}</h2>
      {action}
    </div>
  );
}

export function Stat({ label, value, sub, accent }: { label: string; value: ReactNode; sub?: ReactNode; accent?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-2xl bg-surface-2 p-3">
      <span className="text-xs uppercase tracking-wide text-muted">{label}</span>
      <span className={cn('tabular text-2xl font-bold', accent && 'text-ember')}>{value}</span>
      {sub && <span className="text-xs text-muted">{sub}</span>}
    </div>
  );
}

export function Badge({ children, tone = 'default', className }: { children: ReactNode; tone?: 'default' | 'accent' | 'warning' | 'danger' | 'success'; className?: string }) {
  const tones = {
    default: 'bg-surface-2 text-muted',
    accent: 'bg-accent/15 text-accent',
    warning: 'bg-warning/15 text-warning',
    danger: 'bg-danger/15 text-danger',
    success: 'bg-success/15 text-success',
  };
  return <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone], className)}>{children}</span>;
}

export function ProgressBar({ value, max, className }: { value: number; max: number; className?: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className={cn('h-3 w-full overflow-hidden rounded-full bg-surface-2', className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn('h-full rounded-full transition-[width] duration-700 ease-out', pct >= 100 ? 'bg-success' : 'bg-ember')} style={{ width: `${pct}%` }} />
    </div>
  );
}
