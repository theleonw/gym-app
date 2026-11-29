import { useState } from 'react';
import { useOnline, useOutbox } from '@/app/layout/SyncIndicator';
import { discardFailed, flushOutbox, retryFailed } from '@/data/offline/outbox';
import { formatTime } from '@/shared/lib/dates';
import { Badge, Button, Card, Icon, Page, Stat, useConfirm, useToast } from '@/shared/ui';

export function SyncPage() {
  const s = useOutbox();
  const online = useOnline();
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(msg);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page back title="Sincronización">
      <Card className="flex items-center gap-3">
        <Icon name={online ? 'refresh' : 'cloudOff'} className={online ? 'text-success' : 'text-warning'} />
        <div className="flex-1">
          <p className="font-semibold">{online ? 'Conectado' : 'Sin conexión'}</p>
          <p className="text-sm text-muted">
            {s.syncing ? 'Sincronizando…' : s.lastSyncAt ? `Última sincronización: ${formatTime(new Date(s.lastSyncAt).toISOString())}` : 'Aún no se ha sincronizado en esta sesión'}
          </p>
        </div>
        {s.pending === 0 && s.failed === 0 && <Badge tone="success">Al día</Badge>}
      </Card>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat label="Pendientes" value={s.pending} />
        <Stat label="Con error" value={s.failed} />
      </div>
      {s.lastError && <p className="mt-3 rounded-2xl bg-danger/10 p-3 text-sm text-danger">{s.lastError}</p>}
      <p className="mt-3 px-1 text-sm text-muted">
        Todo lo que registras se guarda primero en el teléfono y se envía a la nube cuando hay red. Un cambio pasa a "con error" tras varios intentos fallidos (por ejemplo, un dato inválido).
      </p>
      <div className="mt-4 space-y-2">
        <Button block size="lg" loading={busy} disabled={!online} icon={<Icon name="refresh" />} onClick={() => void run(flushOutbox, 'Sincronización completada')}>
          Sincronizar ahora
        </Button>
        {s.failed > 0 && (
          <>
            <Button block variant="secondary" disabled={busy} onClick={() => void run(retryFailed, 'Reintentando cambios con error')}>
              Reintentar cambios con error
            </Button>
            <Button
              block
              variant="danger"
              disabled={busy}
              onClick={async () => {
                if (await confirm({ title: `¿Descartar ${s.failed} cambios?`, message: 'No se enviarán a la nube. No se puede deshacer.', confirmLabel: 'Descartar', danger: true }))
                  await run(discardFailed, 'Cambios descartados');
              }}
            >
              Descartar cambios con error
            </Button>
          </>
        )}
      </div>
    </Page>
  );
}
