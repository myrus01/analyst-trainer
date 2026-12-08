import { describe, expect, it } from 'vitest';
import { evalExpr, exprVariables, parseUserNumber, roundTo } from './expr';

describe('вычислитель выражений', () => {
  it('приоритеты и ассоциативность', () => {
    expect(evalExpr('1 + 2 * 3')).toBe(7);
    expect(evalExpr('(1 + 2) * 3')).toBe(9);
    expect(evalExpr('2 ^ 3 ^ 2')).toBe(512);
    expect(evalExpr('-2 ^ 2')).toBe(-4);
    expect(evalExpr('2 ^ -1')).toBe(0.5);
    expect(evalExpr('10 - 4 - 3')).toBe(3);
    expect(evalExpr('12 / 3 / 2')).toBe(2);
  });

  it('переменные, функции, условия', () => {
    const env = { p: 0.1, n: 5, k: 2 };
    expect(evalExpr('1 - (1 - p)^n', env)).toBeCloseTo(0.40951, 10);
    expect(evalExpr('comb(n, k)', env)).toBe(10);
    expect(evalExpr('normCdf(0)')).toBe(0.5);
    expect(evalExpr('n > 3 ? 1 : 2', env)).toBe(1);
    expect(evalExpr('n > 3 && k > 3', env)).toBe(0);
    expect(evalExpr('!(k == 2)', env)).toBe(0);
    expect(evalExpr('round(2.345, 2)')).toBe(2.35);
    expect(evalExpr('harm(3)')).toBeCloseTo(11 / 6, 12);
    expect(evalExpr('pi')).toBe(Math.PI);
  });

  it('ошибки понятны', () => {
    expect(() => evalExpr('x + 1')).toThrow('Неизвестная переменная x');
    expect(() => evalExpr('foo(1)')).toThrow('Неизвестная функция foo');
    expect(() => evalExpr('(1 + 2')).toThrow('Ожидалось «)»');
    expect(() => evalExpr('1 +')).toThrow('оборвалось');
    expect(() => evalExpr('1 $ 2')).toThrow('Непонятный символ');
  });

  it('список переменных выражения', () => {
    expect(exprVariables('a * comb(n, k) + pi').sort()).toEqual(['a', 'k', 'n']);
  });

  it('округление без двоичных артефактов', () => {
    expect(roundTo(1.005, 2)).toBe(1.01);
    expect(roundTo(-1.005, 2)).toBe(-1.01);
    expect(roundTo(1234.5)).toBe(1235);
  });
});

describe('ввод числа пользователем', () => {
  const v = (s: string) => {
    const r = parseUserNumber(s);
    return r.ok ? r.value : r.error;
  };
  it('разные записи одного числа', () => {
    expect(v('0.25')).toBe(0.25);
    expect(v('0,25')).toBe(0.25);
    expect(v(' 25% ')).toBe(0.25);
    expect(v('25 %')).toBe(0.25);
    expect(v('1/4')).toBe(0.25);
    expect(v('1 − 0.75')).toBe(0.25);
    expect(v('12 500')).toBe(12500);
    expect(v('1 234 567,5')).toBe(1234567.5);
    expect(v('2.5e-3')).toBe(0.0025);
    expect(v('-0,1')).toBe(-0.1);
  });
  it('отклоняет мусор и функции', () => {
    expect(v('')).toBe('Введи число');
    expect(v('abc')).toMatch('только число');
    expect(v('sqrt(4)')).toMatch('только число');
    expect(v('1/0')).toBe('Получилось не число');
    expect(v('1 2')).toBe('Не получилось разобрать число');
  });
  it('помнит, что был знак процента', () => {
    const r = parseUserNumber('12,5%');
    expect(r.ok && r.percent).toBe(true);
  });
});
