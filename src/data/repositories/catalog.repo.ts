import { toAppError, unwrap } from '@/core/errors/app-error';
import { getSupabase } from '@/core/supabase/client';
import { kvCache } from '@/data/offline/db';
import type { AlternativeSuggestion, Equipment, Exercise, ExerciseFull, MovementPattern, MuscleGroup } from '@/data/types';
import { requireUserId } from './session';

export interface Catalog {
  muscles: MuscleGroup[];
  equipment: Equipment[];
  exercises: ExerciseFull[];
}

const CACHE_KEY = 'catalog:v1';
const FRESH_MS = 12 * 60 * 60_000;

type ExerciseRow = Exercise & {
  exercise_muscles: { muscle_key: string; role: 'primary' | 'secondary' }[];
  exercise_equipment: { equipment_key: string }[];
};

async function fetchCatalog(): Promise<Catalog> {
  const sb = getSupabase();
  const [muscles, equipment, exercises] = await Promise.all([
    sb.from('muscle_groups').select('*').order('sort_order'),
    sb.from('equipment').select('*').order('sort_order'),
    sb
      .from('exercises')
      .select('*, exercise_muscles(muscle_key, role), exercise_equipment(equipment_key)')
      .eq('is_archived', false)
      .order('name_es')
      .limit(2000),
  ]);
  return {
    muscles: unwrap(muscles) as MuscleGroup[],
    equipment: unwrap(equipment) as Equipment[],
    exercises: (unwrap(exercises) as ExerciseRow[]).map(({ exercise_muscles, exercise_equipment, ...e }) => ({
      ...e,
      muscles: exercise_muscles,
      equipment: exercise_equipment.map((x) => x.equipment_key),
    })),
  };
}

/** Normaliza para búsqueda: minúsculas y sin tildes ("Press de banca" ≈ "press banca"). */
export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();

export interface ExerciseFilter {
  query?: string;
  muscle?: string | null;
  equipment?: string | null;
  favoritesOnly?: boolean;
  favorites?: ReadonlySet<string>;
  availableEquipment?: readonly string[] | null;
  pattern?: MovementPattern | null;
}

export function filterExercises(list: readonly ExerciseFull[], f: ExerciseFilter): ExerciseFull[] {
  const words = f.query ? normalize(f.query).split(/\s+/).filter((w) => w.length > 1 && !['de', 'con', 'en', 'el', 'la'].includes(w)) : [];
  return list.filter((e) => {
    if (f.muscle && !e.muscles.some((m) => m.muscle_key === f.muscle)) return false;
    if (f.equipment && !e.equipment.includes(f.equipment)) return false;
    if (f.pattern && e.movement_pattern !== f.pattern) return false;
    if (f.favoritesOnly && !f.favorites?.has(e.id)) return false;
    if (f.availableEquipment && f.availableEquipment.length > 0 && !e.equipment.every((k) => f.availableEquipment!.includes(k))) return false;
    if (words.length) {
      const hay = normalize(`${e.name_es} ${e.name_en ?? ''}`);
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

export const catalogRepo = {
  /**
   * Catálogo completo con caché local: devuelve la copia local si es reciente,
   * refresca en red si no, y si la red falla usa la copia vieja (respaldo offline).
   */
  async getCatalog(opts: { force?: boolean } = {}): Promise<Catalog> {
    if (!opts.force) {
      const fresh = await kvCache.get<Catalog>(CACHE_KEY, FRESH_MS);
      if (fresh) return fresh;
    }
    try {
      const catalog = await fetchCatalog();
      await kvCache.set(CACHE_KEY, catalog);
      return catalog;
    } catch (err) {
      const stale = await kvCache.getStale<Catalog>(CACHE_KEY);
      if (stale) return stale.value;
      throw toAppError(err);
    }
  },

  async invalidate(): Promise<void> {
    await kvCache.remove(CACHE_KEY);
  },

  async listFavorites(): Promise<string[]> {
    const uid = await requireUserId();
    const key = `favorites:${uid}`;
    try {
      const rows = unwrap(await getSupabase().from('user_favorite_exercises').select('exercise_id').eq('user_id', uid)) as {
        exercise_id: string;
      }[];
      const ids = rows.map((r) => r.exercise_id);
      await kvCache.set(key, ids);
      return ids;
    } catch (err) {
      const cached = await kvCache.get<string[]>(key);
      if (cached) return cached;
      throw err;
    }
  },

  async setFavorite(exerciseId: string, favorite: boolean): Promise<void> {
    const uid = await requireUserId();
    const sb = getSupabase();
    if (favorite) {
      unwrap(await sb.from('user_favorite_exercises').upsert({ user_id: uid, exercise_id: exerciseId }, { onConflict: 'user_id,exercise_id' }));
    } else {
      unwrap(await sb.from('user_favorite_exercises').delete().eq('user_id', uid).eq('exercise_id', exerciseId));
    }
  },

  async getNote(exerciseId: string): Promise<{ note: string; rest_seconds_override: number | null } | null> {
    const uid = await requireUserId();
    const { data, error } = await getSupabase()
      .from('user_exercise_notes')
      .select('note, rest_seconds_override')
      .eq('user_id', uid)
      .eq('exercise_id', exerciseId)
      .maybeSingle();
    if (error) throw toAppError(error);
    return data as { note: string; rest_seconds_override: number | null } | null;
  },

  async saveNote(exerciseId: string, note: string): Promise<void> {
    const uid = await requireUserId();
    const sb = getSupabase();
    if (!note.trim()) {
      unwrap(await sb.from('user_exercise_notes').delete().eq('user_id', uid).eq('exercise_id', exerciseId));
      return;
    }
    unwrap(await sb.from('user_exercise_notes').upsert({ user_id: uid, exercise_id: exerciseId, note: note.trim() }, { onConflict: 'user_id,exercise_id' }));
  },

  async createCustomExercise(input: {
    name_es: string;
    movement_pattern: MovementPattern;
    mechanic: 'compound' | 'isolation';
    primary: string[];
    secondary: string[];
    equipment: string[];
    instructions: string[];
    cues: string[];
  }): Promise<string> {
    const uid = await requireUserId();
    const sb = getSupabase();
    const slug = `${normalize(input.name_es).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ejercicio'}-${Date.now().toString(36)}`;
    const created = unwrap(
      await sb
        .from('exercises')
        .insert({
          owner_id: uid,
          source: 'custom',
          slug,
          name_es: input.name_es.trim(),
          movement_pattern: input.movement_pattern,
          mechanic: input.mechanic,
          instructions: input.instructions.filter(Boolean),
          cues: input.cues.filter(Boolean),
        })
        .select('id')
        .single(),
    ) as { id: string };
    const muscles = [
      ...input.primary.map((m) => ({ exercise_id: created.id, muscle_key: m, role: 'primary' })),
      ...input.secondary.filter((m) => !input.primary.includes(m)).map((m) => ({ exercise_id: created.id, muscle_key: m, role: 'secondary' })),
    ];
    if (muscles.length) unwrap(await sb.from('exercise_muscles').insert(muscles));
    if (input.equipment.length) {
      unwrap(await sb.from('exercise_equipment').insert(input.equipment.map((k) => ({ exercise_id: created.id, equipment_key: k }))));
    }
    await catalogRepo.invalidate();
    return created.id;
  },

  /** Alternativas instantáneas (sin IA) para intercambiar en el gym. Sin red, cae al cálculo local. */
  async suggestAlternatives(exerciseId: string, local: { catalog: Catalog; myEquipment: string[]; avoidPatterns: string[] }): Promise<AlternativeSuggestion[]> {
    try {
      const data = unwrap(await getSupabase().rpc('suggest_exercise_alternatives', { p_exercise_id: exerciseId, p_limit: 10 }));
      return data as AlternativeSuggestion[];
    } catch {
      return localAlternatives(exerciseId, local.catalog, local.myEquipment, local.avoidPatterns);
    }
  },

  /** Pide a la Edge Function que busque y cachee GIF/imagen del ejercicio (wger / ExerciseDB). */
  async resolveMedia(exerciseId: string): Promise<{ media_gif_url: string | null; media_image_url: string | null; thumbnail_url: string | null } | null> {
    const { data, error } = await getSupabase().functions.invoke('exercise-media', { body: { exercise_id: exerciseId } });
    if (error) return null;
    return data as { media_gif_url: string | null; media_image_url: string | null; thumbnail_url: string | null };
  },
};

/** Misma lógica de puntuación que la RPC, para usarla sin conexión. */
export function localAlternatives(
  exerciseId: string,
  catalog: Catalog,
  myEquipment: readonly string[],
  avoidPatterns: readonly string[],
): AlternativeSuggestion[] {
  const target = catalog.exercises.find((e) => e.id === exerciseId);
  if (!target) return [];
  const primary = target.muscles.filter((m) => m.role === 'primary').map((m) => m.muscle_key);
  const standard = new Set(catalog.equipment.filter((e) => e.is_standard).map((e) => e.key));
  return catalog.exercises
    .filter((e) => e.id !== exerciseId && !avoidPatterns.includes(e.movement_pattern))
    .map((e) => {
      const sharedPrimary = e.muscles.filter((m) => m.role === 'primary' && primary.includes(m.muscle_key)).length;
      const samePattern = e.movement_pattern === target.movement_pattern;
      const available = myEquipment.length === 0 || e.equipment.every((k) => myEquipment.includes(k));
      const allStandard = e.equipment.every((k) => standard.has(k));
      return {
        exercise_id: e.id,
        name_es: e.name_es,
        movement_pattern: e.movement_pattern,
        thumbnail_url: e.thumbnail_url,
        score: (samePattern ? 3 : 0) + sharedPrimary * 2 + (available ? 2 : -5) + (allStandard ? 1 : 0),
        same_pattern: samePattern,
        shared_primary: sharedPrimary,
        equipment_available: available,
      };
    })
    .filter((a) => a.shared_primary > 0)
    .sort((a, b) => b.score - a.score || a.name_es.localeCompare(b.name_es))
    .slice(0, 10);
}
