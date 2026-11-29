// Tipos mínimos de Deno para typecheckear las Edge Functions con tsc en CI (Deno los provee en runtime).
declare namespace Deno {
  export const env: { get(key: string): string | undefined };
  export function serve(handler: (req: Request) => Response | Promise<Response>): unknown;
}
