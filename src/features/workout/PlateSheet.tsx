import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { platesFor } from '@/domain/plates/plates';
import { fmtKg } from '@/shared/lib/format';
import { ChipGroup, NumberStepper, Sheet } from '@/shared/ui';

const PLATE_STYLE: Record<string, { h: number; c: string }> = {
  '25': { h: 120, c: '#ff3d2e' },
  '20': { h: 120, c: '#338ced' },
  '15': { h: 104, c: '#ffc145' },
  '10': { h: 92, c: '#3ddc84' },
  '5': { h: 74, c: '#f4f4f6' },
  '2.5': { h: 60, c: '#9a9aa6' },
  '1.25': { h: 50, c: '#5a5a66' },
};

/** Calculadora de discos con dibujo de la barra (un lado). */
export function PlateSheet({ open, onClose, initialKg }: { open: boolean; onClose: () => void; initialKg: number }) {
  const [kg, setKg] = useState<number | null>(initialKg || 60);
  const [bar, setBar] = useState(20);
  useEffect(() => {
    if (open) setKg(initialKg || 60);
  }, [open, initialKg]);
  const r = platesFor(kg ?? 0, bar);
  return (
    <Sheet open={open} onClose={onClose} title="Calculadora de discos">
      <NumberStepper value={kg} onChange={setKg} step={2.5} decimals={2} min={0} max={500} suffix="kg" label="Peso total" />
      <p className="mb-2 mt-4 text-sm font-medium text-muted">Barra</p>
      <ChipGroup options={[{ value: 20, label: '20 kg' }, { value: 15, label: '15 kg' }, { value: 10, label: '10 kg (EZ)' }, { value: 0, label: 'Sin barra' }]} value={bar} onChange={(v) => setBar(v as number)} />

      <div className="mt-5 flex h-36 items-center overflow-x-auto rounded-2xl bg-surface-2 px-3">
        <div className="h-3 w-16 shrink-0 rounded-l bg-[#6b6b78]" />
        <div className="h-7 w-2 shrink-0 bg-[#8a8a96]" />
        {r.perSide.map((p, i) => {
          const st = PLATE_STYLE[String(p)] ?? { h: 60, c: '#9a9aa6' };
          return (
            <motion.div
              key={`${i}-${p}-${kg}`}
              initial={{ x: 40, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: i * 0.05, type: 'spring', stiffness: 420, damping: 26 }}
              className="mx-[1px] flex w-5 shrink-0 items-center justify-center rounded-[4px] text-[9px] font-black text-black [writing-mode:vertical-rl]"
              style={{ height: st.h, background: st.c }}
            >
              {p}
            </motion.div>
          );
        })}
        <div className="h-3 w-10 shrink-0 rounded-r bg-[#6b6b78]" />
      </div>

      <p className="mt-3 text-center text-lg">
        {r.perSide.length ? (
          <>
            Por lado: <b>{r.perSide.join(' + ')}</b>
          </>
        ) : (
          'Solo la barra'
        )}
      </p>
      {r.remainder !== 0 && <p className="text-center text-sm text-warning">Con discos estándar llegas a {fmtKg(r.achieved)} (faltan {fmtKg(Math.abs(r.remainder))}).</p>}
    </Sheet>
  );
}
