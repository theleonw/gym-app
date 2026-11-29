import { animate, motion, useInView, useMotionValue, useTransform, type HTMLMotionProps } from 'motion/react';
import { useEffect, useRef, type ReactNode } from 'react';

export const spring = { type: 'spring', stiffness: 380, damping: 32 } as const;
export const easeOut = [0.16, 1, 0.3, 1] as const;

/** Aparición suave hacia arriba. */
export function FadeIn({ children, delay = 0, y = 14, className, ...rest }: { children: ReactNode; delay?: number; y?: number; className?: string } & Omit<HTMLMotionProps<'div'>, 'children'>) {
  return (
    <motion.div initial={{ opacity: 0, y }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: easeOut, delay }} className={className} {...rest}>
      {children}
    </motion.div>
  );
}

/** Contenedor que escalona la entrada de sus <StaggerItem>. */
export function Stagger({ children, className, gap = 0.05 }: { children: ReactNode; className?: string; gap?: number }) {
  return (
    <motion.div className={className} initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: gap, delayChildren: 0.04 } } }}>
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      variants={{ hidden: { opacity: 0, y: 16, scale: 0.98 }, show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.42, ease: easeOut } } }}
    >
      {children}
    </motion.div>
  );
}

/** Número que cuenta hasta su valor cuando entra en pantalla. */
export function CountUp({ value, decimals = 0, format }: { value: number; decimals?: number; format?: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => (format ? format(v) : v.toFixed(decimals)));
  useEffect(() => {
    if (!inView) return undefined;
    const c = animate(mv, value, { duration: 0.9, ease: easeOut });
    return () => c.stop();
  }, [inView, value, mv]);
  return <motion.span ref={ref}>{text}</motion.span>;
}

/** Anillo de progreso animado. */
export function Ring({ value, max, size = 64, stroke = 7, children, color = 'url(#ring-ember)' }: { value: number; max: number; size?: number; stroke?: number; children?: ReactNode; color?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id="ring-ember" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffb23f" />
            <stop offset="1" stopColor="#ff3d2e" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.12} strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={pct >= 1 ? '#3ddc84' : color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - pct) }}
          transition={{ duration: 1, ease: easeOut }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

/** Ráfaga de partículas (récords personales, metas cumplidas). */
export function Burst({ fire }: { fire: number }) {
  if (!fire) return null;
  const colors = ['#ffb23f', '#ff6a2b', '#ff3d2e', '#3ddc84', '#f4f4f6'];
  return (
    <div key={fire} className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center overflow-hidden">
      {Array.from({ length: 28 }, (_, i) => {
        const angle = (i / 28) * Math.PI * 2;
        const dist = 120 + (i % 5) * 28;
        return (
          <motion.span
            key={i}
            className="absolute h-2.5 w-2.5 rounded-sm"
            style={{ background: colors[i % colors.length] }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1, rotate: 0 }}
            animate={{ x: Math.cos(angle) * dist, y: Math.sin(angle) * dist + 60, opacity: 0, scale: 0.4, rotate: 360 }}
            transition={{ duration: 1.1, ease: easeOut }}
          />
        );
      })}
    </div>
  );
}
