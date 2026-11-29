import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { onAndroidBack } from '@/native/bootstrap';
import { cn } from './cn';
import { Icon } from './Icon';

/** Bottom sheet: se cierra con el fondo, la X o el botón atrás de Android. */
export function Sheet({ open, onClose, title, children, footer, full }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; full?: boolean }) {
  useEffect(() => {
    if (!open) return undefined;
    const off = onAndroidBack(() => {
      onClose();
      return true;
    });
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      off();
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <button type="button" aria-label="Cerrar" className="absolute inset-0 bg-black/70" onClick={onClose} />
      <div className={cn('safe-bottom relative flex max-h-[92vh] flex-col rounded-t-3xl border-t border-border bg-surface', full && 'h-[92vh]')}>
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
          <h3 className="text-lg font-bold">{title}</h3>
          <button type="button" aria-label="Cerrar" onClick={onClose} className="-mr-2 flex h-10 w-10 items-center justify-center rounded-full active:bg-surface-2">
            <Icon name="x" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="border-t border-border px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
