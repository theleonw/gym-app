import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { qk, useCatalog, useFavorites } from '@/data/queries';
import { catalogRepo } from '@/data/repositories/catalog.repo';
import { ErrorState, Icon, IconButton, Page, Skeleton, useToast } from '@/shared/ui';
import { CustomExerciseSheet } from './CustomExerciseSheet';
import { emptyFilter, ExerciseFilters, useFilteredExercises } from './ExerciseFilters';
import { ExerciseRow } from './ExerciseRow';

export function ExerciseLibraryPage() {
  const navigate = useNavigate();
  const catalog = useCatalog();
  const favs = useFavorites();
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState(emptyFilter);
  const [custom, setCustom] = useState(false);
  const list = useFilteredExercises(f);
  const favSet = new Set(favs.data ?? []);

  async function toggleFav(id: string) {
    const on = !favSet.has(id);
    qc.setQueryData<string[]>(qk.favorites, (prev = []) => (on ? [...prev, id] : prev.filter((x) => x !== id)));
    try {
      await catalogRepo.setFavorite(id, on);
    } catch (e) {
      toast.error(e);
      void qc.invalidateQueries({ queryKey: qk.favorites });
    }
  }

  return (
    <Page
      title="Ejercicios"
      back
      subtitle={catalog.data ? `${list.length} de ${catalog.data.exercises.length}` : undefined}
      actions={
        <IconButton label="Crear ejercicio" onClick={() => setCustom(true)}>
          <Icon name="plus" />
        </IconButton>
      }
    >
      <ExerciseFilters value={f} onChange={setF} />
      {catalog.isPending ? (
        <div className="mt-4 space-y-2">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : catalog.isError ? (
        <ErrorState error={catalog.error} onRetry={() => void catalog.refetch()} />
      ) : (
        <div className="mt-2 divide-y divide-border/50">
          {list.map((e) => (
            <ExerciseRow
              key={e.id}
              e={e}
              onClick={() => navigate(`/exercises/${e.id}`)}
              right={
                <IconButton label={favSet.has(e.id) ? 'Quitar de favoritos' : 'Agregar a favoritos'} onClick={() => void toggleFav(e.id)}>
                  <Icon name="star" className={favSet.has(e.id) ? 'fill-warning text-warning' : 'text-muted'} size={22} />
                </IconButton>
              }
            />
          ))}
          {list.length === 0 && <p className="py-10 text-center text-muted">Sin resultados.</p>}
        </div>
      )}
      <CustomExerciseSheet open={custom} onClose={() => setCustom(false)} onCreated={(e) => navigate(`/exercises/${e.id}`)} />
    </Page>
  );
}
