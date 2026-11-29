# Gym Recomp App

App móvil (React + Vite + TypeScript + Tailwind + Capacitor) para entrenamiento de fuerza, hipertrofia y recomposición corporal, con backend en Supabase e IA (Gemini por defecto, Claude opcional).

## Qué incluye

- **Onboarding y perfil**: estatura, peso, objetivo, experiencia, días y duración, músculos prioritarios, equipo disponible y lesiones.
- **Rutinas**: generador con IA (JSON validado con Zod en la Edge Function y otra vez en el cliente), adaptación con IA (fatiga, menos tiempo, músculo rezagado, nuevo mesociclo, lesión), editor manual (días, ejercicios, series, reps, RIR, descanso, tempo, orden, duplicar), plantillas.
- **Biblioteca de ejercicios**: búsqueda sin tildes, filtros por músculo, equipo, favoritos y "mi equipo", técnica, claves, errores comunes, GIF/imagen vía wger o ExerciseDB con caché, notas personales, gráfica de progreso y récords, ejercicios personalizados.
- **Workout player**: pantalla oscura de alto contraste, rendimiento anterior por serie, sugerencia de sobrecarga progresiva (doble progresión con RIR), registro kg/reps/RIR/tipo de serie, descanso automático con sonido, vibración y notificación aunque la pantalla esté apagada (+15/−15/pausa/saltar), cronómetro de sesión con pausa, volumen y récords en vivo, cambio rápido de ejercicio (alternativas instantáneas o IA), borrador a prueba de cierres (IndexedDB + respaldo en Supabase) y resumen final.
- **Seguimiento**: pasos con meta y racha, cardio con kcal estimadas (MET), peso corporal con media móvil de 7 días y ritmo semanal, medidas corporales con cambios.
- **Progreso**: comparativa semanal, adherencia, volumen, peso, series por músculo y progresión de cargas; historial con calendario y detalle de cada sesión.
- **Planes**: límites y funciones por plan desde la base de datos. **El primer usuario que se registra queda con el plan Fundador (todo ilimitado).**
- **Offline first**: todo se guarda primero en el teléfono y se sincroniza con cola, reintentos y pantalla de estado.

## Puesta en marcha (sin instalar nada en tu PC)

1. **Supabase**: crea un proyecto en supabase.com.
2. **Secretos de GitHub** (Settings → Secrets and variables → Actions → New repository secret):

   | Nombre | Valor |
   |---|---|
   | `VITE_SUPABASE_URL` | Project URL (Project Settings → Data API) |
   | `VITE_SUPABASE_ANON_KEY` | clave anon/publishable (Project Settings → API Keys) |
   | `SUPABASE_PROJECT_REF` | el código de la URL (`https://<ref>.supabase.co`) |
   | `SUPABASE_DB_PASSWORD` | contraseña de la base de datos |
   | `SUPABASE_ACCESS_TOKEN` | supabase.com/dashboard/account/tokens |
   | `GEMINI_API_KEY` | aistudio.google.com/apikey |
   | `ANTHROPIC_API_KEY` | opcional, si prefieres Claude |
   | `RAPIDAPI_KEY` | opcional, para GIFs de ExerciseDB (si no, se usa wger) |

3. **Desplegar backend**: Actions → *Desplegar Supabase* → Run workflow (también corre solo al hacer push a `main` con cambios en `supabase/`). Aplica las migraciones, carga los secretos de IA y publica las Edge Functions.
4. **En Supabase → Authentication → Sign In / Providers**, deja activo Email. Para entrar sin confirmar correo, desactiva "Confirm email".
5. **APK**: Actions → *Android APK* → la última ejecución → Artifacts → descarga el APK e instálalo en el teléfono.
6. Abre la app y **regístrate primero con tu correo**: tu cuenta queda como Fundador.

## Desarrollo local

```bash
npm ci
cp .env.example .env.local   # pon VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY
npm run dev
npm run typecheck && npm test && npm run build
```

## Documentación

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): decisiones, estructura de carpetas, modelo de datos, seguridad y flujo de datos.
- [supabase/migrations](supabase/migrations): SQL completo, en orden de aplicación.
