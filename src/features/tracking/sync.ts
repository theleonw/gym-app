import type { QueryClient } from '@tanstack/react-query';
import { flushOutbox } from '@/data/offline/outbox';
import { qk } from '@/data/queries';

/** Tras guardar algo offline-first: intenta enviarlo y refresca las vistas que dependen de ello. */
export async function afterLocalWrite(qc: QueryClient): Promise<void> {
  await flushOutbox().catch(() => undefined);
  void qc.invalidateQueries({ queryKey: qk.tracking });
  void qc.invalidateQueries({ queryKey: qk.stats });
}
