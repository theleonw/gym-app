import { describe, expect, it } from 'vitest';
import { estimateCardioKcal } from './calories';

describe('estimateCardioKcal', () => {
  it('30 min de caminadora moderada a 80 kg ≈ 200 kcal', () => {
    expect(estimateCardioKcal({ type: 'treadmill', intensity: 'moderate', durationSeconds: 1800, bodyweightKg: 80 })).toBe(200);
  });
  it('la inclinación suma calorías', () => {
    const flat = estimateCardioKcal({ type: 'treadmill', intensity: 'low', durationSeconds: 1800, bodyweightKg: 80 });
    const incline = estimateCardioKcal({ type: 'treadmill', intensity: 'low', durationSeconds: 1800, bodyweightKg: 80, inclinePct: 12 });
    expect(incline).toBeGreaterThan(flat);
  });
});
