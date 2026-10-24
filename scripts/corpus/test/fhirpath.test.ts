import { describe, expect, it } from 'vitest';
import { translateFhirPath } from '../fhirpath.js';

const scope = {
  pathOf: (linkId: string): string | null => {
    if (linkId === 'weight') return 'weight';
    if (linkId === 'height') return 'height';
    if (linkId === 'grade') return 'vitals.grade';
    return null;
  },
  typeOf: (linkId: string): string | null => {
    if (linkId === 'weight') return 'number';
    if (linkId === 'height') return 'number';
    if (linkId === 'grade') return 'enum';
    return null;
  },
  variableOf: (name: string): string | null => {
    if (name === 'weight') return 'weight';
    if (name === 'height') return 'height';
    return null;
  },
  variableTypeOf: (name: string): string | null => {
    if (name === 'weight') return 'number';
    if (name === 'height') return 'number';
    return null;
  },
};

function translate(source: string): string | null {
  return translateFhirPath(source, scope).expression;
}

describe('the FHIRPath subset the converter understands', () => {
  it('turns a question reference into the path of the question', () => {
    expect(translate("%resource.repeat(item).where(linkId='weight').answer.value")).toBe('weight');
  });

  it('reads the first answer of a question the same way', () => {
    expect(translate("%resource.repeat(item).where(linkId='weight').answer.first().value")).toBe(
      'weight',
    );
  });

  it('reads a question that sits below the root', () => {
    expect(translate("%resource.item.where(linkId='grade').answer.value")).toBe('vitals.grade');
  });

  it('turns the existence test into an emptiness test', () => {
    expect(translate("%resource.item.where(linkId='weight').answer.value.exists()")).toBe(
      '!isEmpty(weight)',
    );
  });

  it('turns the conditional into the statement-shaped form', () => {
    expect(
      translate("iif(%resource.item.where(linkId='weight').answer.value.exists(), 'Y', 'N')"),
    ).toBe('if (!isEmpty(weight)) "Y" else "N"');
  });

  it('turns an empty set into null', () => {
    expect(
      translate(
        "iif(%resource.repeat(item).where(linkId='weight').answer.first().value=true,'High',{})",
      ),
    ).toBe('if (weight == true) "High" else null');
  });

  it('turns the square into a multiplication and brackets it', () => {
    expect(translate('(%weight/((%height/100).power(2))).round(1)')).toBe(
      'round(weight / ((height / 100) * (height / 100)), 1)',
    );
  });

  it('resolves a variable', () => {
    expect(translate('%weight')).toBe('weight');
  });

  it('names the type of the expression it translated', () => {
    expect(translateFhirPath("%resource.item.where(linkId='weight').answer.value", scope).type).toBe(
      'number',
    );
    expect(
      translateFhirPath("%resource.item.where(linkId='weight').answer.value.exists()", scope).type,
    ).toBe('boolean');
    expect(translateFhirPath("iif(true, 'a', 'b')", scope).type).toBe('string');
  });
});

describe('what the translator refuses', () => {
  it('refuses a question it does not know', () => {
    const result = translateFhirPath("%resource.item.where(linkId='unknown').answer.value", scope);
    expect(result.expression).toBeNull();
    expect(result.reason).not.toBeNull();
  });

  it('refuses a lookup', () => {
    expect(translate("%lookup.descendants().where(linkId='x').answer.value")).toBeNull();
  });

  it('refuses a variable it cannot resolve', () => {
    expect(translate('%rxcui')).toBeNull();
  });

  it('refuses an expression it cannot read', () => {
    expect(translate('this is not an expression')).toBeNull();
  });

  it('refuses a filter on something other than linkId', () => {
    expect(translate("%resource.item.where(code='x').answer.value")).toBeNull();
  });
});
