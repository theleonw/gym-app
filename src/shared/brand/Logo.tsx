import { motion } from 'motion/react';
import { useId } from 'react';
import { cn } from '@/shared/ui/cn';

export const APP_NAME = 'IronPath';

/** Monograma: un camino ascendente (la progresión) dentro de un bloque de hierro al rojo. */
export function LogoMark({ size = 56, animate = false, className }: { size?: number; animate?: boolean; className?: string }) {
  const id = useId();
  const draw = animate
    ? { initial: { pathLength: 0, opacity: 0 }, animate: { pathLength: 1, opacity: 1 }, transition: { duration: 0.9, ease: [0.65, 0, 0.35, 1] as const, delay: 0.25 } }
    : {};
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffb23f" />
          <stop offset="0.45" stopColor="#ff6a2b" />
          <stop offset="1" stopColor="#ff3d2e" />
        </linearGradient>
      </defs>
      <motion.rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="18"
        fill={`url(#${id}-g)`}
        {...(animate ? { initial: { scale: 0.6, opacity: 0, rotate: -12 }, animate: { scale: 1, opacity: 1, rotate: 0 }, transition: { type: 'spring', stiffness: 220, damping: 16 } } : {})}
        style={{ transformOrigin: '32px 32px' }}
      />
      <motion.path d="M14 45 L26 32 L34 39 L49 22" fill="none" stroke="#0b0b0d" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" {...draw} />
      <motion.circle
        cx="49"
        cy="22"
        r="4.5"
        fill="#0b0b0d"
        {...(animate ? { initial: { scale: 0 }, animate: { scale: 1 }, transition: { delay: 1.05, type: 'spring', stiffness: 400, damping: 12 } } : {})}
        style={{ transformOrigin: '49px 22px' }}
      />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('font-extrabold tracking-tight', className)}>
      Iron<span className="text-ember">Path</span>
    </span>
  );
}
