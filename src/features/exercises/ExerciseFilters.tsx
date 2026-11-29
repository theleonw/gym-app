import { useMemo, useState } from 'react';
import { filterExercises, type ExerciseFilter } from '@/data/repositories/catalog.repo';
import { useCatalog, useFavorites, useProfile } from '@/data/queries';
import type { ExerciseFull } from '@/data/types';
import { cn, Icon } from '@/shared/ui';

export interface FilterState {
  query: string;
  muscle: string | null;
  equipment: string | null;
  favoritesOnly: boolean;
  mineOnly: boolean;
}

export const emptyFilter: FilterState = { query: '', muscle: null, equipment: null, favoritesOnly: false, mineOnly: false };

export function useFilteredExercises(f: FilterState): ExerciseFull[] {
  const catalog = useCatalog();
  const favs = useFavorites();
  const profile = useProfile();
  return useMemo(() => {
    const opts: ExerciseFilter = {
      query: f.query,
      muscle: f.muscle,
      equipment: f.equipment,
      favoritesOnly: f.favoritesOnly,
      favorites: new Set(favs.data ?? []),
      availableEquipment: f.mineOnly ? (profile.data?.equipment ?? null) : null,
    };
    return filterExercises(catalog.data?.exercises ?? [], opts);
  }, [catalog.data, favs.data, profile.data, f]);
}

/** Barra de búsqueda + filtros en una fila (músculo, equipo, favoritos, solo mi equipo). */
export function ExerciseFilters({ value, onChange }: { value: FilterState; onChange: (v: FilterState) => void }) {
  const catalog = useCatalog();
  const [open, setOpen] = useState<'muscle' | 'equipment' | null>(null);
  const muscles = catalog.data?.muscles ?? [];
  const equipment = (catalog.data?.equipment ?? []).filter((e) => e.category !== 'cardio');
  const chip = (active: boolean) => cn('shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold', active ? 'border-accent bg-accent/15 text-accent' : 'border-border text-muted');
  return (
    <div className="space-y-2">
      <label className="flex h-12 items-center gap-2 rounded-2xl bg-surface-2 px-3">
        <Icon name="search" size={20} className="text-muted" />
        <input
          value={value.query}
          onChange={(e) => onChange({ ...value, query: e.target.value })}
          placeholder="Buscar ejercicio…"
          className="h-full flex-1 bg-transparent text-base outline-none"
          type="search"
        />
        {value.query && (
          <button type="button" aria-label="Limpiar" onClick={() => onChange({ ...value, query: '' })}>
            <Icon name="x" size={18} />
          </button>
        )}
      </label>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <button type="button" className={chip(!!value.muscle)} onClick={() => setOpen(open === 'muscle' ? null : 'muscle')}>
          {value.muscle ? muscles.find((m) => m.key === value.muscle)?.name_es : 'Músculo'} ▾
        </button>
        <button type="button" className={chip(!!value.equipment)} onClick={() => setOpen(open === 'equipment' ? null : 'equipment')}>
          {value.equipment ? equipment.find((m) => m.key === value.equipment)?.name_es : 'Equipo'} ▾
        </button>
        <button type="button" className={chip(value.favoritesOnly)} onClick={() => onChange({ ...value, favoritesOnly: !value.favoritesOnly })}>
          ★ Favoritos
        </button>
        <button type="button" className={chip(value.mineOnly)} onClick={() => onChange({ ...value, mineOnly: !value.mineOnly })}>
          Mi equipo
        </button>
      </div>
      {open && (
        <div className="flex flex-wrap gap-2 rounded-2xl bg-surface-2 p-2">
          <button
            type="button"
            className={chip(false)}
            onClick={() => {
              onChange({ ...value, [open]: null });
              setOpen(null);
            }}
          >
            Todos
          </button>
          {(open === 'muscle' ? muscles.map((m) => ({ key: m.key, name: m.name_es })) : equipment.map((e) => ({ key: e.key, name: e.name_es }))).map((o) => (
            <button
              key={o.key}
              type="button"
              className={chip(value[open] === o.key)}
              onClick={() => {
                onChange({ ...value, [open]: o.key });
                setOpen(null);
              }}
            >
              {o.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
