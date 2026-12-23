import { parseAmount } from './parseAmount';

describe('parseAmount', () => {
  test.each<[string, number | '']>([
    ['2800', 2800],
    ['99.90', 99.9],
    ['99,90', 99.9],
    ['.5', 0.5],
    [',5', 0.5],
    ['0,125', 0.125],
    ["1'000", 1000],
    ['1’000', 1000],
    ['1 000', 1000],
    ["12'345'678.90", 12345678.9],
    ["1'234,50", 1234.5],
    [' 27.00 ', 27]
  ])('should read "%s" as %s', (text, amount) => {
    expect(parseAmount(text)).toBe(amount);
  });

  test('should read a comma before three digits as a thousands separator', () => {
    expect(parseAmount('1,000')).toBe(1000);
    expect(parseAmount('2,500.50')).toBe(2500.5);
    expect(parseAmount('1,234,567')).toBe(1234567);
    expect(parseAmount('1,00')).toBe(1);
  });

  test('should read numbers that are not complete yet', () => {
    expect(parseAmount('99.')).toBe(99);
    expect(parseAmount('99,')).toBe(99);
    expect(parseAmount("1'")).toBe(1);
  });

  test('should read exponents as the real number', () => {
    expect(parseAmount('1e4')).toBe(10000);
    expect(parseAmount('2.5E3')).toBe(2500);
    expect(parseAmount('5e-1')).toBe(0.5);
  });

  test('should count negative numbers as zero', () => {
    ['-5', '-0.5', '-1e4', "-1'000", '-0'].forEach(text => expect(parseAmount(text)).toBe(0));
  });

  test.each(['', ' ', '-', '.', ',', '1e', 'e4', 'abc', '12abc', 'CHF 20', '1.000,50', '1,2,3', '1..2', '1-2', '0x10', 'Infinity', '1e999'])(
    'should not read "%s" as a number',
    text => expect(parseAmount(text)).toBe('')
  );
});
