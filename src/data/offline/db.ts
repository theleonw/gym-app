import Dexie, { type Table } from 'dexie';
import type { ActiveWorkout } from '@/features/workout/model';

export type OutboxOp = 'upsert' | 'delete' | 'rpc';

export interface OutboxItem {
  seq?: number;
  /** Clave de coalescencia: `${table}:${pk}`. Dos upserts del mismo registro se fusionan. */
  key: string;
  op: OutboxOp;
  table: string;
  payload: Record<string, unknown>;
  /** Columnas de conflicto para upsert (por defecto 'id'). */
  onConflict?: string;
  attempts: number;
  lastError: string | null;
  failed: boolean;
  createdAt: number;
  userId: string;
}

export interface KvItem {
  key: string;
  value: unknown;
  updatedAt: number;
}

export interface ActiveWorkoutRow {
  key: 'current';
  userId: string;
  workout: ActiveWorkout;
  updatedAt: number;
}

class GymDB extends Dexie {
  outbox!: Table<OutboxItem, number>;
  kv!: Table<KvItem, string>;
  activeWorkout!: Table<ActiveWorkoutRow, string>;

  constructor() {
    super('gym-recomp');
    this.version(1).stores({
      outbox: '++seq, key, failed, userId',
      kv: 'key',
      activeWorkout: 'key',
    });
  }
}

export const db = new GymDB();

/** Caché clave/valor con marca de tiempo (catálogo, perfil, entitlements...). */
export const kvCache = {
  async get<T>(key: string, maxAgeMs?: number): Promise<T | undefined> {
    const row = await db.kv.get(key);
    if (!row) return undefined;
    if (maxAgeMs !== undefined && Date.now() - row.updatedAt > maxAgeMs) return undefined;
    return row.value as T;
  },
  async getStale<T>(key: string): Promise<{ value: T; updatedAt: number } | undefined> {
    const row = await db.kv.get(key);
    return row ? { value: row.value as T, updatedAt: row.updatedAt } : undefined;
  },
  async set(key: string, value: unknown): Promise<void> {
    await db.kv.put({ key, value, updatedAt: Date.now() });
  },
  async remove(key: string): Promise<void> {
    await db.kv.delete(key);
  },
};

/** Borra todo lo local (al cerrar sesión). */
export async function clearLocalData(): Promise<void> {
  await Promise.all([db.outbox.clear(), db.kv.clear(), db.activeWorkout.clear()]);
}
