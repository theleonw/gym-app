import { motion } from 'motion/react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useWorkout } from '@/features/workout/store';
import { cn, Icon, type IconName } from '@/shared/ui';
import { SyncBanner } from './SyncIndicator';

const TABS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/', label: 'Hoy', icon: 'home', end: true },
  { to: '/routines', label: 'Rutinas', icon: 'list' },
  { to: '/workout', label: 'Entrenar', icon: 'play' },
  { to: '/progress', label: 'Progreso', icon: 'chart' },
  { to: '/settings', label: 'Más', icon: 'menu' },
];

const HIDE_NAV = [/^\/workout$/, /^\/onboarding/, /^\/workout\/summary/];

export function AppLayout() {
  const { pathname } = useLocation();
  const active = useWorkout((s) => s.workout !== null);
  const hideNav = HIDE_NAV.some((r) => r.test(pathname));
  return (
    <div className="min-h-dvh bg-bg text-text">
      <SyncBanner />
      <motion.main key={pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}>
        <Outlet />
      </motion.main>
      {!hideNav && (
        <nav className="safe-bottom glass fixed inset-x-0 bottom-0 z-30 border-t border-white/5">
          <ul className="mx-auto flex max-w-xl px-1">
            {TABS.map((t) => (
              <li key={t.to} className="flex-1">
                <NavLink to={t.to} end={t.end ?? false} className="pressable relative flex h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold">
                  {({ isActive }) => (
                    <>
                      {isActive && t.to !== '/workout' && (
                        <motion.span layoutId="nav-pill" className="absolute inset-x-2 inset-y-1.5 rounded-2xl bg-accent/12" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />
                      )}
                      {t.to === '/workout' ? (
                        <span
                          className={cn(
                            'relative -mt-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-ember text-black shadow-[0_8px_22px_-6px_rgb(255_106_43/0.7)]',
                            active && 'animate-glow',
                          )}
                        >
                          <Icon name={active ? 'timer' : t.icon} size={24} />
                        </span>
                      ) : (
                        <Icon name={t.icon} size={23} className={cn('relative transition-colors', isActive ? 'text-accent' : 'text-muted')} />
                      )}
                      <span className={cn('relative transition-colors', isActive ? 'text-text' : 'text-muted')}>{t.to === '/workout' && active ? 'En curso' : t.label}</span>
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
