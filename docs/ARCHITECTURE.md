# Arquitectura — App de Rutinas y Recomposición Corporal

Bloque 1: arquitectura del proyecto, modelo de datos y SQL completo de Supabase.

## 1. Decisiones clave

| Decisión | Elección | Por qué |
|---|---|---|
| Organización del código | **Por features** (`src/features/*`) + capas compartidas (`domain`, `data`, `core`) | Cada módulo (workout, rutinas, tracking…) crece sin tocar los demás. Facilita activar/desactivar módulos premium. |
| Lógica de negocio | **`src/domain` puro** (sin React, sin red) | Cálculos de sobrecarga progresiva, e1RM, tendencia de peso y rachas se testean con Vitest sin mocks. |
| Estado de servidor | **TanStack Query** | Caché, reintentos, invalidación y modo offline (`networkMode: 'offlineFirst'`). |
| Estado del entreno activo | **Zustand + persistencia en IndexedDB (Dexie)** | El workout player no depende de la red: cada toque se guarda en local al instante. |
| Sincronización offline | **Outbox + IDs generados en el cliente (UUID)** | Las escrituras se encolan y se reintentan con `upsert` idempotente. Un trigger *last-write-wins* (`client_updated_at`) evita que una cola atrasada pise datos nuevos. |
| Claves de IA y APIs de ejercicios | **Nunca en el APK.** Van en **Supabase Edge Functions** | Un APK se puede descompilar. Las Edge Functions guardan las claves de Anthropic/Gemini/RapidAPI, validan cuotas y registran el uso. |
| Validación de la IA | **Zod** (en la Edge Function y en el cliente) | El JSON del modelo se valida contra un schema estricto; si falla se reintenta con el error como feedback, y solo se guarda si es válido. |
| Escrituras críticas | **RPCs transaccionales en Postgres** | Guardar una rutina completa, cerrar un entreno y calcular PRs ocurre en una sola transacción: o todo o nada. |
| Monetización | **Planes + features + overrides en BD**, resueltos por `get_my_entitlements()` | Cambiar límites o lanzar premium es un `UPDATE`, no una nueva versión del APK. Tu cuenta usa el plan `founder` (todo ilimitado). |
| Unidades | **Siempre kg / cm / segundos en BD** | Conversión a lb solo en la UI. |
| Fechas | `timestamptz` + **`local_date`** enviado por el cliente | Las rachas y el calendario se calculan por tu día real en Bogotá, no por UTC. |

## 2. Estructura de carpetas

```
gym-app/
├── .github/
│   └── workflows/
│       └── android-apk.yml              # Bloque 2: build del APK
├── android/                             # Generado por Capacitor (Bloque 2)
├── docs/
│   └── ARCHITECTURE.md
├── supabase/
│   ├── config.toml                      # lo crea `supabase init`
│   ├── migrations/                      # Bloque 1 (este)
│   │   ├── 20261129000100_core_schema.sql
│   │   ├── 20261129000200_functions_triggers.sql
│   │   ├── 20261129000300_rls_policies.sql
│   │   ├── 20261129000400_rpc_views.sql
│   │   └── 20261129000500_catalog_seed.sql
│   └── functions/                       # Edge Functions (Bloque 3)
│       ├── _shared/                     # cors, auth, cliente supabase, schemas zod compartidos
│       ├── ai-generate-routine/
│       ├── ai-adapt-routine/
│       ├── ai-swap-exercise/
│       └── exercise-catalog-sync/       # wger / ExerciseDB → tabla exercises
├── src/
│   ├── main.tsx
│   ├── app/                             # Shell de la app
│   │   ├── App.tsx
│   │   ├── router.tsx                   # rutas + guards (auth, onboarding, feature)
│   │   └── providers/                   # QueryClient, Auth, Entitlements, Theme
│   ├── core/                            # Infraestructura transversal
│   │   ├── config/env.ts                # lectura y validación de variables VITE_*
│   │   ├── supabase/client.ts
│   │   ├── supabase/database.types.ts   # generado con `supabase gen types`
│   │   ├── errors/                      # AppError, mapeo de códigos SQL/HTTP a mensajes
│   │   └── logger.ts
│   ├── domain/                          # Lógica pura y testeable
│   │   ├── progression/                 # sugerencia de peso/reps (doble progresión, RIR)
│   │   ├── metrics/                     # e1RM, volumen, series efectivas por músculo
│   │   ├── bodyweight/                  # media móvil, tendencia semanal
│   │   ├── cardio/                      # estimación de kcal por MET
│   │   ├── streaks/
│   │   └── routine/                     # schema zod de rutina + validaciones
│   ├── data/                            # Acceso a datos
│   │   ├── repositories/                # routines, workouts, tracking, exercises, profile…
│   │   ├── services/
│   │   │   ├── ai/                      # cliente de Edge Functions de IA
│   │   │   └── exercise-catalog/        # proveedores wger / ExerciseDB + caché + respaldo seed
│   │   └── offline/
│   │       ├── db.ts                    # Dexie (IndexedDB)
│   │       ├── outbox.ts                # cola de escrituras pendientes
│   │       └── sync-engine.ts           # reintentos con backoff al recuperar conexión
│   ├── features/
│   │   ├── auth/
│   │   ├── onboarding/                  # perfil de recomposición, equipamiento, lesiones
│   │   ├── routines/                    # generador IA, editor, plantillas, mesociclos
│   │   ├── exercises/                   # biblioteca, detalle con GIF/técnica, filtros, favoritos
│   │   ├── workout/                     # player activo, timer de descanso, intercambio, resumen
│   │   ├── tracking/                    # pasos, cardio, peso corporal, medidas, fotos
│   │   ├── dashboard/                   # estadísticas, calendario, rachas, comparativas
│   │   ├── billing/                     # useFeature(), <FeatureGate>, paywall
│   │   └── settings/
│   │   # cada feature: components/ hooks/ pages/ (+ store.ts si necesita estado local)
│   ├── native/                          # Envolturas de plugins de Capacitor
│   │   ├── haptics.ts
│   │   ├── notifications.ts             # aviso de fin de descanso con la app en segundo plano
│   │   ├── keep-awake.ts
│   │   └── health-connect.ts            # pasos/cardio desde Android Health Connect
│   └── shared/
│       ├── ui/                          # Button, NumberStepper, Sheet, Chart… (alto contraste)
│       ├── hooks/
│       ├── lib/                         # fechas, formato, uuid, unidades
│       └── styles/
├── tests/
├── .env.example
├── capacitor.config.ts
├── index.html
├── package.json
├── tailwind.config.ts
├── tsconfig.json
└── vite.config.ts
```

Regla de dependencias: `features → data → core` y cualquiera puede usar `domain` y `shared`. `domain` no importa nada de React, Supabase ni Capacitor.

## 3. Modelo de datos

```mermaid
erDiagram
    auth_users ||--|| profiles : "1:1"
    auth_users ||--|| training_profiles : "1:1"
    auth_users ||--|| user_settings : "1:1"
    auth_users ||--|| subscriptions : "1:1"
    plans ||--o{ plan_features : define
    features ||--o{ plan_features : ""
    features ||--o{ user_feature_overrides : ""
    auth_users ||--o{ user_equipment : tiene
    equipment ||--o{ user_equipment : ""
    auth_users ||--o{ user_injuries : ""
    exercises ||--o{ exercise_muscles : trabaja
    muscle_groups ||--o{ exercise_muscles : ""
    exercises ||--o{ exercise_equipment : requiere
    equipment ||--o{ exercise_equipment : ""
    auth_users ||--o{ mesocycles : ""
    mesocycles ||--o{ routines : agrupa
    routines ||--o{ routine_days : contiene
    routine_days ||--o{ routine_exercises : contiene
    exercises ||--o{ routine_exercises : ""
    ai_generations ||--o{ routines : origina
    routines ||--o{ workout_sessions : ""
    routine_days ||--o{ workout_sessions : ""
    workout_sessions ||--o{ workout_exercises : contiene
    workout_exercises ||--o{ workout_sets : contiene
    workout_sets ||--o{ personal_records : genera
    auth_users ||--o{ body_weight_logs : ""
    auth_users ||--o{ body_measurements : ""
    auth_users ||--o{ progress_photos : ""
    auth_users ||--o{ daily_steps : ""
    auth_users ||--o{ cardio_sessions : ""
    workout_sessions ||--o{ cardio_sessions : "cardio post-pesas"
```

### Tablas por dominio

| Dominio | Tablas | Notas |
|---|---|---|
| Monetización | `plans`, `features`, `plan_features`, `subscriptions`, `user_feature_overrides` | Los límites se cuentan desde los datos reales (`ai_generations`, `routines`, `exercises`), así que no hay contadores que se desincronicen. |
| Perfil | `profiles`, `training_profiles`, `user_settings`, `user_equipment`, `user_injuries` | Se crean solos al registrarse (trigger `on_auth_user_created`). Las lesiones guardan patrones de movimiento a evitar. |
| Catálogo | `muscle_groups`, `equipment`, `exercises`, `exercise_muscles`, `exercise_equipment`, `user_favorite_exercises`, `user_exercise_notes` | `exercises.owner_id = null` es catálogo global; con dueño es un ejercicio propio. `equipment.is_standard` marca las máquinas raras que la IA debe evitar. |
| Programación | `mesocycles`, `routines`, `routine_days`, `routine_exercises` | Una sola rutina activa por usuario (índice único parcial). `parent_routine_id` + `version` guardan el historial de adaptaciones de la IA. |
| Entrenamiento | `workout_sessions`, `workout_exercises`, `workout_sets`, `personal_records`, `workout_drafts` | IDs generados en el cliente. `volume_kg` y `estimated_1rm` (Epley) son columnas calculadas. Una sola sesión `in_progress` por usuario. |
| Composición | `body_weight_logs`, `body_measurements`, `progress_photos` | Varias pesadas por día permitidas; la vista promedia por día y calcula la media móvil de 7 días. |
| Actividad | `daily_steps`, `cardio_sessions` | `daily_steps.goal_steps` guarda la meta de ese día, así subir la meta no reescribe las rachas pasadas. |
| IA | `ai_generations` | Auditoría completa (prompt, salida validada, tokens, latencia, errores) y fuente de las cuotas. |

### Índices

- Todas las FKs están indexadas, con índices parciales donde la columna suele ser `null`.
- Consultas calientes del gimnasio:
  - `workout_sets (user_id, exercise_id, completed_at desc) where is_completed` para "última vez que hiciste este ejercicio" y los PRs.
  - `workout_sessions (user_id, started_at desc)` para el historial y `(user_id, local_date) where completed` para el calendario y las rachas.
- Búsqueda de ejercicios: índices GIN `pg_trgm` sobre `name_es` / `name_en`, que encuentran resultados aunque escribas "press banca" o con errores de tipeo.
- Unicidad de negocio: una rutina activa, un mesociclo activo y un entreno en curso por usuario; `(source, external_id)` único para no duplicar ejercicios de las APIs.

## 4. Seguridad (RLS)

- **RLS activado en todas las tablas** de `public`. `anon` no tiene acceso a nada.
- **Tablas propias** (19 tablas): CRUD solo donde `user_id = auth.uid()`. Se usa `(select auth.uid())` para que Postgres lo evalúe una vez por consulta y no por fila.
- **Solo lectura para el cliente:** `subscriptions`, `user_feature_overrides`, `ai_generations`, `personal_records`. Así el cliente no puede cambiarse de plan, borrar su consumo de IA ni inventarse PRs. Escriben el `service_role` (Edge Functions y webhooks de pago) o RPCs `security definer` que verifican al dueño.
- **Catálogos:** lectura para usuarios autenticados, escritura solo `service_role`.
- **Ejercicios:** los globales los ve todo el mundo; los propios solo su dueño (`source = 'custom'` obligatorio).
- **Tablas hijas** (`routine_days`, `routine_exercises`, `workout_exercises`, `workout_sets`): el `user_id` se hereda del padre por trigger. Si alguien intenta colgar una fila de un padre ajeno, el padre no es visible por RLS y la operación se rechaza.
- **Storage:** bucket privado `progress-photos` con rutas `<user_id>/archivo.jpg`, y cada usuario solo accede a su carpeta.
- **Funciones internas** en el esquema `private`, que PostgREST no expone, con `search_path = ''` para evitar secuestro de funciones.

Verificado en PostgreSQL 16: el usuario B no ve sesiones ni rutinas de A, no puede insertar días en una rutina de A, no puede cerrar un entreno de A, no puede escribir PRs ni cambiarse de plan, y el plan free bloquea la cuarta rutina con `feature_limit_reached:saved_routines`.

## 5. Flujo de datos

### 5.1 Registro y onboarding
1. Te registras con Supabase Auth y el trigger crea `profiles`, `user_settings`, `training_profiles` y `subscriptions(plan='free')`.
2. El onboarding hace `update` de `profiles` y `training_profiles`, `insert` en `user_equipment` y `user_injuries`, y registra tu primer `body_weight_logs`.
3. Al terminar marca `profiles.onboarding_completed_at`. El router deja de mandarte al onboarding.

### 5.2 Generación de rutina con IA
```
App ──(JWT)──► Edge Function ai-generate-routine
                 1. assert_feature_available('ai_routine_generation')   ← cuota del plan
                 2. Lee perfil, equipamiento, lesiones y catálogo filtrado (solo equipo disponible y estándar)
                 3. Llama a Claude / Gemini con el schema JSON
                 4. Valida con Zod → si falla, reintenta con el error (máx. 2)
                 5. Mapea cada ejercicio a un exercises.id real del catálogo
                 6. Inserta ai_generations (succeeded/failed) con service_role
               ◄── devuelve la rutina validada
App muestra la vista previa → "Guardar" → rpc('save_routine', payload)   ← una sola transacción
```
La adaptación (fatiga, poco tiempo, músculo rezagado, nuevo mesociclo) usa el mismo flujo, envía la rutina actual más el contexto (volumen semanal por músculo y PRs recientes) y guarda una nueva versión con `parent_routine_id`.

### 5.3 Editor manual
- CRUD directo sobre `routine_days` y `routine_exercises` (RLS protege).
- Reordenar: `reorder_routine_exercises` / `reorder_routine_days`, que son atómicas gracias a las constraints `DEFERRABLE`.
- Duplicar: `duplicate_routine_day`, `duplicate_routine(…, as_template)`. Activar: `activate_routine`.

### 5.4 Entreno activo (local-first)
```
Iniciar día ─► crea sesión con UUID local en Dexie + outbox.upsert(workout_sessions)
            ─► rpc('get_last_performance', ids)  → "la vez pasada: 80 kg × 8, 80 × 7"
            ─► rpc('get_exercise_bests', ids)    → PR actual por ejercicio
Cada serie ✓ ─► Zustand → Dexie (inmediato) → outbox.upsert(workout_sets)
            ─► arranca el timer de descanso (notificación local + vibración)
Cada 15 s   ─► upsert(workout_drafts)  ← respaldo en servidor del borrador completo
Intercambio ─► rpc('suggest_exercise_alternatives') (sin IA, instantáneo)
               o Edge Function ai-swap-exercise; update workout_exercises.exercise_id
               (las series se reasignan solas por trigger)
Terminar    ─► vacía la outbox → rpc('finalize_workout_session')
               → totales, duración, detección de PRs, borra el borrador → pantalla de resumen
```
- Si se cierra la app, al abrirla se rehidrata desde Dexie. Si cambias de teléfono, se recupera desde `workout_drafts`.
- Sin conexión todo sigue funcionando y la outbox se envía al volver la red. Los `upsert` son idempotentes por UUID y los envíos atrasados se ignoran por `client_updated_at`.
- `finalize_workout_session` es idempotente: llamarla dos veces devuelve el mismo resumen.
- **Detección de PRs** contra tu historial (la primera vez de un ejercicio es la línea base): mayor peso, mayor e1RM (≤ 12 reps), mayor volumen en una serie y más repeticiones a un peso igual o mayor.

### 5.5 Pasos, cardio y peso
- Pasos: `upsert daily_steps (user_id, local_date)` manual o desde Health Connect. Rachas con `get_streaks(p_today)`.
- Cardio: `cardio_sessions` (las kcal se estiman por MET en `domain/cardio` si no las mete el usuario).
- Peso: `body_weight_logs`, y la vista `v_bodyweight_trend` da el promedio diario, la media móvil de 7 días y el cambio contra los 7 días anteriores.

### 5.6 Dashboard
| Pantalla | Fuente |
|---|---|
| Resumen semanal y comparativa de semanas | `get_weekly_summary(p_weeks, p_today)` |
| Volumen por grupo muscular | `v_weekly_muscle_volume` (primario = 1 serie, secundario = 0.5) |
| Progresión de cargas | `v_exercise_progress` (peso top, e1RM y volumen por sesión) |
| Calendario | `v_activity_calendar` |
| Rachas | `get_streaks` |
| Peso corporal | `v_bodyweight_trend` |

Todas las vistas usan `security_invoker = true`, así que respetan tu RLS.

### 5.7 Entitlements / feature flags
```
Al iniciar sesión → rpc('get_my_entitlements') → caché en TanStack Query (y en Dexie para offline)
useFeature('advanced_analytics') → { enabled, remaining } → <FeatureGate> muestra el contenido o el paywall
```
Se aplican en tres capas: la UI (experiencia), las Edge Functions (cuotas de IA) y los triggers de BD (`saved_routines`, `custom_exercises`). La UI sola no es seguridad; la BD sí.

Planes iniciales:

| Feature | free | premium | founder (tu cuenta) |
|---|---|---|---|
| Generar rutina IA | 2/mes | 30/mes | ilimitado |
| Adaptar rutina IA | 4/mes | 60/mes | ilimitado |
| Reemplazo IA | 15/mes | ilimitado | ilimitado |
| Análisis de progresión IA | no | 10/mes | ilimitado |
| Rutinas guardadas | 3 | ilimitado | ilimitado |
| Ejercicios propios | 10 | ilimitado | ilimitado |
| Estadísticas avanzadas / exportación | no | sí | sí |

## 6. Cómo aplicar el Bloque 1

1. Crea un proyecto en [supabase.com](https://supabase.com) (región `us-east-1` o `sa-east-1` para Colombia).
2. Opción A (CLI, recomendada):
   ```bash
   npm i -g supabase
   supabase login
   supabase init          # crea supabase/config.toml; no toca las migraciones
   supabase link --project-ref <tu-project-ref>
   supabase db push
   ```
   Opción B: en **SQL Editor**, pega y ejecuta los 5 archivos de `supabase/migrations/` en orden.
3. Regístrate en la app (o en Authentication → Add user) y luego, en el SQL Editor, ejecuta:
   ```sql
   select private.grant_plan('tu-correo@ejemplo.com', 'founder');
   ```
   Con eso tu cuenta queda con todo habilitado y sin límites.
4. Genera los tipos para el frontend (los usaremos en el Bloque 3):
   ```bash
   supabase gen types typescript --linked > src/core/supabase/database.types.ts
   ```

## 7. Biblioteca base de ejercicios

La migración `…000500` carga **44 ejercicios** con equipamiento estándar (barra, mancuernas, poleas, máquinas básicas y peso corporal), cada uno con sus músculos primarios y secundarios, patrón de movimiento, paso a paso, cues técnicos y errores comunes en español. Es el respaldo offline: la app funciona aunque wger o ExerciseDB no respondan. En el Bloque 3, la Edge Function `exercise-catalog-sync` enriquece estos ejercicios con GIF e imágenes de las APIs y añade más, deduplicando por `(source, external_id)`.
