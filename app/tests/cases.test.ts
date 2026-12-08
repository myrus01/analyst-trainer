/**
 * Кейсы: структура, рубрики и разборы (запечатаны), задания на данных — эталонный SQL
 * пересчитывается в DuckDB и сверяется с ответами; в файлах нет открытого текста разборов.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { NodeEngine } from '../scripts/node-engine';
import { CASES, loadCaseSolution } from '../src/modules/cases/content';
import { countMatches, genderedWords } from '../src/modules/cases/grading';
import { CASE_IDS } from '../src/modules/cases/ids';
import { CASE_SECTIONS, type CaseSolution } from '../src/modules/cases/types';
import {
  matchDataResult,
  openTexts,
  validateCase,
  validateCaseSolution,
} from '../src/modules/cases/validate';

const DIR = path.resolve(__dirname, '../src/content/cases');
const sols = new Map<string, CaseSolution>();
let engine: NodeEngine;

beforeAll(async () => {
  engine = await NodeEngine.create();
  for (const c of CASES) sols.set(c.id, await loadCaseSolution(c));
}, 120_000);

describe('набор кейсов', () => {
  it('12 кейсов: 6 Kaspi-like и 6 Zimran-like, id совпадают с файлами', () => {
    expect(CASES.length).toBe(12);
    expect(CASES.filter((c) => c.source_company === 'kaspi').length).toBe(6);
    expect(CASES.filter((c) => c.source_company === 'zimran').length).toBe(6);
    expect(CASE_IDS).toEqual(CASES.map((c) => c.id).sort());
    expect(new Set(CASES.map((c) => c.order)).size).toBe(CASES.length);
  });

  it('структура корректна, таймер 10–20 минут', () => {
    for (const c of CASES) {
      expect(validateCase(c), c.id).toEqual([]);
      expect(c.minutes).toBeGreaterThanOrEqual(10);
      expect(c.minutes).toBeLessThanOrEqual(20);
    }
  });

  it('кейсы на данных — K01, K03, Z04, Z06', () => {
    expect(CASES.filter((c) => c.kind === 'data').map((c) => c.id)).toEqual([
      'K01',
      'K03',
      'Z04',
      'Z06',
    ]);
  });

  it('в файлах нет открытых рубрик, разборов и эталонного SQL', () => {
    expect(readdirSync(DIR).filter((f) => f.endsWith('.json')).length).toBe(CASES.length);
    for (const c of CASES) {
      const raw = readFileSync(path.join(DIR, `${c.id}.json`), 'utf8');
      const sol = sols.get(c.id)!;
      expect(c.solution, c.id).toBeUndefined();
      expect(raw, c.id).not.toMatch(/"solution"\s*:/);
      // "type": "select" у полей формы — не SQL; ищем именно запрос
      expect(raw, c.id).not.toMatch(/\bSELECT\b[\s\S]*?\bFROM\b/);
      expect(raw, c.id).not.toMatch(/Эталон|Уточняющие вопросы/i);
      if (c.kind === 'data') expect(raw.includes(sol.data!.sql.slice(0, 60)), c.id).toBe(false);
      for (const r of sol.rubric) expect(raw.includes(r.slice(0, 40)), `${c.id}: ${r}`).toBe(false);
    }
  });

  it('тексты обращаются к пользователю без указания рода', () => {
    for (const c of CASES) {
      const sol = sols.get(c.id)!;
      const words = [...openTexts(c), ...sol.rubric, sol.reference].flatMap(genderedWords);
      expect(words, c.id).toEqual([]);
    }
  });
});

describe.each(CASES.map((c) => [c.id, c] as const))('%s', (_id, c) => {
  it('рубрика 8–10 пунктов, разбор по семи разделам формы', () => {
    const sol = sols.get(c.id)!;
    expect(validateCaseSolution(c, sol)).toEqual([]);
    expect(sol.rubric.length).toBeGreaterThanOrEqual(8);
    expect(sol.rubric.length).toBeLessThanOrEqual(10);
    let at = -1;
    for (const s of CASE_SECTIONS) {
      const i = sol.reference.indexOf(s.title);
      expect(i, s.title).toBeGreaterThan(at); // разделы идут по порядку
      at = i;
    }
  });

  it.runIf(c.kind === 'data')('эталонный SQL на данных даёт ответ задания', async () => {
    const data = sols.get(c.id)!.data!;
    const res = await engine.query(data.sql);
    expect(matchDataResult(c, res, data.answers)).toEqual([]);
    // ответ, введённый как в форме, засчитывается целиком
    expect(countMatches(c.fields!, data.answers, data.answers)).toBe(c.fields!.length);
  });
});
