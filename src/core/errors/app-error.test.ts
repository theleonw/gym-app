import { describe, expect, it } from 'vitest';
import { toAppError } from './app-error';

describe('toAppError', () => {
  it('mapea límites de plan', () => {
    const e = toAppError({ message: 'feature_limit_reached:saved_routines', code: 'P0001' });
    expect(e.code).toBe('feature_limit_reached');
    expect(e.feature).toBe('saved_routines');
    expect(e.userMessage).toContain('rutinas guardadas');
  });
  it('mapea errores de red como reintentables', () => {
    const e = toAppError(new TypeError('Failed to fetch'));
    expect(e.code).toBe('network');
    expect(e.retryable).toBe(true);
  });
  it('mapea credenciales inválidas', () => {
    expect(toAppError({ message: 'Invalid login credentials', status: 400 }).userMessage).toBe('Correo o contraseña incorrectos.');
  });
});
