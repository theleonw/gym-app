export type CardioType =
  | 'treadmill' | 'stationary_bike' | 'elliptical' | 'stair_climber' | 'rower'
  | 'outdoor_walk' | 'outdoor_run' | 'outdoor_bike' | 'swimming' | 'hiit' | 'other';
export type CardioIntensity = 'low' | 'moderate' | 'high' | 'intervals';

/** MET aproximados (Compendium of Physical Activities) por tipo e intensidad. */
const MET: Record<CardioType, Record<CardioIntensity, number>> = {
  treadmill:       { low: 3.5, moderate: 5.0, high: 9.0, intervals: 8.0 },
  stationary_bike: { low: 3.5, moderate: 6.8, high: 8.8, intervals: 8.5 },
  elliptical:      { low: 4.0, moderate: 5.0, high: 7.0, intervals: 7.0 },
  stair_climber:   { low: 6.0, moderate: 8.8, high: 10.0, intervals: 9.5 },
  rower:           { low: 4.8, moderate: 7.0, high: 8.5, intervals: 9.0 },
  outdoor_walk:    { low: 3.0, moderate: 4.3, high: 5.0, intervals: 5.0 },
  outdoor_run:     { low: 7.0, moderate: 9.8, high: 11.5, intervals: 11.0 },
  outdoor_bike:    { low: 4.0, moderate: 7.5, high: 10.0, intervals: 9.0 },
  swimming:        { low: 5.0, moderate: 7.0, high: 9.8, intervals: 9.0 },
  hiit:            { low: 6.0, moderate: 8.0, high: 10.0, intervals: 10.0 },
  other:           { low: 3.5, moderate: 5.0, high: 7.0, intervals: 7.0 },
};

export const CARDIO_LABELS: Record<CardioType, string> = {
  treadmill: 'Caminadora',
  stationary_bike: 'Bicicleta estática',
  elliptical: 'Elíptica',
  stair_climber: 'Escaladora',
  rower: 'Remo',
  outdoor_walk: 'Caminata exterior',
  outdoor_run: 'Carrera exterior',
  outdoor_bike: 'Bici exterior',
  swimming: 'Natación',
  hiit: 'HIIT',
  other: 'Otro',
};

export const INTENSITY_LABELS: Record<CardioIntensity, string> = {
  low: 'Suave',
  moderate: 'Moderada',
  high: 'Alta',
  intervals: 'Intervalos',
};

/**
 * kcal ≈ MET × peso(kg) × horas. En caminadora con inclinación se suma ~0.1 MET por cada 1 % (aprox. ACSM).
 */
export function estimateCardioKcal(params: {
  type: CardioType;
  intensity: CardioIntensity;
  durationSeconds: number;
  bodyweightKg: number;
  inclinePct?: number | null;
}): number {
  let met = MET[params.type][params.intensity];
  if (params.type === 'treadmill' && params.inclinePct && params.inclinePct > 0) {
    met += Math.min(params.inclinePct, 15) * 0.1 * (params.intensity === 'low' ? 1.2 : 1);
  }
  const hours = params.durationSeconds / 3600;
  return Math.max(0, Math.round(met * params.bodyweightKg * hours));
}
