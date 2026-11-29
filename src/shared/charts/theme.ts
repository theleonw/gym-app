/**
 * Paleta de gráficas para el tema oscuro (validada con el validador de paleta para superficie oscura).
 * Orden fijo: la serie 1 siempre es azul, la 2 naranja. Nunca se reciclan por rango.
 */
export const chart = {
  series: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'] as const,
  grid: '#303030',
  axis: '#474747',
  tick: '#9c9c9c',
  ink: '#efefef',
  surface: '#151518',
  good: '#53c556',
};

export const axisProps = {
  stroke: chart.axis,
  tick: { fill: chart.tick, fontSize: 11 },
  tickLine: false,
  axisLine: { stroke: chart.axis },
} as const;

export const tooltipProps = {
  contentStyle: { background: '#1f1f24', border: '1px solid #2e2e35', borderRadius: 12, color: chart.ink, fontSize: 13 },
  labelStyle: { color: chart.tick },
  itemStyle: { color: chart.ink },
  cursor: { stroke: chart.axis, strokeWidth: 1 },
} as const;
