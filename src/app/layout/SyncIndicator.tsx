import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getOutboxState, subscribeOutbox, type OutboxState } from '@/data/offline/outbox';
import { isOnline, onConnectivityChange } from '@/native/network';
import { Icon } from '@/shared/ui';

export function useOutbox(): OutboxState {
  const [s, setS] = useState(getOutboxState());
  useEffect(() => subscribeOutbox(setS), []);
  return s;
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    void isOnline().then(setOnline);
    return onConnectivityChange(setOnline);
  }, []);
  return online;
}

/** Franja superior discreta: sin conexión / cambios pendientes / errores de sincronización. */
export function SyncBanner() {
  const online = useOnline();
  const s = useOutbox();
  if (online && s.failed === 0) return null;
  return (
    <Link
      to="/settings/sync"
      className={`safe-top fixed inset-x-0 top-0 z-40 flex items-center justify-center gap-2 px-3 pb-1 text-xs font-semibold ${s.failed > 0 ? 'bg-danger/90 text-white' : 'bg-warning/90 text-black'}`}
    >
      <Icon name="cloudOff" size={14} />
      {!online ? `Sin conexión${s.pending ? ` · ${s.pending} cambios por sincronizar` : ' · todo se guarda en el teléfono'}` : `${s.failed} cambios no se pudieron sincronizar`}
    </Link>
  );
}
