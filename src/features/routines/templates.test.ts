import { describe, expect, it } from 'vitest';
import seed from '../../../supabase/migrations/20261129000500_catalog_seed.sql?raw';
import { ROUTINE_TEMPLATES } from './templates';

describe('plantillas', () => {
  it('solo usan ejercicios del catálogo base', () => {
    for (const t of ROUTINE_TEMPLATES) for (const d of t.days) for (const [slug] of d.rows) expect(seed, slug).toContain(`'${slug}'`);
  });
});
