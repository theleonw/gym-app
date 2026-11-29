import type { RoutinePayloadInput } from '@/domain/routine/routine-schema';
import type { ExerciseFull } from '@/data/types';

/** [slug, series, repMin, repMax, descanso(s), RIR] */
type Row = [string, number, number, number, number, number];
interface TemplateDay {
  name: string;
  focus: string;
  minutes: number;
  rows: Row[];
}
export interface RoutineTemplate {
  key: string;
  name: string;
  tagline: string;
  daysPerWeek: number;
  level: string;
  days: TemplateDay[];
}

export const ROUTINE_TEMPLATES: RoutineTemplate[] = [
  {
    key: 'ppl',
    name: 'Push / Pull / Legs',
    tagline: 'Clásico de hipertrofia: empuje, tirón y pierna. Repite el ciclo 1 o 2 veces por semana.',
    daysPerWeek: 3,
    level: 'Intermedio',
    days: [
      {
        name: 'Push',
        focus: 'Pecho, hombro y tríceps',
        minutes: 65,
        rows: [
          ['barbell-bench-press', 4, 6, 8, 150, 2],
          ['incline-dumbbell-press', 3, 8, 12, 120, 2],
          ['seated-dumbbell-shoulder-press', 3, 8, 12, 120, 2],
          ['dumbbell-lateral-raise', 3, 12, 20, 60, 1],
          ['cable-fly', 2, 12, 15, 60, 1],
          ['cable-triceps-pushdown', 3, 10, 15, 60, 1],
        ],
      },
      {
        name: 'Pull',
        focus: 'Espalda, deltoide posterior y bíceps',
        minutes: 65,
        rows: [
          ['pull-up', 4, 5, 10, 150, 2],
          ['barbell-row', 3, 6, 10, 120, 2],
          ['seated-cable-row', 3, 10, 12, 90, 2],
          ['face-pull', 3, 12, 20, 60, 1],
          ['incline-dumbbell-curl', 3, 8, 12, 60, 1],
          ['hammer-curl', 2, 10, 15, 60, 1],
        ],
      },
      {
        name: 'Legs',
        focus: 'Cuádriceps, femoral, glúteo y pantorrilla',
        minutes: 70,
        rows: [
          ['barbell-back-squat', 4, 5, 8, 180, 2],
          ['romanian-deadlift', 3, 8, 10, 150, 2],
          ['leg-press', 3, 10, 15, 120, 2],
          ['lying-leg-curl', 3, 10, 15, 90, 1],
          ['leg-extension', 2, 12, 15, 60, 1],
          ['standing-calf-raise', 4, 10, 15, 60, 1],
        ],
      },
    ],
  },
  {
    key: 'upper-lower',
    name: 'Torso / Pierna',
    tagline: 'Cuatro días, cada músculo dos veces por semana. Ideal para recomposición.',
    daysPerWeek: 4,
    level: 'Principiante a intermedio',
    days: [
      {
        name: 'Torso A',
        focus: 'Fuerza de torso',
        minutes: 60,
        rows: [
          ['barbell-bench-press', 4, 5, 8, 150, 2],
          ['barbell-row', 4, 6, 10, 150, 2],
          ['seated-dumbbell-shoulder-press', 3, 8, 12, 120, 2],
          ['lat-pulldown', 3, 10, 12, 90, 2],
          ['ez-bar-skull-crusher', 2, 10, 15, 60, 1],
          ['barbell-curl', 2, 10, 15, 60, 1],
        ],
      },
      {
        name: 'Pierna A',
        focus: 'Sentadilla y cadena posterior',
        minutes: 60,
        rows: [
          ['barbell-back-squat', 4, 5, 8, 180, 2],
          ['romanian-deadlift', 3, 8, 10, 150, 2],
          ['walking-lunge', 3, 10, 12, 90, 2],
          ['seated-leg-curl', 3, 10, 15, 75, 1],
          ['standing-calf-raise', 4, 10, 15, 60, 1],
          ['cable-crunch', 3, 10, 15, 60, 1],
        ],
      },
      {
        name: 'Torso B',
        focus: 'Hipertrofia de torso',
        minutes: 60,
        rows: [
          ['incline-dumbbell-press', 4, 8, 12, 120, 2],
          ['chest-supported-dumbbell-row', 4, 8, 12, 120, 2],
          ['machine-shoulder-press', 3, 10, 12, 90, 2],
          ['cable-lateral-raise', 3, 12, 20, 60, 1],
          ['overhead-cable-triceps-extension', 3, 10, 15, 60, 1],
          ['hammer-curl', 3, 10, 15, 60, 1],
        ],
      },
      {
        name: 'Pierna B',
        focus: 'Glúteo y cuádriceps',
        minutes: 60,
        rows: [
          ['barbell-hip-thrust', 4, 8, 12, 120, 2],
          ['hack-squat', 3, 8, 12, 150, 2],
          ['bulgarian-split-squat', 3, 8, 12, 90, 2],
          ['lying-leg-curl', 3, 10, 15, 75, 1],
          ['leg-press-calf-raise', 4, 12, 20, 60, 1],
          ['hanging-knee-raise', 3, 10, 15, 60, 1],
        ],
      },
    ],
  },
  {
    key: 'full-body',
    name: 'Full Body 3 días',
    tagline: 'Todo el cuerpo en cada sesión. Máxima eficiencia si tienes poco tiempo.',
    daysPerWeek: 3,
    level: 'Principiante',
    days: [
      {
        name: 'Full Body A',
        focus: 'Sentadilla, press y remo',
        minutes: 55,
        rows: [
          ['barbell-back-squat', 3, 6, 8, 150, 2],
          ['barbell-bench-press', 3, 6, 10, 150, 2],
          ['seated-cable-row', 3, 8, 12, 90, 2],
          ['dumbbell-lateral-raise', 2, 12, 20, 60, 1],
          ['plank', 3, 30, 60, 60, 2],
        ],
      },
      {
        name: 'Full Body B',
        focus: 'Bisagra, jalón y press inclinado',
        minutes: 55,
        rows: [
          ['romanian-deadlift', 3, 8, 10, 150, 2],
          ['lat-pulldown', 3, 8, 12, 90, 2],
          ['incline-dumbbell-press', 3, 8, 12, 90, 2],
          ['leg-extension', 2, 12, 15, 60, 1],
          ['hammer-curl', 2, 10, 15, 60, 1],
        ],
      },
      {
        name: 'Full Body C',
        focus: 'Prensa, hombro y tirón',
        minutes: 55,
        rows: [
          ['leg-press', 3, 10, 15, 120, 2],
          ['seated-dumbbell-shoulder-press', 3, 8, 12, 90, 2],
          ['one-arm-dumbbell-row', 3, 8, 12, 90, 2],
          ['lying-leg-curl', 2, 10, 15, 60, 1],
          ['cable-triceps-pushdown', 2, 10, 15, 60, 1],
          ['standing-calf-raise', 3, 10, 15, 60, 1],
        ],
      },
    ],
  },
];

/** Convierte una plantilla en el payload de save_routine usando los IDs del catálogo. Salta ejercicios que no existan. */
export function templatePayload(t: RoutineTemplate, bySlug: Map<string, ExerciseFull>): RoutinePayloadInput {
  return {
    name: t.name,
    description: t.tagline,
    source: 'template',
    activate: true,
    days: t.days.map((d) => ({
      name: d.name,
      focus: d.focus,
      estimated_minutes: d.minutes,
      exercises: d.rows
        .map(([slug, sets, min, max, rest, rir]) => {
          const e = bySlug.get(slug);
          return e ? { exercise_id: e.id, target_sets: sets, warmup_sets: 0, rep_min: min, rep_max: max, rest_seconds: rest, target_rir: rir } : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
    })),
  };
}
