import { describe, expect, it } from 'vitest';
import { movingAverage7, weeklyRate } from './trend';

describe('bodyweight trend', () => {
  it('media móvil usa ventana de 7 días calendario', () => {
    const r = movingAverage7([
      { local_date: '2026-11-01', weight_kg: 80 },
      { local_date: '2026-11-02', weight_kg: 82 },
      { local_date: '2026-11-10', weight_kg: 78 },
    ]);
    expect(r[1]!.avg7).toBe(81);
    expect(r[2]!.avg7).toBe(78);
  });

  it('weeklyRate detecta pérdida de ~0.5 kg/semana', () => {
    const pts = Array.from({ length: 21 }, (_, i) => ({
      local_date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      weight_kg: 85 - (0.5 / 7) * i,
    }));
    expect(weeklyRate(pts)).toBeCloseTo(-0.5, 1);
  });

  it('weeklyRate necesita datos suficientes', () => {
    expect(weeklyRate([{ local_date: '2026-11-01', weight_kg: 80 }])).toBeNull();
  });
});
