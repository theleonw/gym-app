export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** Envuelve un handler: CORS, método, JSON del body y errores normalizados `{ error, message }`. */
export function handler(fn: (req: Request, body: Record<string, unknown>) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json({ error: 'method_not_allowed', message: 'Usa POST' }, 405);
    let body: Record<string, unknown> = {};
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return json({ error: 'invalid_json', message: 'El cuerpo debe ser JSON' }, 400);
    }
    try {
      return await fn(req, body);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.code, message: err.message }, err.status);
      const msg = err instanceof Error ? err.message : String(err);
      const feature = /feature_(limit_reached|disabled):[a-z_]+/.exec(msg);
      if (feature) return json({ error: feature[0], message: msg }, 402);
      console.error('[edge] unhandled', err);
      return json({ error: 'internal', message: 'Error interno. Intenta de nuevo.' }, 500);
    }
  };
}
