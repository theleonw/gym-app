import { getSupabase } from '@/core/supabase/client';
import { toAppError } from '@/core/errors/app-error';
import { db, type OutboxItem } from './db';

const MAX_ATTEMPTS = 6;

type Listener = (state: OutboxState) => void;
export interface OutboxState {
  pending: number;
  failed: number;
  syncing: boolean;
  lastSyncAt: number | null;
  lastError: string | null;
}

let state: OutboxState = { pending: 0, failed: 0, syncing: false, lastSyncAt: null, lastError: null };
const listeners = new Set<Listener>();

function setState(patch: Partial<OutboxState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l(state);
}

export function subscribeOutbox(l: Listener): () => void {
  listeners.add(l);
  l(state);
  return () => listeners.delete(l);
}
export const getOutboxState = () => state;

async function refreshCounts() {
  const [pending, failed] = await Promise.all([
    db.outbox.filter((i) => !i.failed).count(),
    db.outbox.filter((i) => i.failed).count(),
  ]);
  setState({ pending, failed });
}

/**
 * Encola una escritura. Si ya hay un upsert pendiente del mismo registro, se fusiona
 * (gana el payload más nuevo, se conserva la posición en la cola para respetar el orden padre→hijo).
 */
export async function enqueue(item: {
  op: OutboxItem['op'];
  table: string;
  pk: string;
  payload: Record<string, unknown>;
  onConflict?: string;
  userId: string;
}): Promise<void> {
  const key = `${item.table}:${item.pk}`;
  await db.transaction('rw', db.outbox, async () => {
    const existing = await db.outbox.where('key').equals(key).filter((i) => !i.failed).first();
    if (existing && item.op === 'upsert' && existing.op === 'upsert') {
      await db.outbox.update(existing.seq!, { payload: { ...existing.payload, ...item.payload } });
      return;
    }
    if (item.op === 'delete') {
      await db.outbox.where('key').equals(key).filter((i) => i.op === 'upsert').delete();
    }
    const row: OutboxItem = {
      key,
      op: item.op,
      table: item.table,
      payload: item.payload,
      attempts: 0,
      lastError: null,
      failed: false,
      createdAt: Date.now(),
      userId: item.userId,
    };
    if (item.onConflict !== undefined) row.onConflict = item.onConflict;
    await db.outbox.add(row);
  });
  await refreshCounts();
  scheduleFlush(0);
}

async function execute(item: OutboxItem): Promise<void> {
  const sb = getSupabase();
  if (item.op === 'upsert') {
    const { error } = await sb.from(item.table).upsert(item.payload, { onConflict: item.onConflict ?? 'id' });
    if (error) throw error;
  } else if (item.op === 'delete') {
    let q = sb.from(item.table).delete();
    for (const [col, val] of Object.entries(item.payload)) q = q.eq(col, val as string);
    const { error } = await q;
    if (error) throw error;
  } else {
    const { error } = await sb.rpc(item.table, item.payload);
    if (error) throw error;
  }
}

let flushing: Promise<void> | null = null;

/** Envía la cola en orden. Se detiene ante errores de red; los errores permanentes se apartan tras varios intentos. */
export function flushOutbox(): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    setState({ syncing: true });
    try {
      const { data } = await getSupabase().auth.getSession();
      const userId = data.session?.user.id;
      if (!userId) return;
      for (;;) {
        const item = await db.outbox.orderBy('seq').filter((i) => !i.failed && i.userId === userId).first();
        if (!item) break;
        try {
          await execute(item);
          await db.outbox.delete(item.seq!);
        } catch (err) {
          const appErr = toAppError(err);
          const attempts = item.attempts + 1;
          if (appErr.retryable || appErr.code === 'unauthenticated') {
            await db.outbox.update(item.seq!, { attempts, lastError: appErr.message });
            setState({ lastError: appErr.userMessage });
            scheduleFlush(backoff(attempts));
            break;
          }
          await db.outbox.update(item.seq!, { attempts, lastError: appErr.message, failed: attempts >= MAX_ATTEMPTS });
          if (attempts < MAX_ATTEMPTS) {
            scheduleFlush(backoff(attempts));
            break;
          }
        }
      }
      setState({ lastSyncAt: Date.now() });
    } finally {
      await refreshCounts();
      setState({ syncing: false });
      flushing = null;
    }
  })();
  return flushing;
}

/** Reintenta los elementos apartados por errores (botón "Reintentar" en Ajustes). */
export async function retryFailed(): Promise<void> {
  await db.outbox.filter((i) => i.failed).modify({ failed: false, attempts: 0 });
  await refreshCounts();
  await flushOutbox();
}

export async function discardFailed(): Promise<void> {
  await db.outbox.filter((i) => i.failed).delete();
  await refreshCounts();
}

/** Espera a que la cola quede vacía (o falle). Útil antes de llamar RPCs que leen esos datos. */
export async function drainOutbox(timeoutMs = 15_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await flushOutbox();
    const pending = await db.outbox.filter((i) => !i.failed).count();
    if (pending === 0) return true;
    await new Promise((r) => setTimeout(r, 800));
  }
  return false;
}

let timer: ReturnType<typeof setTimeout> | null = null;
function scheduleFlush(delayMs: number) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void flushOutbox();
  }, delayMs);
}

const backoff = (attempt: number) => Math.min(60_000, 1000 * 2 ** Math.min(attempt, 6));

export async function initOutbox(): Promise<void> {
  await refreshCounts();
  scheduleFlush(500);
}
