export type AppErrorCode =
  | 'network'
  | 'timeout'
  | 'unauthenticated'
  | 'not_found'
  | 'feature_disabled'
  | 'feature_limit_reached'
  | 'validation'
  | 'conflict'
  | 'ai_failed'
  | 'config'
  | 'unknown';

/** Error normalizado de la app con mensaje listo para mostrar en español. */
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly userMessage: string;
  readonly retryable: boolean;
  readonly feature: string | undefined;
  override readonly cause: unknown;

  constructor(code: AppErrorCode, userMessage: string, opts: { cause?: unknown; retryable?: boolean; feature?: string } = {}) {
    super(userMessage);
    this.name = 'AppError';
    this.code = code;
    this.userMessage = userMessage;
    this.retryable = opts.retryable ?? (code === 'network' || code === 'timeout');
    this.feature = opts.feature;
    this.cause = opts.cause;
  }
}

const FEATURE_NAMES: Record<string, string> = {
  ai_routine_generation: 'generaciones de rutina con IA',
  ai_routine_adaptation: 'adaptaciones de rutina con IA',
  ai_exercise_swap: 'reemplazos con IA',
  ai_progression_analysis: 'análisis de progresión',
  saved_routines: 'rutinas guardadas',
  custom_exercises: 'ejercicios propios',
  advanced_analytics: 'estadísticas avanzadas',
  data_export: 'exportación de datos',
  progress_photos: 'fotos de progreso',
};

interface PgLikeError {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
  status?: number;
  name?: string;
}

/** Convierte cualquier error (PostgREST, fetch, Edge Function, Zod...) en AppError. */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const e = (err ?? {}) as PgLikeError;
  const msg = typeof e.message === 'string' ? e.message : String(err);

  const feature = /feature_(?:limit_reached|disabled):([a-z_]+)/.exec(msg);
  if (feature) {
    const key = feature[1] ?? '';
    const name = FEATURE_NAMES[key] ?? key;
    if (msg.includes('feature_limit_reached')) {
      return new AppError('feature_limit_reached', `Alcanzaste el límite de ${name} de tu plan.`, { cause: err, feature: key });
    }
    return new AppError('feature_disabled', `Las ${name} requieren un plan superior.`, { cause: err, feature: key });
  }

  if (e.name === 'AbortError' || e.name === 'TimeoutError' || /timed? ?out/i.test(msg)) {
    return new AppError('timeout', 'La conexión tardó demasiado. Tus datos quedan guardados en el teléfono.', { cause: err });
  }
  if (e.name === 'TypeError' && /fetch|network|load failed/i.test(msg)) {
    return new AppError('network', 'Sin conexión. Se sincronizará automáticamente cuando vuelva la red.', { cause: err });
  }
  if (e.status === 401 || e.code === 'PGRST301' || /not_authenticated|JWT|Invalid login/i.test(msg)) {
    if (/Invalid login credentials/i.test(msg)) return new AppError('unauthenticated', 'Correo o contraseña incorrectos.', { cause: err });
    return new AppError('unauthenticated', 'Tu sesión expiró. Vuelve a iniciar sesión.', { cause: err });
  }
  if (e.code === 'PGRST116' || e.code === 'P0002' || /not_found/i.test(msg)) {
    return new AppError('not_found', 'No encontramos ese elemento. Puede que se haya borrado.', { cause: err });
  }
  if (e.code === '23505') return new AppError('conflict', 'Ese registro ya existe.', { cause: err });
  if (e.code === '23514' || e.code === '22023' || e.code === '22P02' || e.name === 'ZodError') {
    return new AppError('validation', 'Algún dato no es válido. Revisa los valores e intenta de nuevo.', { cause: err });
  }
  if (/User already registered/i.test(msg)) return new AppError('conflict', 'Ya existe una cuenta con ese correo.', { cause: err });
  if (/Password should be/i.test(msg)) return new AppError('validation', 'La contraseña debe tener al menos 6 caracteres.', { cause: err });
  if (/Email not confirmed/i.test(msg)) {
    return new AppError('unauthenticated', 'Confirma tu correo con el enlace que te enviamos y vuelve a intentar.', { cause: err });
  }
  if (typeof e.status === 'number' && e.status >= 500) {
    return new AppError('network', 'El servidor no respondió. Intenta de nuevo en un momento.', { cause: err, retryable: true });
  }
  return new AppError('unknown', 'Algo salió mal. Intenta de nuevo.', { cause: err });
}

/** Lanza AppError si una respuesta de supabase-js trae error. */
export function unwrap<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw toAppError(res.error);
  return res.data;
}
