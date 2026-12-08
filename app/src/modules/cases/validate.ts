/** Проверка структуры кейсов и их эталонов. */
import { SCHEMA_TABLES } from '../../lib/sql/setup';
import type { QueryResult } from '../../lib/sql/types';
import { daysApart, genderedWords, normalizeDate, normalizeMonth } from './grading';
import { CASE_SECTIONS, SECTION_KEYS, type Case, type CaseSolution } from './types';

const filled = (s: unknown) => typeof s === 'string' && s.trim().length > 0;
const DATASET_OF = { kaspi: 'marketplace', zimran: 'subscriptions' } as const;

/** Тексты, которые видит пользователь до отправки ответа. */
export function openTexts(c: Partial<Case>): string[] {
  return [
    c.title,
    c.summary,
    c.situation,
    c.data_task,
    ...Object.values(c.section_hints ?? {}),
    ...(c.fields ?? []).map((f) => f.label),
  ].filter((s): s is string => typeof s === 'string');
}

export function validateCase(c: Partial<Case>, opts: { draft?: boolean } = {}): string[] {
  const errs: string[] = [];
  if (!c.id || !/^[KZ]\d{2}$/.test(c.id)) errs.push('id должен быть вида K01 или Z01');
  if (typeof c.order !== 'number' || !Number.isFinite(c.order)) errs.push('order: число');
  for (const k of ['title', 'summary', 'situation'] as const) {
    if (!filled(c[k])) errs.push(`нет ${k}`);
  }
  if (c.source_company !== 'kaspi' && c.source_company !== 'zimran') {
    errs.push('source_company: kaspi | zimran');
  } else if (c.dataset !== DATASET_OF[c.source_company]) {
    errs.push(`dataset для ${c.source_company} — ${DATASET_OF[c.source_company]}`);
  }
  if (c.id && c.source_company && c.id[0] !== (c.source_company === 'kaspi' ? 'K' : 'Z')) {
    errs.push('id: K… — kaspi, Z… — zimran');
  }
  if (!Number.isInteger(c.minutes) || c.minutes! < 10 || c.minutes! > 20) {
    errs.push('minutes: целое от 10 до 20');
  }
  if (!Array.isArray(c.tables) || c.tables.length === 0) errs.push('нет tables');
  for (const name of c.tables ?? []) {
    const table = SCHEMA_TABLES.find((x) => x.name === name);
    if (!table) errs.push(`неизвестная таблица ${name}`);
    else if (c.dataset && table.dataset !== c.dataset)
      errs.push(`таблица ${name} не из ${c.dataset}`);
  }
  for (const [k, v] of Object.entries(c.section_hints ?? {})) {
    if (!SECTION_KEYS.includes(k as (typeof SECTION_KEYS)[number])) {
      errs.push(`section_hints: нет раздела ${k}`);
    }
    if (!filled(v)) errs.push(`section_hints.${k}: пусто`);
  }

  if (c.kind === 'data') {
    if (!filled(c.data_task)) errs.push('нет data_task');
    if (!Array.isArray(c.fields) || c.fields.length === 0) errs.push('fields: хотя бы одно поле');
    const keys = new Set<string>();
    for (const f of c.fields ?? []) {
      if (!f.key || !/^[a-z][a-z0-9_]*$/.test(f.key)) errs.push(`fields: плохой key ${f.key}`);
      if (keys.has(f.key)) errs.push(`fields: key ${f.key} повторяется`);
      keys.add(f.key);
      if (!filled(f.label)) errs.push(`fields.${f.key}: нет label`);
      if (!['select', 'date', 'month'].includes(f.type)) {
        errs.push(`fields.${f.key}: type — select | date | month`);
      }
      if (f.type === 'select') {
        const o = f.options ?? [];
        if (o.length < 2 || !o.every(filled) || new Set(o).size !== o.length) {
          errs.push(`fields.${f.key}: options — от двух разных значений`);
        }
      } else if (f.options !== undefined) errs.push(`fields.${f.key}: options только у select`);
      if (
        f.tol_days !== undefined &&
        (f.type !== 'date' || !Number.isInteger(f.tol_days) || f.tol_days < 0)
      ) {
        errs.push(`fields.${f.key}: tol_days — целое ≥ 0 и только у date`);
      }
    }
  } else if (c.kind === 'open') {
    if (c.data_task !== undefined || c.fields !== undefined) {
      errs.push('data_task и fields — только у kind = data');
    }
  } else errs.push('kind: data | open');

  const gendered = openTexts(c).flatMap(genderedWords);
  if (gendered.length) errs.push(`род в обращении: ${[...new Set(gendered)].join(', ')}`);

  if (opts.draft) {
    if (c.solution === undefined && !filled(c.solution_enc)) errs.push('нет solution');
  } else {
    if (!filled(c.solution_enc)) errs.push('нет solution_enc — запусти npm run seal:cases');
    if (c.solution !== undefined)
      errs.push('открытый solution в файле — запусти npm run seal:cases');
  }
  return errs;
}

export function validateCaseSolution(c: Case, sol: CaseSolution): string[] {
  const errs: string[] = [];
  const rubric = sol.rubric ?? [];
  if (!Array.isArray(rubric) || rubric.length < 8 || rubric.length > 10) {
    errs.push('rubric: 8–10 пунктов');
  }
  if (!rubric.every(filled)) errs.push('rubric: пустой пункт');
  if (new Set(rubric).size !== rubric.length) errs.push('rubric: пункты повторяются');
  if (!filled(sol.reference)) errs.push('нет reference');
  for (const s of CASE_SECTIONS) {
    if (!sol.reference?.includes(s.title)) errs.push(`reference: нет раздела «${s.title}»`);
  }
  const gendered = [...rubric, sol.reference ?? ''].flatMap(genderedWords);
  if (gendered.length) errs.push(`род в обращении: ${[...new Set(gendered)].join(', ')}`);

  if (c.kind === 'open') {
    if (sol.data !== undefined) errs.push('data — только у kind = data');
    return errs;
  }
  if (!sol.data) {
    errs.push('нет data');
    return errs;
  }
  if (!filled(sol.data.sql)) errs.push('data.sql: пусто');
  const want = (c.fields ?? []).map((f) => f.key).sort();
  const got = Object.keys(sol.data.answers ?? {}).sort();
  if (want.join() !== got.join()) errs.push(`ответы ${got.join(', ')} ≠ поля ${want.join(', ')}`);
  for (const f of c.fields ?? []) {
    const v = sol.data.answers?.[f.key];
    if (typeof v !== 'string') continue;
    if (f.type === 'select' && !f.options?.includes(v))
      errs.push(`${f.key}: ответа ${v} нет в options`);
    if (f.type === 'date' && normalizeDate(v) !== v) errs.push(`${f.key}: дата ГГГГ-ММ-ДД`);
    if (f.type === 'month' && normalizeMonth(v) !== v) errs.push(`${f.key}: месяц ГГГГ-ММ`);
  }
  return errs;
}

/** Сверка результата эталонного запроса с ответами автора: одна строка, колонки — ключи полей. */
export function matchDataResult(
  c: Case,
  res: QueryResult,
  answers: Record<string, string>,
): string[] {
  if (res.rows.length !== 1) return [`эталон вернул ${res.rows.length} строк, нужна одна`];
  const errs: string[] = [];
  for (const f of c.fields ?? []) {
    const i = res.columns.findIndex((col) => col.name === f.key);
    if (i < 0) {
      errs.push(`в результате нет колонки ${f.key}`);
      continue;
    }
    const got = String(res.rows[0][i] ?? '');
    const want = answers[f.key];
    if (f.type === 'date') {
      const d = normalizeDate(got.slice(0, 10));
      if (!d || daysApart(d, want) > (f.tol_days ?? 0)) {
        errs.push(`${f.key}: запрос дал ${got}, ответ ${want} ± ${f.tol_days ?? 0} дн.`);
      }
    } else if (f.type === 'month') {
      if (normalizeMonth(got.slice(0, 7)) !== want)
        errs.push(`${f.key}: запрос дал ${got}, ответ ${want}`);
    } else if (got !== want) errs.push(`${f.key}: запрос дал ${got}, ответ ${want}`);
  }
  return errs;
}
