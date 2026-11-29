import { Link } from 'react-router';
import { getEnv } from '@/core/config/env';
import { useAuth } from '@/app/providers/AuthProvider';
import { useOutbox } from '@/app/layout/SyncIndicator';
import { useEntitlements, useProfile } from '@/data/queries';
import { authRepo } from '@/data/repositories/auth.repo';
import { useWorkout } from '@/features/workout/store';
import { Badge, Button, Card, Icon, Page, SectionTitle, useConfirm, type IconName } from '@/shared/ui';

function Row({ to, icon, label, right }: { to: string; icon: IconName; label: string; right?: React.ReactNode }) {
  return (
    <Link to={to} className="flex h-14 items-center gap-3 px-4 active:bg-surface-2">
      <Icon name={icon} size={22} className="text-muted" />
      <span className="flex-1 font-medium">{label}</span>
      {right}
      <Icon name="chevronRight" size={18} className="text-muted" />
    </Link>
  );
}

const PLAN_NAMES: Record<string, string> = { free: 'Gratis', premium: 'Premium', founder: 'Fundador' };

export function SettingsPage() {
  const { session } = useAuth();
  const profile = useProfile();
  const ent = useEntitlements();
  const outbox = useOutbox();
  const confirm = useConfirm();
  const active = useWorkout((s) => s.workout);
  const plan = ent.data?.[0]?.plan_id;
  const env = getEnv();

  async function signOut() {
    const ok = await confirm({
      title: '¿Cerrar sesión?',
      message: active || outbox.pending ? 'Tienes datos sin sincronizar o un entreno en curso. Si cierras sesión ahora podrías perderlos.' : undefined,
      confirmLabel: 'Cerrar sesión',
      danger: true,
    });
    if (ok) await authRepo.signOut();
  }

  return (
    <Page title="Más">
      <Card className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent text-xl font-black text-black">
          {(profile.data?.profile.display_name ?? session?.user.email ?? '?').slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{profile.data?.profile.display_name ?? 'Sin nombre'}</p>
          <p className="truncate text-sm text-muted">{session?.user.email}</p>
        </div>
        {plan && <Badge tone={plan === 'free' ? 'default' : 'accent'}>{PLAN_NAMES[plan] ?? plan}</Badge>}
      </Card>

      <SectionTitle>Registro</SectionTitle>
      <Card className="divide-y divide-border/50 p-0">
        <Row to="/track?tab=steps" icon="footprints" label="Pasos" />
        <Row to="/track?tab=cardio" icon="heart" label="Cardio" />
        <Row to="/track?tab=weight" icon="scale" label="Peso corporal" />
        <Row to="/track?tab=measures" icon="ruler" label="Medidas" />
        <Row to="/history" icon="calendar" label="Historial de entrenos" />
        <Row to="/exercises" icon="book" label="Biblioteca de ejercicios" />
      </Card>

      <SectionTitle>Ajustes</SectionTitle>
      <Card className="divide-y divide-border/50 p-0">
        <Row to="/settings/profile" icon="settings" label="Perfil y objetivo" />
        <Row to="/settings/training" icon="dumbbell" label="Entreno, equipo y lesiones" />
        <Row to="/settings/plan" icon="star" label="Plan y límites" />
        <Row
          to="/settings/sync"
          icon="refresh"
          label="Sincronización"
          right={outbox.failed > 0 ? <Badge tone="danger">{outbox.failed} errores</Badge> : outbox.pending > 0 ? <Badge tone="warning">{outbox.pending}</Badge> : undefined}
        />
        <Row to="/settings/diagnostics" icon="info" label="Diagnóstico" />
      </Card>

      <Button variant="danger" block className="mt-6" icon={<Icon name="logout" size={20} />} onClick={() => void signOut()}>
        Cerrar sesión
      </Button>
      <p className="mt-4 text-center text-xs text-muted">
        Gym Recomp v{env.VITE_APP_VERSION} · {env.VITE_BUILD_SHA.slice(0, 7)}
      </p>
    </Page>
  );
}
