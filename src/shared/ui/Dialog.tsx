import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Sheet } from './Sheet';

interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;
const ConfirmContext = createContext<ConfirmFn | null>(null);

/** Confirmaciones propias (nunca window.confirm, que bloquea el WebView). */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback<ConfirmFn>((opts) => new Promise((resolve) => setState({ ...opts, resolve })), []);
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Sheet open={state !== null} onClose={() => close(false)} title={state?.title}>
        {state?.message && <div className="mb-5 text-muted">{state.message}</div>}
        <div className="flex gap-3">
          <Button variant="secondary" size="lg" block onClick={() => close(false)}>
            {state?.cancelLabel ?? 'Cancelar'}
          </Button>
          <Button variant={state?.danger ? 'danger' : 'primary'} size="lg" block onClick={() => close(true)}>
            {state?.confirmLabel ?? 'Confirmar'}
          </Button>
        </div>
      </Sheet>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm fuera de ConfirmProvider');
  return ctx;
}
