import { useEffect, useState } from 'react';
import { cn } from './cn';
import { Icon } from './Icon';

/**
 * Campo numérico con botones grandes −/+ para usar con una mano y dedos sudados.
 * El teclado numérico sigue disponible tocando el valor.
 */
export function NumberStepper({
  value,
  onChange,
  step = 1,
  min = 0,
  max = 9999,
  decimals = 0,
  label,
  suffix,
  size = 'lg',
  placeholder,
}: {
  value: number | null;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  decimals?: number;
  label?: string;
  suffix?: string;
  size?: 'md' | 'lg';
  placeholder?: string;
}) {
  const [text, setText] = useState(value === null ? '' : String(value));
  useEffect(() => {
    setText(value === null ? '' : String(value));
  }, [value]);

  const clamp = (n: number) => Math.min(max, Math.max(min, Number(n.toFixed(decimals))));
  const commit = (raw: string) => {
    const n = Number(raw.replace(',', '.'));
    if (raw.trim() === '' || Number.isNaN(n)) {
      setText(value === null ? '' : String(value));
      return;
    }
    onChange(clamp(n));
  };
  const h = size === 'lg' ? 'h-14' : 'h-12';

  return (
    <div className="flex flex-col">
      {label && <span className="mb-1 text-center text-xs uppercase tracking-wide text-muted">{label}</span>}
      <div className={cn('flex items-stretch overflow-hidden rounded-2xl bg-surface-2', h)}>
        <button type="button" aria-label={`Restar ${step}`} className="w-12 shrink-0 text-muted active:bg-border" onClick={() => onChange(clamp((value ?? 0) - step))}>
          <Icon name="minus" className="mx-auto" />
        </button>
        <input
          inputMode={decimals > 0 ? 'decimal' : 'numeric'}
          className="tabular min-w-0 flex-1 bg-transparent text-center text-2xl font-bold focus:outline-none"
          value={text}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        {suffix && <span className="flex items-center pr-1 text-sm text-muted">{suffix}</span>}
        <button type="button" aria-label={`Sumar ${step}`} className="w-12 shrink-0 text-muted active:bg-border" onClick={() => onChange(clamp((value ?? 0) + step))}>
          <Icon name="plus" className="mx-auto" />
        </button>
      </div>
    </div>
  );
}
