import { HttpError, handler, json } from '../_shared/http.ts';
import { adminClient, requireUser, userClient } from '../_shared/supabase.ts';

const RETRY_AFTER_MS = 7 * 86_400_000;

interface Media {
  media_gif_url: string | null;
  media_image_url: string | null;
  thumbnail_url: string | null;
}

/**
 * Busca un recurso visual para un ejercicio y lo cachea en la tabla `exercises`.
 * Orden: ExerciseDB (GIF, requiere RAPIDAPI_KEY) → wger (imagen, API pública).
 * Si nada responde, guarda la marca de intento para no reintentar durante 7 días.
 */
Deno.serve(
  handler(async (req, body) => {
    const exerciseId = typeof body.exercise_id === 'string' ? body.exercise_id : '';
    if (!/^[0-9a-f-]{36}$/i.test(exerciseId)) throw new HttpError(400, 'invalid_request', 'exercise_id inválido');

    const sb = userClient(req);
    await requireUser(sb);
    const { data: ex, error } = await sb
      .from('exercises')
      .select('id, name_en, name_es, media_gif_url, media_image_url, thumbnail_url, media_cached_at, owner_id')
      .eq('id', exerciseId)
      .single();
    if (error || !ex) throw new HttpError(404, 'exercise_not_found', 'Ejercicio no encontrado');

    const current: Media = { media_gif_url: ex.media_gif_url, media_image_url: ex.media_image_url, thumbnail_url: ex.thumbnail_url };
    if (current.media_gif_url || current.media_image_url) return json(current);
    if (ex.media_cached_at && Date.now() - Date.parse(ex.media_cached_at) < RETRY_AFTER_MS) return json(current);

    const term = (ex.name_en ?? ex.name_es) as string;
    const found = (await fromExerciseDb(term)) ?? (await fromWger(term));
    const media: Media = found ?? current;

    // Solo se cachea en el catálogo global; los ejercicios propios no se tocan con service_role.
    if (ex.owner_id === null) {
      await adminClient()
        .from('exercises')
        .update({ ...media, media_cached_at: new Date().toISOString() })
        .eq('id', exerciseId);
    }
    return json(media);
  }),
);

async function fromExerciseDb(term: string): Promise<Media | null> {
  const key = Deno.env.get('RAPIDAPI_KEY');
  if (!key) return null;
  const host = Deno.env.get('RAPIDAPI_EXERCISEDB_HOST') ?? 'exercisedb.p.rapidapi.com';
  try {
    const res = await fetch(`https://${host}/exercises/name/${encodeURIComponent(term.toLowerCase())}?limit=1`, {
      headers: { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': host },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const list = (await res.json()) as { gifUrl?: string; imageUrl?: string }[];
    const first = list[0];
    if (!first?.gifUrl && !first?.imageUrl) return null;
    return { media_gif_url: first.gifUrl ?? null, media_image_url: first.imageUrl ?? null, thumbnail_url: first.imageUrl ?? first.gifUrl ?? null };
  } catch {
    return null;
  }
}

async function fromWger(term: string): Promise<Media | null> {
  const base = Deno.env.get('WGER_API_BASE') ?? 'https://wger.de/api/v2';
  const origin = new URL(base).origin;
  try {
    const res = await fetch(`${base}/exercise/search/?language=english&term=${encodeURIComponent(term)}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { suggestions?: { data?: { image?: string | null; image_thumbnail?: string | null } }[] };
    const hit = body.suggestions?.find((s) => s.data?.image);
    if (!hit?.data?.image) return null;
    const abs = (p: string | null | undefined) => (p ? (p.startsWith('http') ? p : `${origin}${p}`) : null);
    return { media_gif_url: null, media_image_url: abs(hit.data.image), thumbnail_url: abs(hit.data.image_thumbnail) ?? abs(hit.data.image) };
  } catch {
    return null;
  }
}
