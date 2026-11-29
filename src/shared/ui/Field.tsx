import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from './cn';

export function Label({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <span className="mb-1.5 flex items-baseline justify-between text-sm font-medium text-muted">
      <span>{children}</span>
      {hint && <span className="text-xs">{hint}</span>}
    </span>
  );
}

const base = 'w-full rounded-2xl border border-border bg-surface-2 px-4 text-base text-text placeholder:text-muted/60 focus:border-accent focus:outline-none';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label?: string; hint?: ReactNode; error?: string | null | undefined }>(
  function Input({ label, hint, error, className, ...rest }, ref) {
    return (
      <label className="block">
        {label && <Label hint={hint}>{label}</Label>}
        <input ref={ref} className={cn(base, 'h-12', error && 'border-danger', className)} {...rest} />
        {error && <span className="mt-1 block text-sm text-danger">{error}</span>}
      </label>
    );
  },
);

export function TextArea({ label, className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }) {
  return (
    <label className="block">
      {label && <Label>{label}</Label>}
      <textarea className={cn(base, 'min-h-24 py-3', className)} {...rest} />
    </label>
  );
}

export function Select({ label, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  return (
    <label className="block">
      {label && <Label>{label}</Label>}
      <select className={cn(base, 'h-12 appearance-none', className)} {...rest}>
        {children}
      </select>
    </label>
  );
}

/** Selector de chips (una o varias opciones). */
export function ChipGroup<T extends string | number>({
  options,
  value,
  onChange,
  multiple,
  className,
}: {
  options: readonly { value: T; label: ReactNode }[];
  value: T | T[] | null;
  onChange: (v: T[] | T) => void;
  multiple?: boolean;
  className?: string;
}) {
  const selected = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => {
            if (multiple) {
              const arr = Array.isArray(value) ? value : [];
              onChange(arr.includes(o.value) ? arr.filter((x) => x !== o.value) : [...arr, o.value]);
            } else onChange(o.value);
          }}
          className={cn(
            'min-h-11 rounded-full border px-4 text-sm font-medium transition-colors',
            selected(o.value) ? 'border-accent bg-accent/15 text-accent' : 'border-border bg-surface-2 text-text',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-4 py-3 text-left" role="switch" aria-checked={checked}>
      <span>
        <span className="block font-medium">{label}</span>
        {description && <span className="block text-sm text-muted">{description}</span>}
      </span>
      <span className={cn('relative h-8 w-14 shrink-0 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-border')}>
        <span className={cn('absolute top-1 h-6 w-6 rounded-full bg-white transition-all', checked ? 'left-7' : 'left-1')} />
      </span>
    </button>
  );
}
