import { describe, expect, it } from 'vitest';
import { achievements, bestPerExercise, monthVsMonth, pctChange, strengthTrend, weightGoalEta } from './progress';

const s = (local_date: string, v = 1000) => ({ local_date, total_volume_kg: v, working_sets: 10, pr_count: 1, duration_seconds: 3600 });

describe('monthVsMonth', () => {
  it('compara hasta el mismo día del mes anterior', () => {
    const r = monthVsMonth([s('2026-10-05'), s('2026-10-20'), s('2026-11-03'), s('2026-11-10')], '2026-11-10');
    expect(r.current.sessions).toBe(2);
    expect(r.previous.sessions).toBe(1);
  });
  it('maneja enero contra diciembre y meses cortos', () => {
    const r = monthVsMonth([s('2025-12-31'), s('2026-01-02')], '2026-01-31');
    expect(r.previous.sessions).toBe(1);
    expect(r.current.sessions).toBe(1);
    const m = monthVsMonth([s('2026-02-28'), s('2026-03-30')], '2026-03-31');
    expect(m.previous.sessions).toBe(1);
  });
});

describe('pctChange', () => {
  it('calcula y evita dividir entre cero', () => {
    expect(pctChange(110, 100)).toBe(10);
    expect(pctChange(5, 0)).toBeNull();
    expect(pctChange(0, 0)).toBe(0);
  });
});

describe('strengthTrend', () => {
  it('acumula el mejor 1RM por ejercicio y no baja', () => {
    const pts = [
      { exercise_id: 'a', local_date: '2026-11-02', best_e1rm: 100 },
      { exercise_id: 'b', local_date: '2026-11-03', best_e1rm: 80 },
      { exercise_id: 'a', local_date: '2026-11-10', best_e1rm: 95 },
      { exercise_id: 'b', local_date: '2026-11-11', best_e1rm: 85 },
    ];
    const r = strengthTrend(pts, ['a', 'b'], (d) => (d < '2026-11-09' ? 'w1' : 'w2'));
    expect(r).toEqual([{ week: 'w1', total: 180 }, { week: 'w2', total: 185 }]);
  });
});

describe('weightGoalEta', () => {
  const trend = Array.from({ length: 29 }, (_, i) => ({ local_date: `2026-11-${String(i + 1).padStart(2, '0')}`, avg_7d: 80 - i * (0.5 / 7) }));
  it('estima semanas hasta la meta si el ritmo va hacia ella', () => {
    const r = weightGoalEta(trend, 76, '2026-11-29');
    expect(r.ratePerWeek).toBeCloseTo(-0.5, 1);
    expect(r.weeks).toBe(4);
    expect(r.etaDate).toBe('2026-12-27');
  });
  it('sin ETA si se aleja de la meta', () => {
    expect(weightGoalEta(trend, 85, '2026-11-29').etaDate).toBeNull();
  });
});

describe('achievements', () => {
  it('desbloquea por umbral', () => {
    const a = achievements({ totalSessions: 12, totalVolumeKg: 0, totalPrs: 0, bestWeekStreak: 0, bestStepStreak: 0, longestSessionMin: 95, earlySessions: 0 });
    expect(a.find((x) => x.id === 'sessions-10')?.unlocked).toBe(true);
    expect(a.find((x) => x.id === 'sessions-50')?.progress).toBe(12);
    expect(a.find((x) => x.id === 'marathon')?.unlocked).toBe(true);
  });
});

describe('bestPerExercise', () => {
  it('se queda con el valor más alto por tipo', () => {
    const m = bestPerExercise([
      { exercise_id: 'a', record_type: 'max_weight', value: 100, achieved_at: '1' },
      { exercise_id: 'a', record_type: 'max_weight', value: 110, achieved_at: '2' },
    ]);
    expect(m.get('a')?.get('max_weight')?.value).toBe(110);
  });
});
