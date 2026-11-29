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
      <main>
        <Outlet />
      </main>
      {!hideNav && (
        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-border bg-bg/95 backdrop-blur">
          <ul className="mx-auto flex max-w-xl">
            {TABS.map((t) => (
              <li key={t.to} className="flex-1">
                <NavLink
                  to={t.to}
                  end={t.end ?? false}
                  className={({ isActive }) =>
                    cn('relative flex h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold', isActive ? 'text-accent' : 'text-muted')
                  }
                >
                  {t.to === '/workout' ? (
                    <span className={cn('flex h-10 w-10 items-center justify-center rounded-full', active ? 'animate-pulse bg-accent text-black' : 'bg-surface-2')}>
                      <Icon name={active ? 'timer' : t.icon} size={22} />
                    </span>
                  ) : (
                    <Icon name={t.icon} size={24} />
                  )}
                  {t.to === '/workout' && active ? 'En curso' : t.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
