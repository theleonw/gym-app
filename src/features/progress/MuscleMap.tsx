import { motion } from 'motion/react';
import { useState } from 'react';

type Shape = { k: string; d?: string; e?: [number, number, number, number]; r?: [number, number, number, number] };

// Silueta estilizada, vista frontal y trasera (viewBox 120×240). Cada forma pertenece a un grupo muscular.
const mirror = (k: string, cx: number, cy: number, rx: number, ry: number): Shape[] => [
  { k, e: [cx, cy, rx, ry] },
  { k, e: [120 - cx, cy, rx, ry] },
];

const FRONT: Shape[] = [
  ...mirror('side_delts', 29, 56, 5, 9),
  ...mirror('front_delts', 38, 50, 7, 8),
  ...mirror('chest', 50.5, 59, 9.5, 10),
  ...mirror('biceps', 30, 78, 5.5, 12),
  ...mirror('forearms', 26, 106, 5, 13),
  { k: 'abs', r: [52, 72, 16, 40] },
  ...mirror('obliques', 45, 92, 5, 14),
  ...mirror('abductors', 39.5, 124, 5, 9),
  ...mirror('adductors', 56, 136, 3.5, 12),
  ...mirror('quads', 47.5, 150, 8.5, 24),
  ...mirror('calves', 47.5, 198, 6, 16),
];

const BACK: Shape[] = [
  { k: 'traps', d: 'M60 34 L75 46 L60 66 L45 46 Z' },
  ...mirror('rear_delts', 36, 52, 7, 8),
  ...mirror('upper_back', 51, 64, 6.5, 8),
  { k: 'lats', d: 'M44 60 Q36 80 48 102 L56 98 L55 72 Z' },
  { k: 'lats', d: 'M76 60 Q84 80 72 102 L64 98 L65 72 Z' },
  ...mirror('triceps', 29.5, 78, 5.5, 12),
  ...mirror('forearms', 26, 106, 5, 13),
  { k: 'lower_back', r: [53, 92, 14, 22] },
  ...mirror('glutes', 50, 127, 10, 10.5),
  ...mirror('hamstrings', 49, 158, 8.5, 21),
  ...mirror('calves', 48, 194, 7, 14),
];

/** Escala de intensidad por series efectivas semanales (una sola tonalidad, de oscuro a ember). */
function fill(sets: number): string {
  if (sets <= 0) return '#24242d';
  if (sets < 4) return '#5a2a1a';
  if (sets < 8) return '#a3401c';
  if (sets < 12) return '#ff6a2b';
  return '#ffb23f';
}

const LEGEND = [
  { label: '0', c: fill(0) },
  { label: '1–3', c: fill(1) },
  { label: '4–7', c: fill(5) },
  { label: '8–11', c: fill(9) },
  { label: '12+', c: fill(12) },
];

function Body({ shapes, sets, selected, onSelect, label }: { shapes: Shape[]; sets: Map<string, number>; selected: string | null; onSelect: (k: string) => void; label: string }) {
  return (
    <figure className="flex flex-1 flex-col items-center">
      <svg viewBox="0 0 120 240" className="h-64 w-auto" role="img" aria-label={`Mapa muscular, vista ${label}`}>
        <circle cx="60" cy="18" r="11" fill="#1b1b22" />
        <rect x="54" y="28" width="12" height="9" rx="3" fill="#1b1b22" />
        {shapes.map((s, i) => {
          const v = sets.get(s.k) ?? 0;
          const common = {
            fill: fill(v),
            stroke: selected === s.k ? '#f4f4f6' : '#08080b',
            strokeWidth: selected === s.k ? 1.6 : 1.2,
            onClick: () => onSelect(s.k),
            style: { cursor: 'pointer' },
            initial: { opacity: 0, scale: 0.9 },
            animate: { opacity: 1, scale: 1 },
            transition: { delay: i * 0.015, duration: 0.35 },
          };
          if (s.e) return <motion.ellipse key={i} cx={s.e[0]} cy={s.e[1]} rx={s.e[2]} ry={s.e[3]} {...common} style={{ ...common.style, transformOrigin: `${s.e[0]}px ${s.e[1]}px` }} />;
          if (s.r) return <motion.rect key={i} x={s.r[0]} y={s.r[1]} width={s.r[2]} height={s.r[3]} rx={5} {...common} />;
          return <motion.path key={i} d={s.d} {...common} />;
        })}
      </svg>
      <figcaption className="text-xs uppercase tracking-wider text-muted">{label}</figcaption>
    </figure>
  );
}

export function MuscleMap({ sets, names }: { sets: Map<string, number>; names: Map<string, string> }) {
  const [selected, setSelected] = useState<string | null>(null);
  const v = selected ? (sets.get(selected) ?? 0) : null;
  return (
    <div>
      <div className="flex gap-2">
        <Body shapes={FRONT} sets={sets} selected={selected} onSelect={setSelected} label="Frente" />
        <Body shapes={BACK} sets={sets} selected={selected} onSelect={setSelected} label="Espalda" />
      </div>
      <p className="mt-2 min-h-5 text-center text-sm">
        {selected ? (
          <>
            <b>{names.get(selected) ?? selected}</b>: {Math.round((v ?? 0) * 10) / 10} series efectivas
          </>
        ) : (
          <span className="text-muted">Toca un músculo para ver sus series.</span>
        )}
      </p>
      <div className="mt-2 flex items-center justify-center gap-3 text-[11px] text-muted">
        {LEGEND.map((l) => (
          <span key={l.label} className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: l.c }} />
            {l.label}
          </span>
        ))}
      </div>
    </div>
  );
}
