import { round } from '../metrics/metrics';

export interface PreviousSet {
  weight_kg: number;
  reps: number;
  rir: number | null;
  set_type: string;
}

export interface Prescription {
  target_sets: number;
  rep_min: number;
  rep_max: number;
  target_rir: number | null;
}

export type ProgressionAction = 'first_time' | 'increase_load' | 'add_reps' | 'consolidate' | 'reduce_load';

export interface ProgressionSuggestion {
  action: ProgressionAction;
  weight_kg: number | null;
  /** Reps objetivo por serie efectiva. */
  reps: number[];
  message: string;
}

export interface ProgressionOptions {
  /** Incremento mínimo disponible (barra 2.5 kg; mancuernas 2 kg; máquinas según la placa). */
  increment_kg: number;
}

/**
 * Doble progresión con control de RIR:
 * 1. Si todas las series efectivas llegaron al tope del rango (y con RIR ≥ objetivo - 1) → subir carga y volver al mínimo.
 * 2. Si alguna serie quedó bajo el mínimo del rango → bajar ~5 % (fatiga o carga excesiva).
 * 3. Si no → mantener la carga y sumar 1 rep a las series que no llegaron al tope.
 */
export function suggestProgression(
  previous: readonly PreviousSet[],
  rx: Prescription,
  opts: ProgressionOptions,
): ProgressionSuggestion {
  const working = previous.filter((s) => s.set_type !== 'warmup' && s.reps > 0 && s.weight_kg >= 0);
  if (working.length === 0) {
    return {
      action: 'first_time',
      weight_kg: null,
      reps: Array.from({ length: rx.target_sets }, () => rx.rep_max),
      message: `Primera vez: elige un peso que puedas mover ${rx.rep_min}-${rx.rep_max} reps${rx.target_rir !== null ? ` dejando ${rx.target_rir} en reserva` : ''}.`,
    };
  }

  // Carga de referencia: la más usada en las series efectivas (la "carga de trabajo").
  const topWeight = mode(working.map((s) => s.weight_kg));
  const atTop = working.filter((s) => s.weight_kg === topWeight);
  const rirOk = (s: PreviousSet) => rx.target_rir === null || s.rir === null || s.rir >= rx.target_rir - 1;
  const allAtMax = atTop.length >= Math.min(rx.target_sets, working.length) && atTop.every((s) => s.reps >= rx.rep_max && rirOk(s));
  const anyBelowMin = atTop.some((s) => s.reps < rx.rep_min);

  if (allAtMax) {
    const next = roundToIncrement(topWeight + opts.increment_kg, opts.increment_kg);
    return {
      action: 'increase_load',
      weight_kg: next,
      reps: Array.from({ length: rx.target_sets }, () => rx.rep_min),
      message: `¡Rango completado! Sube a ${fmt(next)} kg y busca ${rx.rep_min}+ reps.`,
    };
  }

  if (anyBelowMin) {
    const reduced = roundToIncrement(topWeight * 0.95, opts.increment_kg);
    const weight = reduced < topWeight ? reduced : Math.max(0, topWeight - opts.increment_kg);
    return {
      action: 'reduce_load',
      weight_kg: weight,
      reps: Array.from({ length: rx.target_sets }, () => rx.rep_min),
      message: `La vez pasada quedaste bajo ${rx.rep_min} reps. Baja a ${fmt(weight)} kg y consolida técnica.`,
    };
  }

  const reps = Array.from({ length: rx.target_sets }, (_, i) => {
    const prev = atTop[i]?.reps ?? atTop[atTop.length - 1]?.reps ?? rx.rep_min;
    return Math.min(rx.rep_max, prev + 1);
  });
  const allSame = reps.every((r, i) => r === (atTop[i]?.reps ?? r));
  return {
    action: allSame ? 'consolidate' : 'add_reps',
    weight_kg: topWeight,
    reps,
    message: allSame
      ? `Consolida ${fmt(topWeight)} kg con mejor control.`
      : `Mantén ${fmt(topWeight)} kg y suma 1 rep: ${reps.join(' / ')}.`,
  };
}

/** Peso por defecto del incremento según el equipamiento. */
export function defaultIncrement(equipmentKeys: readonly string[], fallback = 2.5): number {
  if (equipmentKeys.includes('dumbbell')) return 2;
  if (equipmentKeys.some((k) => ['cable', 'lat_pulldown', 'seated_cable_row'].includes(k))) return 2.5;
  if (equipmentKeys.includes('barbell') || equipmentKeys.includes('ez_bar')) return 2.5;
  return fallback;
}

function roundToIncrement(value: number, inc: number): number {
  if (inc <= 0) return round(value, 2);
  return round(Math.round(value / inc) * inc, 2);
}

function mode(values: number[]): number {
  const counts = new Map<number, number>();
  let best = values[0] ?? 0;
  let bestCount = 0;
  for (const v of values) {
    const c = (counts.get(v) ?? 0) + 1;
    counts.set(v, c);
    if (c > bestCount || (c === bestCount && v > best)) {
      best = v;
      bestCount = c;
    }
  }
  return best;
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));
