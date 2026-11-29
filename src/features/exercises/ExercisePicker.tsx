import { useState } from 'react';
import type { ExerciseFull } from '@/data/types';
import { Button, Icon, Sheet } from '@/shared/ui';
import { CustomExerciseSheet } from './CustomExerciseSheet';
import { emptyFilter, ExerciseFilters, useFilteredExercises } from './ExerciseFilters';
import { ExerciseRow } from './ExerciseRow';

/** Selector de ejercicios reutilizable (editor de rutinas y player). */
export function ExercisePicker({ open, onClose, onPick, title = 'Agregar ejercicio' }: { open: boolean; onClose: () => void; onPick: (e: ExerciseFull) => void; title?: string }) {
  const [f, setF] = useState(emptyFilter);
  const [custom, setCustom] = useState(false);
  const list = useFilteredExercises(f);
  return (
    <>
      <Sheet open={open && !custom} onClose={onClose} title={title} full>
        <ExerciseFilters value={f} onChange={setF} />
        <div className="mt-2 divide-y divide-border/50">
          {list.slice(0, 150).map((e) => (
            <ExerciseRow
              key={e.id}
              e={e}
              onClick={() => onPick(e)}
              right={
                <button type="button" aria-label={`Agregar ${e.name_es}`} onClick={() => onPick(e)} className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent/12 text-accent">
                  <Icon name="plus" />
                </button>
              }
            />
          ))}
        </div>
        {list.length === 0 && <p className="py-8 text-center text-muted">Sin resultados con esos filtros.</p>}
        <Button variant="outline" block className="mt-4" icon={<Icon name="plus" size={20} />} onClick={() => setCustom(true)}>
          Crear ejercicio personalizado
        </Button>
      </Sheet>
      <CustomExerciseSheet
        open={custom}
        initialName={f.query}
        onClose={() => setCustom(false)}
        onCreated={(e) => {
          setCustom(false);
          onPick(e);
        }}
      />
    </>
  );
}
