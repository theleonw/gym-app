import type { SupabaseClient } from '@supabase/supabase-js';

export interface CatalogEntry {
  id: string;
  slug: string;
  name_es: string;
  movement_pattern: string;
  mechanic: string;
  primary: string[];
  secondary: string[];
  equipment: string[];
}

export interface UserContext {
  profile: { sex: string | null; birth_date: string | null; height_cm: number | null; display_name: string | null };
  training: {
    experience_level: string;
    goal: string;
    days_per_week: number;
    session_minutes_min: number;
    session_minutes_max: number;
    preferred_weekdays: number[];
    priority_muscles: string[];
    start_weight_kg: number | null;
    target_weight_kg: number | null;
    target_body_fat_pct: number | null;
    composition_goal_notes: string | null;
    only_standard_equipment: boolean;
  };
  latestWeightKg: number | null;
  equipment: string[];
  injuries: { body_part: string; description: string | null; severity: number; avoid_patterns: string[]; avoid_exercise_ids: string[] }[];
  catalog: CatalogEntry[];
}

/** Carga el contexto del usuario con SU cliente (RLS) y filtra el catálogo a lo que puede hacer. */
export async function loadUserContext(sb: SupabaseClient, userId: string): Promise<UserContext> {
  const [profile, training, weight, equipment, injuries, exercises, standardEq] = await Promise.all([
    sb.from('profiles').select('sex, birth_date, height_cm, display_name').eq('id', userId).single(),
    sb.from('training_profiles').select('*').eq('user_id', userId).single(),
    sb.from('body_weight_logs').select('weight_kg').eq('user_id', userId).order('measured_at', { ascending: false }).limit(1).maybeSingle(),
    sb.from('user_equipment').select('equipment_key').eq('user_id', userId),
    sb.from('user_injuries').select('body_part, description, severity, avoid_patterns, avoid_exercise_ids').eq('user_id', userId).eq('is_active', true),
    sb
      .from('exercises')
      .select('id, slug, name_es, movement_pattern, mechanic, exercise_muscles(muscle_key, role), exercise_equipment(equipment_key)')
      .eq('is_archived', false)
      .limit(2000),
    sb.from('equipment').select('key').eq('is_standard', true),
  ]);
  if (training.error) throw training.error;
  if (exercises.error) throw exercises.error;

  const myEquipment = (equipment.data ?? []).map((r: { equipment_key: string }) => r.equipment_key);
  const standard = new Set((standardEq.data ?? []).map((r: { key: string }) => r.key));
  const inj = (injuries.data ?? []) as UserContext['injuries'];
  const avoidPatterns = new Set(inj.flatMap((i) => i.avoid_patterns));
  const avoidIds = new Set(inj.flatMap((i) => i.avoid_exercise_ids));
  const onlyStandard = training.data.only_standard_equipment !== false;

  type Row = {
    id: string; slug: string; name_es: string; movement_pattern: string; mechanic: string;
    exercise_muscles: { muscle_key: string; role: string }[];
    exercise_equipment: { equipment_key: string }[];
  };
  const catalog = ((exercises.data ?? []) as Row[])
    .map((e) => ({
      id: e.id,
      slug: e.slug,
      name_es: e.name_es,
      movement_pattern: e.movement_pattern,
      mechanic: e.mechanic,
      primary: e.exercise_muscles.filter((m) => m.role === 'primary').map((m) => m.muscle_key),
      secondary: e.exercise_muscles.filter((m) => m.role === 'secondary').map((m) => m.muscle_key),
      equipment: e.exercise_equipment.map((q) => q.equipment_key),
    }))
    .filter((e) => !avoidPatterns.has(e.movement_pattern) && !avoidIds.has(e.id))
    .filter((e) => !onlyStandard || e.equipment.every((k) => standard.has(k)))
    .filter((e) => myEquipment.length === 0 || e.equipment.every((k) => myEquipment.includes(k)));

  return {
    profile: profile.data ?? { sex: null, birth_date: null, height_cm: null, display_name: null },
    training: training.data,
    latestWeightKg: weight.data ? Number(weight.data.weight_kg) : null,
    equipment: myEquipment,
    injuries: inj,
    catalog,
  };
}

/** Catálogo compacto para el prompt: una línea por ejercicio. */
export function catalogForPrompt(catalog: CatalogEntry[]): string {
  return catalog
    .map((e) => `${e.slug} | ${e.name_es} | ${e.movement_pattern} | ${e.mechanic} | P:${e.primary.join(',')} | S:${e.secondary.join(',') || '-'} | ${e.equipment.join('+') || 'peso corporal'}`)
    .join('\n');
}

export function ageFrom(birth: string | null): number | null {
  if (!birth) return null;
  const d = new Date(birth);
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  if (now < new Date(now.getFullYear(), d.getMonth(), d.getDate())) age--;
  return age;
}

export async function recordGeneration(
  admin: SupabaseClient,
  row: {
    user_id: string;
    task: 'generate_routine' | 'adapt_routine' | 'swap_exercise' | 'progression_analysis';
    status: 'succeeded' | 'failed';
    provider: string;
    model: string;
    prompt_version: string;
    input_context: unknown;
    output_json?: unknown;
    error_code?: string;
    error_detail?: string;
    attempts?: number;
    input_tokens?: number | null;
    output_tokens?: number | null;
    latency_ms?: number;
  },
): Promise<string> {
  const { data, error } = await admin
    .from('ai_generations')
    .insert({ ...row, completed_at: new Date().toISOString() })
    .select('id')
    .single();
  if (error) throw error;
  return data.id as string;
}
