import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { onAndroidBack } from '@/native/bootstrap';
import { cn } from './cn';
import { Icon } from './Icon';

/** Bottom sheet con resorte: se cierra con el fondo, la X, arrastrando hacia abajo o el botón atrás de Android. */
export function Sheet({ open, onClose, title, children, footer, full }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; full?: boolean }) {
  const drag = useDragControls();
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

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end">
          <motion.button
            type="button"
            aria-label="Cerrar"
            className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            className={cn('safe-bottom card-sheen relative flex max-h-[92vh] flex-col rounded-t-[2rem] bg-surface', full && 'h-[92vh]')}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
            drag="y"
            dragControls={drag}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 600) onClose();
            }}
          >
            <div className="touch-none" onPointerDown={(e) => drag.start(e)}>
              <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-surface-3" />
            </div>
            <div className="flex touch-none items-center justify-between gap-3 px-5 pb-2 pt-2" onPointerDown={(e) => drag.start(e)}>
              <h3 className="text-lg font-bold">{title}</h3>
              <button type="button" aria-label="Cerrar" onClick={onClose} className="pressable -mr-2 flex h-10 w-10 items-center justify-center rounded-full active:bg-surface-2">
                <Icon name="x" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 pb-4">{children}</div>
            {footer && <div className="border-t border-border px-5 py-3">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
