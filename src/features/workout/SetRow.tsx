import { useEffect, useState } from 'react';
import type { LastPerformanceRow, WorkoutSet } from '@/data/types';
import { SET_TYPE_LABELS } from '@/shared/lib/labels';
import { cn, Icon } from '@/shared/ui';

function NumInput({ value, onCommit, decimals, disabled, label }: { value: number | null; onCommit: (n: number | null) => void; decimals: number; disabled?: boolean; label: string }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  useEffect(() => setText(value === null ? '' : String(value)), [value]);
  return (
    <input
      aria-label={label}
      inputMode={decimals > 0 ? 'decimal' : 'numeric'}
      value={text}
      disabled={disabled}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const raw = text.replace(',', '.').trim();
        if (raw === '') return onCommit(null);
        const n = Number(raw);
        if (Number.isNaN(n) || n < 0) return setText(value === null ? '' : String(value));
        onCommit(Number(n.toFixed(decimals)));
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className="tabular h-12 w-full min-w-0 rounded-xl border border-border bg-surface-2 text-center text-lg font-bold focus:border-accent focus:outline-none disabled:border-transparent disabled:bg-transparent"
    />
  );
}

export function SetRow({ set, number, last, onChange, onToggle, onMenu }: {
  set: WorkoutSet;
  number: number | null;
  last: LastPerformanceRow | undefined;
  onChange: (p: Partial<Pick<WorkoutSet, 'weight_kg' | 'reps' | 'rir'>>) => void;
  onToggle: () => void;
  onMenu: () => void;
}) {
  const done = set.is_completed;
  const type = SET_TYPE_LABELS[set.set_type];
  return (
    <div className={cn('grid grid-cols-[2.25rem_3.75rem_1fr_1fr_3rem_3.25rem] items-center gap-1.5 rounded-2xl px-1 py-1', done && 'bg-success/10')}>
      <button type="button" onClick={onMenu} aria-label={`Serie ${number ?? type.long}: opciones`} className={cn('h-10 rounded-xl text-sm font-black', set.set_type === 'working' ? 'bg-surface-2' : 'bg-warning/15 text-warning')}>
        {set.set_type === 'working' ? number : type.short}
      </button>
      <span className="tabular truncate text-center text-xs text-muted">{last ? `${last.weight_kg}×${last.reps}` : '—'}</span>
      <NumInput label="Peso en kg" value={set.weight_kg} decimals={2} onCommit={(n) => onChange({ weight_kg: n ?? 0 })} />
      <NumInput label="Repeticiones" value={set.reps || null} decimals={0} onCommit={(n) => onChange({ reps: Math.min(200, n ?? 0) })} />
      <NumInput label="RIR" value={set.rir} decimals={1} onCommit={(n) => onChange({ rir: n === null ? null : Math.min(10, n) })} />
      <button
        type="button"
        aria-label={done ? 'Marcar como pendiente' : 'Completar serie'}
        onClick={onToggle}
        className={cn('flex h-12 items-center justify-center rounded-xl', done ? 'bg-success text-black' : 'bg-surface-2 text-muted active:bg-border')}
      >
        <Icon name="check" size={26} strokeWidth={3} />
      </button>
    </div>
  );
}
