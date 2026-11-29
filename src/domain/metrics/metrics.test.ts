import { describe, expect, it } from 'vitest';
import { detectLivePRs, estimate1RM, sessionTotals } from './metrics';

describe('metrics', () => {
  it('estimate1RM usa Epley y limita a 12 reps', () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(80, 8)).toBe(101.3);
    expect(estimate1RM(50, 15)).toBeNull();
    expect(estimate1RM(0, 5)).toBeNull();
  });

  it('sessionTotals excluye calentamiento y series no completadas', () => {
    const t = sessionTotals([
      { weight_kg: 40, reps: 10, set_type: 'warmup', is_completed: true },
      { weight_kg: 80, reps: 8, set_type: 'working', is_completed: true },
      { weight_kg: 80, reps: 7, set_type: 'working', is_completed: true },
      { weight_kg: 80, reps: 0, set_type: 'working', is_completed: false },
    ]);
    expect(t).toEqual({ completedSets: 3, workingSets: 2, volumeKg: 1200 });
  });

  it('detectLivePRs compara contra marcas previas', () => {
    const bests = { best_weight_kg: 80, best_e1rm: 101.3, best_set_volume: 640 };
    expect(detectLivePRs({ weight_kg: 82.5, reps: 8, set_type: 'working' }, bests)).toEqual([
      'max_weight',
      'max_e1rm',
      'max_set_volume',
    ]);
    expect(detectLivePRs({ weight_kg: 70, reps: 8, set_type: 'working' }, bests)).toEqual([]);
    expect(detectLivePRs({ weight_kg: 100, reps: 8, set_type: 'warmup' }, bests)).toEqual([]);
    expect(detectLivePRs({ weight_kg: 100, reps: 8, set_type: 'working' }, undefined)).toEqual([]);
  });
});
