import { describe, expect, it } from 'vitest';
import { columnPrecisions, compareResults, decimalsOf } from './compare';
import type { Cell, QueryResult } from './types';

const res = (rows: Cell[][], names?: string[]): QueryResult => ({
  columns: (names ?? (rows[0] ?? ['a']).map((_, i) => `c${i}`)).map((name) => ({
    name,
    type: 'x',
  })),
  rows,
  elapsedMs: 0,
});

describe('decimalsOf / columnPrecisions', () => {
  it('считает знаки после запятой', () => {
    expect(decimalsOf(12)).toBe(0);
    expect(decimalsOf(12.5)).toBe(1);
    expect(decimalsOf(0.1234)).toBe(4);
    expect(decimalsOf(1 / 3)).toBe(Infinity);
  });
  it('берёт максимум по колонке', () => {
    expect(
      columnPrecisions(
        [
          [1.5, 'a'],
          [2.25, 'b'],
        ],
        2,
      ),
    ).toEqual([2, 0]);
  });
});

describe('compareResults', () => {
  it('игнорирует имена колонок', () => {
    expect(
      compareResults(res([[1, 'x']], ['n', 's']), res([[1, 'x']], ['cnt', 'name']), false).ok,
    ).toBe(true);
  });

  it('порядок строк не важен без ORDER BY', () => {
    const ref = res([
      [1, 'a'],
      [2, 'b'],
      [3, 'c'],
    ]);
    const user = res([
      [3, 'c'],
      [1, 'a'],
      [2, 'b'],
    ]);
    expect(compareResults(user, ref, false).ok).toBe(true);
  });

  it('порядок важен, если задача требует ORDER BY', () => {
    const ref = res([
      [1, 'a'],
      [2, 'b'],
    ]);
    const out = compareResults(
      res([
        [2, 'b'],
        [1, 'a'],
      ]),
      ref,
      true,
    );
    expect(out.ok).toBe(false);
    expect(out.code).toBe('order');
  });

  it('проверяет число колонок и строк', () => {
    const ref = res([
      [1, 'a'],
      [2, 'b'],
    ]);
    expect(compareResults(res([[1], [2]]), ref, false).code).toBe('columns');
    const rows = compareResults(res([[1, 'a']]), ref, false);
    expect(rows.code).toBe('rows');
    expect(rows.missingCount).toBe(1);
  });

  it('сравнивает числа с допуском 1e-6', () => {
    // неокруглённый эталон: допуск 1e-6
    const ref = res([[1 / 3]]);
    expect(compareResults(res([[0.3333334]]), ref, false).ok).toBe(true);
    expect(compareResults(res([[0.33334]]), ref, false).ok).toBe(false);
    // эталон 0.1 + 0.2 = 0.30000000000000004 считается округлённым до 1 знака
    expect(compareResults(res([[0.3]]), res([[0.1 + 0.2]]), false).ok).toBe(true);
  });

  it('для больших чисел допуск относительный', () => {
    const ref = res([[123456789.123456]]);
    expect(compareResults(res([[123456789.12346]]), ref, false).ok).toBe(true);
  });

  it('целые сравниваются точно', () => {
    expect(compareResults(res([[1234567]]), res([[1234568]]), false).ok).toBe(false);
  });

  it('принимает неокруглённое значение, если эталон округлён', () => {
    const ref = res([[12.35], [7.1]]);
    expect(compareResults(res([[12.3549], [7.1]]), ref, false).ok).toBe(true);
    expect(compareResults(res([[12.36], [7.1]]), ref, false).ok).toBe(false);
  });

  it('подсвечивает неверные строки и замечает почти совпадения', () => {
    const ref = res([
      [1, 10.5],
      [2, 20.25],
      [3, 30.75],
    ]);
    const out = compareResults(
      res([
        [1, 10.5],
        [2, 20.3],
        [3, 30.75],
      ]),
      ref,
      false,
    );
    expect(out.ok).toBe(false);
    expect(out.wrongUserRows).toEqual([1]);
    expect(out.nearMiss).toBe(true);
  });

  it('учитывает дубликаты строк (мультимножество)', () => {
    const ref = res([[1], [1], [2]]);
    expect(compareResults(res([[1], [2], [2]]), ref, false).ok).toBe(false);
    expect(compareResults(res([[2], [1], [1]]), ref, false).ok).toBe(true);
  });

  it('NULL равен только NULL', () => {
    expect(compareResults(res([[null, 'a']]), res([[null, 'a']]), false).ok).toBe(true);
    expect(compareResults(res([[0, 'a']]), res([[null, 'a']]), false).ok).toBe(false);
  });

  it('boolean и 1/0 считаются одинаковыми', () => {
    expect(compareResults(res([[1, 'x']]), res([[true, 'x']]), false).ok).toBe(true);
    expect(compareResults(res([[0, 'x']]), res([[true, 'x']]), false).ok).toBe(false);
  });

  it('строки сравниваются точно', () => {
    expect(compareResults(res([['Almaty']]), res([['almaty']]), false).ok).toBe(false);
  });

  it('пустой результат совпадает с пустым эталоном той же ширины', () => {
    const ref: QueryResult = { columns: [{ name: 'a', type: 'x' }], rows: [], elapsedMs: 0 };
    expect(compareResults({ ...ref }, ref, true).ok).toBe(true);
  });
});
