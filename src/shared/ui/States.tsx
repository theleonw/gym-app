import type { ReactNode } from 'react';
import { toAppError } from '@/core/errors/app-error';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';

export function EmptyState({ icon = 'info', title, message, action }: { icon?: IconName; title: string; message?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-border px-6 py-10 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-accent">
        <Icon name={icon} size={28} />
      </div>
      <h3 className="text-lg font-bold">{title}</h3>
      {message && <p className="max-w-sm text-sm text-muted">{message}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const e = toAppError(error);
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl bg-danger/10 px-6 py-8 text-center">
      <Icon name={e.code === 'network' || e.code === 'timeout' ? 'cloudOff' : 'info'} size={32} className="text-danger" />
      <p className="text-sm">{e.userMessage}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} icon={<Icon name="refresh" size={18} />}>
          Reintentar
        </Button>
      )}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={`animate-shimmer rounded-2xl bg-[linear-gradient(90deg,#1b1b22_0%,#262630_50%,#1b1b22_100%)] bg-[length:200%_100%] ${className ?? 'h-20'}`} />;
}
