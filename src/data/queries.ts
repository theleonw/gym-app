import { useQuery } from '@tanstack/react-query';
import { catalogRepo } from '@/data/repositories/catalog.repo';
import { entitlementsRepo } from '@/data/repositories/entitlements.repo';
import { profileRepo } from '@/data/repositories/profile.repo';
import { routinesRepo } from '@/data/repositories/routines.repo';
import type { Entitlement, ExerciseFull, FeatureKey } from '@/data/types';

/** Claves de consulta centralizadas para invalidar con precisión. */
export const qk = {
  profile: ['profile'] as const,
  catalog: ['catalog'] as const,
  favorites: ['favorites'] as const,
  entitlements: ['entitlements'] as const,
  routines: ['routines'] as const,
  routine: (id: string) => ['routine', id] as const,
  activeRoutine: ['routine', 'active'] as const,
  history: ['history'] as const,
  session: (id: string) => ['session', id] as const,
  stats: ['stats'] as const,
  tracking: ['tracking'] as const,
};

export const useProfile = () => useQuery({ queryKey: qk.profile, queryFn: () => profileRepo.getBundle(), staleTime: 5 * 60_000 });

export const useCatalog = () => useQuery({ queryKey: qk.catalog, queryFn: () => catalogRepo.getCatalog(), staleTime: 30 * 60_000 });

export function useExerciseMap(): Map<string, ExerciseFull> {
  const { data } = useCatalog();
  return new Map((data?.exercises ?? []).map((e) => [e.id, e]));
}

export function useMuscleNames(): Map<string, string> {
  const { data } = useCatalog();
  return new Map((data?.muscles ?? []).map((m) => [m.key, m.name_es]));
}

export function useEquipmentNames(): Map<string, string> {
  const { data } = useCatalog();
  return new Map((data?.equipment ?? []).map((m) => [m.key, m.name_es]));
}

export const useFavorites = () => useQuery({ queryKey: qk.favorites, queryFn: () => catalogRepo.listFavorites() });

export const useEntitlements = () => useQuery({ queryKey: qk.entitlements, queryFn: () => entitlementsRepo.get(), staleTime: 5 * 60_000 });

export interface FeatureAccess {
  /** Mientras carga se asume habilitado: la BD y las Edge Functions aplican el límite real. */
  allowed: boolean;
  entitlement: Entitlement | undefined;
  remaining: number | null;
  loading: boolean;
}

export function useFeature(key: FeatureKey): FeatureAccess {
  const { data, isPending } = useEntitlements();
  const e = data?.find((x) => x.feature_key === key);
  const allowed = isPending || !e ? true : e.enabled && (e.kind === 'boolean' || e.quota_limit === null || e.used < e.quota_limit);
  return { allowed, entitlement: e, remaining: e?.remaining ?? null, loading: isPending };
}

export const useRoutines = () => useQuery({ queryKey: qk.routines, queryFn: () => routinesRepo.list() });
export const useRoutine = (id: string) => useQuery({ queryKey: qk.routine(id), queryFn: () => routinesRepo.getFull(id) });
export const useActiveRoutine = () => useQuery({ queryKey: qk.activeRoutine, queryFn: () => routinesRepo.getActive() });
