import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { qk, useCatalog, useFeature, useRoutines } from '@/data/queries';
import { Stagger, StaggerItem } from '@/shared/motion';
import { ROUTINE_TEMPLATES, templatePayload, type RoutineTemplate } from './templates';
import { routinesRepo } from '@/data/repositories/routines.repo';
import type { Routine } from '@/data/types';
import { formatDay } from '@/shared/lib/dates';
import { Badge, Button, Card, EmptyState, ErrorState, Icon, IconButton, Input, NumberStepper, Page, SectionTitle, Sheet, Skeleton, useConfirm, useToast } from '@/shared/ui';

const SOURCE_LABEL: Record<Routine['source'], string> = { ai: 'IA', manual: 'Manual', template: 'Plantilla', imported: 'Importada' };

export function RoutinesPage() {
  const routines = useRoutines();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const saved = useFeature('saved_routines');
  const [menu, setMenu] = useState<Routine | null>(null);
  const [creating, setCreating] = useState(false);
  const [browsing, setBrowsing] = useState(false);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: qk.routines });
    void qc.invalidateQueries({ queryKey: ['routine'] });
    void qc.invalidateQueries({ queryKey: qk.entitlements });
  };
  const act = useMutation({
    mutationFn: async ({ kind, r }: { kind: 'activate' | 'duplicate' | 'template' | 'archive'; r: Routine }) => {
      if (kind === 'activate') return routinesRepo.activate(r.id);
      if (kind === 'duplicate') return void (await routinesRepo.duplicate(r.id, `${r.name} (copia)`));
      if (kind === 'template') return void (await routinesRepo.duplicate(r.id, `${r.name} · plantilla`, true));
      return routinesRepo.archive(r.id);
    },
    onSuccess: (_, v) => {
      refresh();
      setMenu(null);
      toast.success({ activate: 'Rutina activada', duplicate: 'Rutina duplicada', template: 'Guardada como plantilla', archive: 'Rutina archivada' }[v.kind]);
    },
    onError: (e) => toast.error(e),
  });

  const list = routines.data ?? [];
  const mine = list.filter((r) => !r.is_template);
  const templates = list.filter((r) => r.is_template);

  return (
    <Page
      title="Rutinas"
      actions={
        <Link to="/exercises">
          <IconButton label="Biblioteca de ejercicios">
            <Icon name="book" />
          </IconButton>
        </Link>
      }
    >
      <Link to="/routines/generate">
        <Button block size="lg" icon={<Icon name="sparkles" />}>
          Generar con IA
        </Button>
      </Link>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button variant="secondary" size="lg" icon={<Icon name="plus" />} onClick={() => setCreating(true)}>
          Crear manual
        </Button>
        <Button variant="secondary" size="lg" icon={<Icon name="star" />} onClick={() => setBrowsing(true)}>
          Plantillas
        </Button>
      </div>
      {saved.entitlement?.quota_limit != null && (
        <p className="mt-2 px-1 text-xs text-muted">
          Rutinas guardadas: {saved.entitlement.used}/{saved.entitlement.quota_limit}
        </p>
      )}

      {routines.isPending ? (
        <div className="mt-4 space-y-2">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : routines.isError ? (
        <div className="mt-4">
          <ErrorState error={routines.error} onRetry={() => void routines.refetch()} />
        </div>
      ) : list.length === 0 ? (
        <div className="mt-6">
          <EmptyState icon="list" title="Sin rutinas todavía" message="La IA arma una rutina según tu perfil, días y equipo en segundos." />
        </div>
      ) : (
        <>
          <SectionTitle>Mis rutinas</SectionTitle>
          <div className="space-y-2">
            {mine.map((r) => (
              <RoutineCard key={r.id} r={r} onOpen={() => navigate(`/routines/${r.id}`)} onMenu={() => setMenu(r)} />
            ))}
          </div>
          {templates.length > 0 && (
            <>
              <SectionTitle>Plantillas</SectionTitle>
              <div className="space-y-2">
                {templates.map((r) => (
                  <RoutineCard key={r.id} r={r} onOpen={() => navigate(`/routines/${r.id}`)} onMenu={() => setMenu(r)} />
                ))}
              </div>
            </>
          )}
        </>
      )}

      <Sheet open={menu !== null} onClose={() => setMenu(null)} title={menu?.name}>
        {menu && (
          <div className="space-y-2">
            {!menu.is_active && !menu.is_template && (
              <Button block size="lg" loading={act.isPending} onClick={() => act.mutate({ kind: 'activate', r: menu })} icon={<Icon name="check" />}>
                Activar
              </Button>
            )}
            <Link to={`/routines/generate?adapt=${menu.id}`} onClick={() => setMenu(null)}>
              <Button block size="lg" variant="secondary" icon={<Icon name="sparkles" />}>
                Adaptar con IA
              </Button>
            </Link>
            <Button block size="lg" variant="secondary" icon={<Icon name="copy" />} onClick={() => act.mutate({ kind: 'duplicate', r: menu })}>
              Duplicar
            </Button>
            {!menu.is_template && (
              <Button block size="lg" variant="secondary" icon={<Icon name="star" />} onClick={() => act.mutate({ kind: 'template', r: menu })}>
                Guardar como plantilla
              </Button>
            )}
            <Button
              block
              size="lg"
              variant="danger"
              icon={<Icon name="trash" />}
              onClick={async () => {
                if (await confirm({ title: '¿Archivar rutina?', message: 'Tu historial de entrenos se conserva.', confirmLabel: 'Archivar', danger: true })) act.mutate({ kind: 'archive', r: menu });
              }}
            >
              Archivar
            </Button>
          </div>
        )}
      </Sheet>
      <TemplatesSheet open={browsing} onClose={() => setBrowsing(false)} onCreated={(id) => { refresh(); void qc.invalidateQueries({ queryKey: qk.activeRoutine }); navigate(`/routines/${id}`); }} />
      <NewRoutineSheet open={creating} onClose={() => setCreating(false)} onCreated={(id) => { refresh(); navigate(`/routines/${id}`); }} />
    </Page>
  );
}

function RoutineCard({ r, onOpen, onMenu }: { r: Routine; onOpen: () => void; onMenu: () => void }) {
  return (
    <Card className={`flex items-center gap-2 ${r.is_active ? 'border border-accent/40' : ''}`}>
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
        <div className="flex items-center gap-2">
          <p className="truncate text-lg font-bold">{r.name}</p>
          {r.is_active && <Badge tone="accent">Activa</Badge>}
        </div>
        <p className="text-xs text-muted">
          {SOURCE_LABEL[r.source]} · v{r.version} · {formatDay(r.updated_at.slice(0, 10))}
        </p>
      </button>
      <IconButton label="Opciones" onClick={onMenu}>
        <Icon name="menu" />
      </IconButton>
    </Card>
  );
}

function NewRoutineSheet({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('Mi rutina');
  const [days, setDays] = useState<number | null>(4);
  const toast = useToast();
  const m = useMutation({
    mutationFn: () => routinesRepo.createEmpty(name.trim(), Array.from({ length: days ?? 1 }, (_, i) => `Día ${i + 1}`)),
    onSuccess: (id) => {
      onClose();
      onCreated(id);
    },
    onError: (e) => toast.error(e),
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Nueva rutina"
      footer={
        <Button size="lg" block loading={m.isPending} disabled={!name.trim()} onClick={() => m.mutate()}>
          Crear y agregar ejercicios
        </Button>
      }
    >
      <div className="space-y-4">
        <Input label="Nombre" value={name} onChange={(e) => setName(e.target.value)} />
        <NumberStepper label="Días" value={days} onChange={setDays} min={1} max={7} />
      </div>
    </Sheet>
  );
}

function TemplatesSheet({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const catalog = useCatalog();
  const toast = useToast();
  const m = useMutation({
    mutationFn: (t: RoutineTemplate) => {
      const bySlug = new Map((catalog.data?.exercises ?? []).filter((e) => e.owner_id === null).map((e) => [e.slug, e]));
      return routinesRepo.save(templatePayload(t, bySlug));
    },
    onSuccess: (id) => {
      toast.success('Rutina creada y activada');
      onClose();
      onCreated(id);
    },
    onError: (e) => toast.error(e),
  });
  return (
    <Sheet open={open} onClose={onClose} title="Plantillas IronPath">
      <p className="mb-3 text-sm text-muted">Programas probados. Se crea una copia tuya que puedes editar: cambia ejercicios, series o días cuando quieras.</p>
      <Stagger className="space-y-2">
        {ROUTINE_TEMPLATES.map((t) => (
          <StaggerItem key={t.key}>
            <Card className="relative overflow-hidden">
              <div aria-hidden className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-accent/15 blur-2xl" />
              <div className="relative flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-lg font-extrabold">{t.name}</p>
                  <p className="text-xs text-muted">
                    {t.daysPerWeek} días · {t.level}
                  </p>
                </div>
                <Badge tone="accent">{t.days.length} sesiones</Badge>
              </div>
              <p className="relative mt-2 text-sm text-muted">{t.tagline}</p>
              <p className="relative mt-2 text-xs text-muted">{t.days.map((d) => d.name).join(' · ')}</p>
              <Button
                block
                className="relative mt-3"
                loading={m.isPending && m.variables?.key === t.key}
                disabled={!catalog.data || m.isPending}
                onClick={() => m.mutate(t)}
              >
                Usar esta plantilla
              </Button>
            </Card>
          </StaggerItem>
        ))}
      </Stagger>
    </Sheet>
  );
}
