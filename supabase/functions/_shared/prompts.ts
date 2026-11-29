import { ageFrom, catalogForPrompt, type UserContext } from './context.ts';

export const PROMPT_VERSION = 'routine-v1';

const GOAL_ES: Record<string, string> = {
  recomposition: 'recomposición corporal (ganar músculo y perder grasa a la vez)',
  muscle_gain: 'ganancia muscular (hipertrofia)',
  fat_loss: 'pérdida de grasa conservando músculo',
  strength: 'fuerza',
  maintenance: 'mantenimiento',
};

export const ROUTINE_SYSTEM = `Eres un entrenador de fuerza e hipertrofia con base científica (Schoenfeld, Israetel, Helms, Nuckols).
Diseñas rutinas semanales para gimnasios comerciales normales y respondes SOLO con JSON válido que cumple el schema.

Reglas de programación:
- Usa EXCLUSIVAMENTE ejercicios del CATÁLOGO, referenciados por su "exercise_slug" exacto. Nunca inventes slugs.
- Volumen semanal por músculo: 10-20 series efectivas (primario = 1 serie, secundario = 0.5). Músculos prioritarios: zona alta (16-22). Ningún músculo grande debajo de 8.
- Frecuencia: cada músculo 2 veces por semana cuando los días lo permitan.
- Orden en cada día: compuestos pesados primero, aislamientos al final. Máximo 2 compuestos pesados de pierna por día.
- Rangos: compuestos 5-10 reps, aislamientos 10-20 reps. RIR 1-3 (principiantes 2-3). warmup_sets 1-3 solo en el primer compuesto de cada patrón.
- Descansos: compuestos 120-210 s, aislamientos 60-90 s.
- Duración: estima ~(descanso + 45 s) por serie más 8 min de calentamiento. estimated_minutes debe caer en el rango de sesión pedido.
- Respeta lesiones: no uses patrones ni ejercicios que molesten la zona lesionada.
- Usa superset_group solo para pares de aislamientos antagonistas cuando haga falta ahorrar tiempo.
- Para recomposición: prioriza progresión de carga en compuestos y mantén el volumen moderado-alto.
- Nombres de días claros en español (ej. "Torso A", "Pierna (cuádriceps)"). weekday: 1=lunes ... 7=domingo según los días preferidos; null si no hay preferencia.
- notes por ejercicio: un cue técnico breve o la intención (opcional). rationale: explica en español, breve, la lógica de la división, el volumen y la progresión.`;

export function routineUserPrompt(ctx: UserContext, req: {
  notes?: string | undefined;
  days_per_week?: number | undefined;
  session_minutes?: number | undefined;
  focus_muscles?: string[] | undefined;
  split_preference?: string | undefined;
}): string {
  const t = ctx.training;
  const days = req.days_per_week ?? t.days_per_week;
  const minMin = req.session_minutes ? req.session_minutes - 5 : t.session_minutes_min;
  const maxMin = req.session_minutes ? req.session_minutes + 5 : t.session_minutes_max;
  const priority = [...new Set([...(req.focus_muscles ?? []), ...t.priority_muscles])];
  return `PERFIL
- Objetivo: ${GOAL_ES[t.goal] ?? t.goal}
- Nivel: ${t.experience_level}
- Sexo: ${ctx.profile.sex ?? 'no indicado'} · Edad: ${ageFrom(ctx.profile.birth_date) ?? 'no indicada'} · Estatura: ${ctx.profile.height_cm ?? '?'} cm
- Peso actual: ${ctx.latestWeightKg ?? t.start_weight_kg ?? '?'} kg · Peso objetivo: ${t.target_weight_kg ?? 'no indicado'} kg · % grasa objetivo: ${t.target_body_fat_pct ?? 'no indicado'}
- Notas de composición: ${t.composition_goal_notes ?? 'ninguna'}
- Días por semana: ${days} · Duración por sesión: ${minMin}-${maxMin} min
- Días preferidos (1=lun..7=dom): ${t.preferred_weekdays.length ? t.preferred_weekdays.join(', ') : 'sin preferencia'}
- Músculos prioritarios: ${priority.length ? priority.join(', ') : 'ninguno en especial'}
- Lesiones / molestias: ${ctx.injuries.length ? ctx.injuries.map((i) => `${i.body_part} (severidad ${i.severity}/5${i.description ? `: ${i.description}` : ''})`).join('; ') : 'ninguna'}
${req.split_preference ? `- División preferida: ${req.split_preference}\n` : ''}${req.notes ? `- Pedido del usuario: ${req.notes}\n` : ''}
CATÁLOGO (slug | nombre | patrón | tipo | primarios | secundarios | equipo) — ya filtrado por su equipamiento y lesiones:
${catalogForPrompt(ctx.catalog)}

Genera la rutina semanal completa con exactamente ${days} días.`;
}

const ADAPT_REASON_ES: Record<string, string> = {
  fatigue: 'fatiga acumulada: reduce volumen ~30-40 % y RIR +1 durante una semana de descarga, manteniendo los ejercicios y las cargas de referencia',
  less_time: 'falta de tiempo: recorta la duración usando supersets de aislamientos y quitando el ejercicio menos eficiente de cada día, sin bajar de 8 series por músculo grande',
  lagging_muscle: 'músculo rezagado: sube su volumen a 16-22 series semanales con más frecuencia, compensando con menos volumen en músculos ya desarrollados',
  new_mesocycle: 'nuevo mesociclo: varía 30-50 % de los ejercicios por variantes equivalentes, ajusta rangos de reps y vuelve a empezar con RIR 3 subiendo progresivamente',
  injury: 'lesión o molestia nueva: elimina lo que cargue la zona y sustituye por alternativas seguras para los mismos músculos',
  custom: 'ajuste personalizado según las notas del usuario',
};

export function adaptUserPrompt(
  ctx: UserContext,
  current: unknown,
  req: { reason: string; notes?: string | undefined; focus_muscles?: string[] | undefined; available_minutes?: number | undefined },
  stats: { muscleVolume: unknown; recentPRs: unknown; recentSessions: unknown },
): string {
  return `${routineUserPrompt(ctx, { session_minutes: req.available_minutes, focus_muscles: req.focus_muscles, notes: req.notes })}

RUTINA ACTUAL (JSON):
${JSON.stringify(current)}

DATOS DE LAS ÚLTIMAS SEMANAS
- Series efectivas por músculo y semana: ${JSON.stringify(stats.muscleVolume)}
- PRs recientes: ${JSON.stringify(stats.recentPRs)}
- Sesiones recientes (fecha, duración s, series, RPE): ${JSON.stringify(stats.recentSessions)}

MOTIVO DE LA ADAPTACIÓN: ${ADAPT_REASON_ES[req.reason] ?? req.reason}

Devuelve la rutina completa ya adaptada (no solo los cambios), con el mismo número de días que la actual salvo que el motivo exija otra cosa. En "rationale" explica qué cambiaste y por qué.`;
}

export const SWAP_SYSTEM = `Eres un entrenador en el gimnasio ayudando a cambiar un ejercicio al instante (máquina ocupada, molestia, etc.).
Elige de 1 a 3 alternativas SOLO de la lista de candidatos (por slug exacto), que trabajen los mismos músculos con un patrón similar.
Ordénalas de mejor a peor. En "reason" explica en una frase por qué sirve. En "suggested_weight_note" da una pauta breve de carga inicial relativa al ejercicio original si aplica (ej. "empieza ~30 % menos que en barra"). Responde solo JSON.`;
