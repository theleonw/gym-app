import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '@/app/providers/AuthProvider';
import { useProfile } from '@/data/queries';
import { AuthPage } from '@/features/auth/AuthPage';
import { useWorkout } from '@/features/workout/store';
import { ErrorState, FullScreenLoader } from '@/shared/ui';

/** Sesión → perfil → onboarding. Todo lo demás vive dentro. */
export function RootGuard() {
  const { session, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!session) return <AuthPage />;
  return <ProfileGate key={session.user.id} />;
}

function ProfileGate() {
  const profile = useProfile();
  const { pathname } = useLocation();
  const hydrated = useWorkout((s) => s.hydrated);
  const hydrate = useWorkout((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  if (profile.isPending || !hydrated) return <FullScreenLoader />;
  if (profile.isError)
    return (
      <div className="safe-top mx-auto max-w-xl px-4 pt-16">
        <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
      </div>
    );
  const onboarded = profile.data.profile.onboarding_completed_at !== null;
  if (!onboarded && !pathname.startsWith('/onboarding')) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}
