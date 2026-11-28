import { describe, expect, it } from 'vitest';
import { micErrorMessage } from './mic-recorder';

describe('micErrorMessage', () => {
  it('explique chaque erreur du micro en clair', () => {
    expect(micErrorMessage({ name: 'NotAllowedError' })).toContain('Accès au micro refusé');
    expect(micErrorMessage({ name: 'NotFoundError' })).toBe('Aucun micro détecté sur cet appareil.');
    expect(micErrorMessage({ name: 'NotReadableError' })).toContain('déjà utilisé');
    expect(micErrorMessage(new TypeError('x'))).toContain('Impossible');
  });
});
