/** Calculadora de discos: qué poner a cada lado de la barra para llegar a un peso. */
export const DEFAULT_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25] as const;

export interface PlateResult {
  perSide: number[];
  achieved: number;
  remainder: number;
}

export function platesFor(target: number, bar = 20, available: readonly number[] = DEFAULT_PLATES): PlateResult {
  if (target <= bar) return { perSide: [], achieved: bar, remainder: Math.max(0, Math.round((target - bar) * 100) / 100) };
  let side = Math.round(((target - bar) / 2) * 1000) / 1000;
  const perSide: number[] = [];
  for (const p of [...available].sort((a, b) => b - a)) {
    while (side + 1e-9 >= p) {
      perSide.push(p);
      side = Math.round((side - p) * 1000) / 1000;
    }
  }
  const achieved = Math.round((bar + perSide.reduce((a, b) => a + b, 0) * 2) * 100) / 100;
  return { perSide, achieved, remainder: Math.round((target - achieved) * 100) / 100 };
}
