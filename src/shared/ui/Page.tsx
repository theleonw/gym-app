import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { cn } from './cn';
import { Icon } from './Icon';

export function Page({ title, back, actions, children, className, subtitle }: { title?: ReactNode; subtitle?: ReactNode; back?: boolean | string; actions?: ReactNode; children: ReactNode; className?: string }) {
  const navigate = useNavigate();
  return (
    <div className={cn('mx-auto w-full max-w-xl px-4 pb-28', className)}>
      {(title || back || actions) && (
        <header className="safe-top sticky top-0 z-20 -mx-4 mb-2 flex items-center gap-2 glass px-4 py-3">
          {back && (
            <button
              type="button"
              aria-label="Volver"
              onClick={() => (typeof back === 'string' ? navigate(back) : navigate(-1))}
              className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full active:bg-surface-2"
            >
              <Icon name="chevronLeft" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            {title && <h1 className="truncate text-2xl font-extrabold tracking-tight">{title}</h1>}
            {subtitle && <p className="truncate text-sm text-muted">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </div>
  );
}
