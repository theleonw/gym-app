import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { qk } from '@/data/queries';
import { statsRepo } from '@/data/repositories/stats.repo';
import { workoutsRepo } from '@/data/repositories/workouts.repo';
import type { CalendarDay } from '@/data/types';
import { formatDuration } from '@/domain/timer/rest-timer';
import { formatDay, formatMonth, formatTime, localDate, WEEKDAY_SHORT } from '@/shared/lib/dates';
import { fmtVolume } from '@/shared/lib/format';
import { Button, Card, cn, EmptyState, ErrorState, Icon, IconButton, Page, SectionTitle, Skeleton } from '@/shared/ui';

function monthRange(year: number, month: number) {
  const first = new Date(year, month, 1, 12);
  const last = new Date(year, month + 1, 0, 12);
  return { from: localDate(first), to: localDate(last), first, days: last.getDate() };
}

export function HistoryPage() {
  const navigate = useNavigate();
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const range = monthRange(ym.y, ym.m);
  const cal = useQuery({ queryKey: [...qk.stats, 'calendar', range.from], queryFn: () => statsRepo.calendar(range.from, range.to) });
  const list = useInfiniteQuery({
    queryKey: [...qk.history, 'list'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => workoutsRepo.history(20, pageParam),
    getNextPageParam: (last) => (last.length === 20 ? last[last.length - 1]!.started_at : undefined),
  });
  const byDate = new Map<string, CalendarDay>((cal.data ?? []).map((d) => [d.local_date, d]));
  const offset = (range.first.getDay() + 6) % 7;
  const today = localDate();
  const sessions = list.data?.pages.flat() ?? [];
  const monthWorkouts = (cal.data ?? []).reduce((a, d) => a + d.workouts, 0);

  const shift = (d: number) => setYm(({ y, m }) => (m + d < 0 ? { y: y - 1, m: 11 } : m + d > 11 ? { y: y + 1, m: 0 } : { y, m: m + d }));

  return (
    <Page title="Historial" back>
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <IconButton label="Mes anterior" onClick={() => shift(-1)}>
            <Icon name="chevronLeft" />
          </IconButton>
          <div className="text-center">
            <p className="font-bold capitalize">{formatMonth(range.first)}</p>
            <p className="text-xs text-muted">{monthWorkouts} entrenos</p>
          </div>
          <IconButton label="Mes siguiente" onClick={() => shift(1)}>
            <Icon name="chevronRight" />
          </IconButton>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted">
          {WEEKDAY_SHORT.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {Array.from({ length: offset }, (_, i) => (
            <span key={`e${i}`} />
          ))}
          {Array.from({ length: range.days }, (_, i) => {
            const iso = localDate(new Date(ym.y, ym.m, i + 1, 12));
            const d = byDate.get(iso);
            const trained = (d?.workouts ?? 0) > 0;
            return (
              <div
                key={iso}
                title={d ? `${d.workouts} entrenos · ${d.cardio_minutes} min cardio` : undefined}
                className={cn(
                  'relative flex aspect-square flex-col items-center justify-center rounded-xl text-sm',
                  trained ? 'bg-accent font-bold text-black' : d && d.cardio_minutes > 0 ? 'bg-surface-2' : '',
                  iso === today && !trained && 'ring-1 ring-accent',
                )}
              >
                {i + 1}
                <span className="absolute bottom-1 flex gap-0.5">
                  {(d?.prs ?? 0) > 0 && <span className={cn('h-1.5 w-1.5 rounded-full', trained ? 'bg-black' : 'bg-warning')} />}
                  {d?.steps_goal_met && <span className={cn('h-1.5 w-1.5 rounded-full', trained ? 'bg-black/60' : 'bg-success')} />}
                </span>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted">
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-accent" /> Entreno</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-surface-2" /> Solo cardio</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-warning" /> Récord</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-success" /> Meta de pasos</span>
        </div>
      </Card>

      <SectionTitle>Sesiones</SectionTitle>
      {list.isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : sessions.length === 0 ? (
        <EmptyState icon="calendar" title="Aún no hay entrenos" message="Cuando termines tu primer entreno aparecerá aquí." />
      ) : (
        <div className="space-y-2">
          {sessions.map((s) => (
            <button key={s.id} type="button" onClick={() => navigate(`/history/${s.id}`)} className="block w-full rounded-3xl bg-surface p-4 text-left active:bg-surface-2">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-bold">{s.name}</p>
                {(s.pr_count ?? 0) > 0 && <span className="shrink-0 text-sm text-warning">🏆 {s.pr_count}</span>}
              </div>
              <p className="text-xs capitalize text-muted">
                {formatDay(s.local_date)} · {formatTime(s.started_at)}
              </p>
              <p className="tabular mt-1 text-sm">
                {formatDuration(s.duration_seconds ?? 0)} · {s.working_sets ?? 0} series · {fmtVolume(s.total_volume_kg)}
              </p>
            </button>
          ))}
          {list.hasNextPage && (
            <Button variant="ghost" block loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
              Cargar más
            </Button>
          )}
        </div>
      )}
    </Page>
  );
}
