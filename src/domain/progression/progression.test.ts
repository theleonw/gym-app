import { describe, expect, it } from 'vitest';
import { suggestProgression } from './progression';

const rx = { target_sets: 3, rep_min: 6, rep_max: 8, target_rir: 2 };
const s = (weight_kg: number, reps: number, rir: number | null = 2) => ({ weight_kg, reps, rir, set_type: 'working' });

describe('suggestProgression', () => {
  it('primera vez sin historial', () => {
    expect(suggestProgression([], rx, { increment_kg: 2.5 }).action).toBe('first_time');
  });

  it('sube carga cuando todas las series llegan al tope', () => {
    const r = suggestProgression([s(80, 8), s(80, 8), s(80, 8)], rx, { increment_kg: 2.5 });
    expect(r.action).toBe('increase_load');
    expect(r.weight_kg).toBe(82.5);
    expect(r.reps).toEqual([6, 6, 6]);
  });

  it('no sube si llegó al tope pero con RIR muy bajo', () => {
    const r = suggestProgression([s(80, 8, 0), s(80, 8, 0), s(80, 8, 0)], rx, { increment_kg: 2.5 });
    expect(r.action).not.toBe('increase_load');
  });

  it('suma reps dentro del rango', () => {
    const r = suggestProgression([s(80, 8), s(80, 7), s(80, 6)], rx, { increment_kg: 2.5 });
    expect(r.action).toBe('add_reps');
    expect(r.weight_kg).toBe(80);
    expect(r.reps).toEqual([8, 8, 7]);
  });

  it('baja carga si quedó bajo el mínimo', () => {
    const r = suggestProgression([s(100, 5), s(100, 4)], rx, { increment_kg: 2.5 });
    expect(r.action).toBe('reduce_load');
    expect(r.weight_kg).toBe(95);
  });

  it('ignora calentamientos', () => {
    const r = suggestProgression([{ weight_kg: 40, reps: 12, rir: null, set_type: 'warmup' }], rx, { increment_kg: 2.5 });
    expect(r.action).toBe('first_time');
  });
});
