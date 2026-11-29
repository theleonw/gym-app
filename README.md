# Gym Recomp App

App móvil (React + Vite + TypeScript + Tailwind + Capacitor) para entrenamiento de fuerza, hipertrofia y recomposición corporal, con backend en Supabase e IA (Claude / Gemini).

## Estado

| Bloque | Contenido | Estado |
|---|---|---|
| 1 | Arquitectura, modelo de datos y SQL de Supabase (tablas, índices, RLS, RPCs, vistas, seed) | ✅ |
| 2 | Vite + Capacitor + GitHub Actions (APK) | Pendiente |
| 3 | Servicios core: IA con validación JSON, catálogo de ejercicios con caché, repositorios Supabase | Pendiente |
| 4 | Pantallas: onboarding, generador/editor, workout player, tracking, dashboard | Pendiente |
| 5 | Offline/resiliencia, errores, estados vacíos, monetización | Pendiente |

## Documentación

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): decisiones, estructura de carpetas, modelo de datos, seguridad y flujo de datos.
- [supabase/migrations](supabase/migrations): SQL completo, en orden de aplicación.
