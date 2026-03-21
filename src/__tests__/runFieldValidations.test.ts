import { describe, it, expect } from 'vitest';
import { runFieldValidations } from '../renderers/runFieldValidations';
import type { FieldConfiguration } from '../types/form';

describe('runFieldValidations', () => {
  it('required for text', () => {
    const field: FieldConfiguration = {
      id: '1',
      type: 'text',
      name: 'a',
      label: 'A',
      validations: [{ type: 'required', message: 'Req' }],
    };
    expect(runFieldValidations(field, '', {}, {})).toBe('Req');
    expect(runFieldValidations(field, 'x', {}, {})).toBe(null);
  });

  it('pattern', () => {
    const field: FieldConfiguration = {
      id: '1',
      type: 'text',
      name: 'a',
      label: 'A',
      validations: [{ type: 'pattern', value: '^[0-9]+$', message: 'Digits only' }],
    };
    expect(runFieldValidations(field, 'ab', {}, {})).toBe('Digits only');
    expect(runFieldValidations(field, '12', {}, {})).toBe(null);
  });
});
