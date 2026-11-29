import { describe, expect, it } from 'vitest';
import { platesFor } from './plates';

describe('platesFor', () => {
  it('reparte los discos por lado', () => {
    expect(platesFor(100).perSide).toEqual([25, 15]);
    expect(platesFor(62.5).perSide).toEqual([20, 1.25]);
  });
  it('avisa lo que no se puede cargar', () => {
    const r = platesFor(61);
    expect(r.achieved).toBe(60);
    expect(r.remainder).toBe(1);
  });
  it('solo barra', () => {
    expect(platesFor(20).perSide).toEqual([]);
  });
});
