import { describe, expect, it } from 'vitest';
import { splitStatements } from './split';

describe('splitStatements', () => {
  it('делит по точке с запятой', () => {
    expect(splitStatements('SELECT 1; SELECT 2;')).toEqual(['SELECT 1', 'SELECT 2']);
  });
  it('не режет строки, идентификаторы и комментарии', () => {
    const sql = 'SELECT \'a;b\' AS "x;y" -- c;d\n; /* e;f */ SELECT 2';
    expect(splitStatements(sql)).toEqual(['SELECT \'a;b\' AS "x;y" -- c;d', '/* e;f */ SELECT 2']);
  });
  it('выбрасывает пустые операторы и одни комментарии', () => {
    expect(splitStatements(';;  -- только комментарий\n')).toEqual([]);
  });
  it('понимает экранированные кавычки', () => {
    expect(splitStatements("SELECT 'it''s; ok'; SELECT 1")).toEqual([
      "SELECT 'it''s; ok'",
      'SELECT 1',
    ]);
  });
});
