import { describe, expect, it } from 'vitest';
import { Decimal, DecimalError } from '../src/index.js';

const D = (text: string): Decimal => Decimal.fromString(text);

describe('Decimal.fromString', () => {
  it('parses sign, digits and fraction', () => {
    expect(D('1.5').coefficient).toBe(15n);
    expect(D('1.5').exponent).toBe(-1);
    expect(D('-1.5').coefficient).toBe(-15n);
    expect(D('42').coefficient).toBe(42n);
  });

  it('parses an exponent', () => {
    expect(D('1.5E+3').coefficient).toBe(15n);
    expect(D('1.5E+3').exponent).toBe(2);
    expect(D('1e-3').coefficient).toBe(1n);
    expect(D('1e-3').exponent).toBe(-3);
  });

  it('accepts underscore separators between digits', () => {
    expect(D('1_000.5').coefficient).toBe(10005n);
    expect(D('1_000.5').exponent).toBe(-1);
    expect(D('1e1_0').exponent).toBe(10);
  });

  it('normalises trailing zeros', () => {
    expect(D('1.50').coefficient).toBe(15n);
    expect(D('1.50').exponent).toBe(-1);
    expect(D('1500').coefficient).toBe(15n);
    expect(D('1500').exponent).toBe(2);
  });

  it('represents zero as coefficient 0n and exponent 0', () => {
    expect(D('0').coefficient).toBe(0n);
    expect(D('0').exponent).toBe(0);
    expect(D('-0.000').coefficient).toBe(0n);
    expect(D('-0.000').exponent).toBe(0);
    expect(D('-0.000').isNegative()).toBe(false);
  });

  it('rejects malformed input', () => {
    const malformed = [
      '',
      ' ',
      'abc',
      '1.2.3',
      '--1',
      '+-1',
      '1e',
      '1e+',
      '1e1e1',
      '0x10',
      'NaN',
      'Infinity',
      '1 2',
      '1_',
      '_1',
      '1__0',
      '1_0_',
      '.5',
      '5.',
      '1.2e',
      'e5',
    ];
    for (const text of malformed) {
      expect(() => D(text), text).toThrow(DecimalError);
    }
  });

  it('rejects more than 34 significant digits', () => {
    expect(() => D('1'.repeat(35))).toThrow(DecimalError);
    expect(() => D('1.2345678901234567890123456789012345')).toThrow(DecimalError);
    expect(() => D('1.234567890123456789012345678901234')).not.toThrow();
    expect(() => D('0.' + '0'.repeat(33) + '1')).not.toThrow();
  });

  it('rejects values outside the exponent range', () => {
    expect(() => D('1e6145')).toThrow(DecimalError);
    expect(() => D('1e-6144')).toThrow(DecimalError);
    expect(() => D('1e6144')).not.toThrow();
    expect(() => D('1e-6143')).not.toThrow();
  });
});

describe('decimal arithmetic', () => {
  it('adds 0.1 + 0.2 to exactly 0.3', () => {
    const sum = D('0.1').add(D('0.2'));
    expect(sum.equals(D('0.3'))).toBe(true);
    expect(sum.toString()).toBe('0.3');
  });

  it('subtracts exactly', () => {
    expect(D('0.3').sub(D('0.1')).equals(D('0.2'))).toBe(true);
    expect(D('1.5').sub(D('2.25')).toString()).toBe('-0.75');
    expect(D('1').sub(D('1')).isZero()).toBe(true);
  });

  it('multiplies exactly', () => {
    expect(D('0.1').mul(D('0.2')).toString()).toBe('0.02');
    expect(D('2.5').mul(D('4')).toString()).toBe('10');
    expect(D('-1.5').mul(D('2')).toString()).toBe('-3');
  });

  it('divides exactly', () => {
    expect(D('7').div(D('2')).toString()).toBe('3.5');
    expect(D('10').div(D('4')).toString()).toBe('2.5');
    expect(D('1').div(D('8')).toString()).toBe('0.125');
    expect(D('100').div(D('10')).toString()).toBe('10');
  });

  it('rounds 1 / 3 to 34 significant digits', () => {
    const third = D('1').div(D('3'));
    expect(third.toString()).toBe(`0.${'3'.repeat(34)}`);
    expect(third.coefficient.toString().length).toBe(34);
    expect(third.exponent).toBe(-34);
  });

  it('divides by a negative divisor', () => {
    expect(D('1').div(D('-8')).toString()).toBe('-0.125');
  });

  it('negates and takes the absolute value', () => {
    expect(D('1.5').neg().toString()).toBe('-1.5');
    expect(D('-1.5').abs().toString()).toBe('1.5');
    expect(D('0').neg().isZero()).toBe(true);
    expect(D('0').neg().isNegative()).toBe(false);
  });

  it('refuses to divide by zero', () => {
    expect(() => D('1').div(D('0'))).toThrow(DecimalError);
    expect(() => D('1').div(Decimal.ZERO)).toThrow(DecimalError);
  });
});

describe('round-half-even', () => {
  it('rounds an exact tie down to an even digit', () => {
    const product = D('5').mul(D(`4${'0'.repeat(32)}1`));
    expect(product.toString()).toBe('2E+34');
    expect(product.equals(D('2e34'))).toBe(true);
  });

  it('rounds an exact tie up to an even digit', () => {
    const product = D('5').mul(D(`2${'0'.repeat(32)}3`));
    expect(product.toString()).toBe('1.000000000000000000000000000000002E+34');
    expect(product.equals(D('10000000000000000000000000000000020'))).toBe(true);
  });

  it('rounds a division tie down to an even digit', () => {
    const quotient = D('1').div(D(String(2n ** 50n)));
    expect(quotient.toString()).toBe('8.881784197001252323389053344726562E-16');
  });

  it('rounds a division tie up to an even digit', () => {
    const quotient = D('3').div(D(String(2n ** 49n)));
    expect(quotient.toString()).toBe('5.329070518200751394033432006835938E-15');
  });
});

describe('range', () => {
  it('reports overflow', () => {
    expect(() => D('1e6144').mul(D('10'))).toThrow(DecimalError);
    expect(() => D('9e6143').mul(D('10')).mul(D('10'))).toThrow(DecimalError);
  });

  it('reports underflow', () => {
    expect(() => D('1e-6143').div(D('10'))).toThrow(DecimalError);
  });

  it('keeps the boundary values representable', () => {
    expect(() => D('1e6144')).not.toThrow();
    expect(() => D('1e-6143')).not.toThrow();
  });
});

describe('comparison', () => {
  it('compares numeric value, not representation', () => {
    expect(D('2.0').equals(D('2'))).toBe(true);
    expect(D('2.0').compare(D('2'))).toBe(0);
    expect(D('2').compare(D('3'))).toBe(-1);
    expect(D('3').compare(D('2'))).toBe(1);
    expect(D('-1').compare(D('1'))).toBe(-1);
    expect(D('-3').compare(D('-2'))).toBe(-1);
    expect(D('0').compare(D('-0.0'))).toBe(0);
  });

  it('compares values across the exponent range', () => {
    expect(D('1e20').compare(D('1e21'))).toBe(-1);
    expect(D('1e-20').compare(D('1e-21'))).toBe(1);
  });
});

describe('conversion', () => {
  it('renders the canonical decimal form', () => {
    expect(D('0.3').toString()).toBe('0.3');
    expect(D('1500').toString()).toBe('1500');
    expect(D('1.5E+3').toString()).toBe('1500');
    expect(D('0.001').toString()).toBe('0.001');
    expect(D('1e-7').toString()).toBe('1E-7');
    expect(D('1e21').toString()).toBe('1E+21');
    expect(D('-1.25').toString()).toBe('-1.25');
    expect(Decimal.ZERO.toString()).toBe('0');
  });

  it('restores the zeros the significant digits dropped (Spec-5.32)', () => {
    expect(D('100').toString()).toBe('100');
    expect(D('1.50').toString()).toBe('1.5');
    expect(D('0.00100').toString()).toBe('0.001');
    expect(D('2.5').mul(D('2')).toString()).toBe('5');
    expect(D('1.005').mul(D('100')).toString()).toBe('100.5');
  });

  it('writes an integer without a fractional part (Spec-5.32)', () => {
    expect(D('36').toString()).toBe('36');
    expect(D('-36').toString()).toBe('-36');
    expect(D('0').toString()).toBe('0');
    expect(D('10000000000000000000000').toString()).toBe('1E+22');
  });

  it('round-trips through the canonical form', () => {
    const values = [
      '0',
      '0.3',
      '1500',
      '-1.25',
      '1e-7',
      '1e21',
      '0.000001',
      '12345678901234567890123456789012',
    ];
    for (const text of values) {
      const value = D(text);
      expect(D(value.toString()).equals(value), text).toBe(true);
    }
  });

  it('renders the scientific form', () => {
    expect(D('1.5E+3').toExponentString()).toBe('1.5E+3');
    expect(D('-1.5E+3').toExponentString()).toBe('-1.5E+3');
    expect(D('0.125').toExponentString()).toBe('1.25E-1');
    expect(D('1e21').toExponentString()).toBe('1E+21');
    expect(Decimal.ZERO.toExponentString()).toBe('0E+0');
  });

  it('converts to a double lossily', () => {
    expect(D('0.5').toNumber()).toBe(0.5);
    expect(D('0.1').add(D('0.2')).toNumber()).toBe(0.3);
    expect(D('1').div(D('3')).toNumber()).toBeCloseTo(1 / 3, 16);
  });

  it('converts an integer to a bigint', () => {
    expect(D('42').toBigInt()).toBe(42n);
    expect(D('-42').toBigInt()).toBe(-42n);
    expect(D('1.5').isInteger()).toBe(false);
    expect(() => D('1.5').toBigInt()).toThrow(DecimalError);
    expect(D('2.0').isInteger()).toBe(true);
  });

  it('detects integers outside the signed 64-bit range', () => {
    expect(D(String(2n ** 63n - 1n)).fitsInt64()).toBe(true);
    expect(D(String(2n ** 63n)).fitsInt64()).toBe(false);
    expect(D(String(-(2n ** 63n))).fitsInt64()).toBe(true);
    expect(D(String(-(2n ** 63n) - 1n)).fitsInt64()).toBe(false);
    expect(D('1.5').fitsInt64()).toBe(false);
  });

  it('converts a double to its exact decimal expansion', () => {
    expect(Decimal.fromNumber(0.5).toString()).toBe('0.5');
    expect(Decimal.fromNumber(0.1).toString()).toBe('0.1000000000000000055511151231257827');
    expect(Decimal.fromNumber(0).isZero()).toBe(true);
    expect(() => Decimal.fromNumber(Number.NaN)).toThrow(DecimalError);
    expect(() => Decimal.fromNumber(Number.POSITIVE_INFINITY)).toThrow(DecimalError);
  });

  it('reports zero, sign and finiteness', () => {
    expect(Decimal.ZERO.isZero()).toBe(true);
    expect(Decimal.ONE.isZero()).toBe(false);
    expect(D('-1').isNegative()).toBe(true);
    expect(D('1').isNegative()).toBe(false);
    expect(D('1').isFinite()).toBe(true);
  });
});

describe('Decimal.fromParts', () => {
  it('normalises trailing zeros', () => {
    expect(Decimal.fromParts(1500n, 0).coefficient).toBe(15n);
    expect(Decimal.fromParts(1500n, 0).exponent).toBe(2);
    expect(Decimal.fromParts(0n, 3).isZero()).toBe(true);
  });

  it('rounds to 34 significant digits, half to even', () => {
    const tie = Decimal.fromParts(12345678901234567890123456789012345n, 0);
    expect(tie.toString()).toBe('1.234567890123456789012345678901234E+34');
    const up = Decimal.fromParts(12345678901234567890123456789012355n, 0);
    expect(up.toString()).toBe('1.234567890123456789012345678901236E+34');
  });

  it('refuses a value outside the exponent range', () => {
    expect(() => Decimal.fromParts(1n, 6145)).toThrow(DecimalError);
    expect(() => Decimal.fromParts(1n, -6144)).toThrow(DecimalError);
    expect(() => Decimal.fromParts(1n, 6144)).not.toThrow();
  });
});

describe('rounding to a place', () => {
  it('floors toward minus infinity', () => {
    expect(D('2.5').floor().toString()).toBe('2');
    expect(D('-2.5').floor().toString()).toBe('-3');
    expect(D('-0.5').floor().toString()).toBe('-1');
    expect(D('2').floor().toString()).toBe('2');
    expect(D('1e-7').floor().toString()).toBe('0');
  });

  it('ceils toward plus infinity', () => {
    expect(D('2.5').ceil().toString()).toBe('3');
    expect(D('-2.5').ceil().toString()).toBe('-2');
    expect(D('-0.5').ceil().toString()).toBe('0');
    expect(D('2').ceil().toString()).toBe('2');
  });

  it('truncates toward zero', () => {
    expect(D('2.5').truncate().toString()).toBe('2');
    expect(D('-2.5').truncate().toString()).toBe('-2');
    expect(D('-0.5').truncate().toString()).toBe('0');
    expect(D('2').truncate().toString()).toBe('2');
  });

  it('rounds half away from zero by default', () => {
    expect(D('2.5').round(0, 'half_up').toString()).toBe('3');
    expect(D('-2.5').round(0, 'half_up').toString()).toBe('-3');
    expect(D('1.005').round(2, 'half_up').toString()).toBe('1.01');
    expect(D('2.4').round(0, 'half_up').toString()).toBe('2');
  });

  it('rounds a tie to the even last digit', () => {
    expect(D('2.5').round(0, 'half_even').toString()).toBe('2');
    expect(D('3.5').round(0, 'half_even').toString()).toBe('4');
    expect(D('-2.5').round(0, 'half_even').toString()).toBe('-2');
    expect(D('-3.5').round(0, 'half_even').toString()).toBe('-4');
  });

  it('rounds to tens and hundreds', () => {
    expect(D('1234').round(-1, 'half_up').toString()).toBe('1230');
    expect(D('1255').round(-1, 'half_up').toString()).toBe('1260');
    expect(D('1250').round(-1, 'half_up').toString()).toBe('1250');
    expect(D('1234').round(-2, 'half_up').toString()).toBe('1200');
    expect(D('1250').round(-2, 'half_even').toString()).toBe('1200');
  });

  it('rounds a value with a large exponent', () => {
    expect(D('1e20').round(0, 'half_up').toString()).toBe('100000000000000000000');
    expect(D('1.5e-30').round(30, 'half_up').toString()).toBe('2E-30');
    expect(D('1e-7').round(7, 'half_up').toString()).toBe('1E-7');
  });

  it('refuses a fractional number of places', () => {
    expect(() => D('1.5').round(1.5, 'half_up')).toThrow(DecimalError);
  });
});

describe('the truncated remainder', () => {
  it('subtracts the truncated quotient', () => {
    expect(D('7').modTrunc(D('3')).toString()).toBe('1');
    expect(D('5.5').modTrunc(D('2')).toString()).toBe('1.5');
    expect(D('-7').modTrunc(D('3')).toString()).toBe('-1');
    expect(D('7').modTrunc(D('-3')).toString()).toBe('1');
    expect(D('-7').modTrunc(D('-3')).toString()).toBe('-1');
  });

  it('is exact for values a double cannot hold', () => {
    expect(D('0.3').modTrunc(D('0.1')).toString()).toBe('0');
    expect(D('10.00000005').modTrunc(D('0.0000001')).toString()).toBe('5E-8');
  });

  it('refuses a zero divisor', () => {
    expect(() => D('1').modTrunc(Decimal.ZERO)).toThrow(DecimalError);
  });
});

describe('integer powers', () => {
  it('raises to an integer exponent', () => {
    expect(D('2').pow(D('10')).toString()).toBe('1024');
    expect(D('1.5').pow(D('2')).toString()).toBe('2.25');
    expect(D('-2').pow(D('3')).toString()).toBe('-8');
    expect(D('2').pow(D('0')).toString()).toBe('1');
    expect(D('2').pow(D('-2')).toString()).toBe('0.25');
  });

  it('refuses a fractional exponent', () => {
    expect(() => D('2').pow(D('0.5'))).toThrow(DecimalError);
  });

  it('reports an out-of-range result', () => {
    expect(() => D('10').pow(D('6144'))).toThrow(DecimalError);
    expect(() => D('10').pow(D('-6144'))).toThrow(DecimalError);
  });
});
