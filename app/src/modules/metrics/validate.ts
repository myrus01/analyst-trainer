/** Проверка структуры контента модуля «Метрики»: карточки, задачи на расчёт, деревья. */
import { exprVariables } from '../../lib/expr';
import { SCHEMA_TABLES } from '../../lib/sql/setup';
import type { QueryResult } from '../../lib/sql/types';
import { evaluateTree, isLeaf } from './tree';
import {
  CARD_GROUPS,
  type MetricCard,
  type MetricSolution,
  type MetricTask,
  type MetricTree,
} from './types';

const GROUPS = new Set<string>(CARD_GROUPS.map((g) => g.id));
const UNITS = new Set(['%', '₸', '$', '']);
const FORMATS = new Set(['int', 'money', 'pct', 'num']);
const RESERVED = new Set(['e', 'pi']);
const filled = (s: unknown) => typeof s === 'string' && s.trim().length > 0;
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

// ------------------------------------------------------------------ карточки

export function validateCard(c: Partial<MetricCard>): string[] {
  const errs: string[] = [];
  if (!c.id || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.id))
    errs.push('id: строчные буквы, цифры, дефис');
  for (const k of ['term', 'name', 'ru', 'formula', 'meaning', 'counter'] as const) {
    if (!filled(c[k])) errs.push(`нет ${k}`);
  }
  if (!c.group || !GROUPS.has(c.group)) errs.push(`group: ${[...GROUPS].join(' | ')}`);
  if (!finite(c.order)) errs.push('order: число');
  if (c.note !== undefined && !filled(c.note)) errs.push('note: пустая строка');
  if (c.related !== undefined && (!Array.isArray(c.related) || c.related.some((r) => !filled(r)))) {
    errs.push('related: массив id');
  }
  return errs;
}

export function validateDeck(cards: MetricCard[]): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  for (const c of cards) {
    for (const e of validateCard(c)) errs.push(`${c.id ?? '?'}: ${e}`);
    if (ids.has(c.id)) errs.push(`${c.id}: id повторяется`);
    ids.add(c.id);
  }
  for (const c of cards) {
    for (const r of c.related ?? []) {
      if (r === c.id) errs.push(`${c.id}: ссылается сама на себя`);
      else if (!ids.has(r)) errs.push(`${c.id}: related → нет карточки ${r}`);
    }
  }
  return errs;
}

// ------------------------------------------------------------------ задачи на расчёт

export function validateMetricTask(
  t: Partial<MetricTask>,
  opts: { draft?: boolean; cardIds?: Set<string> } = {},
): string[] {
  const errs: string[] = [];
  if (!t.id || !/^M\d{2,3}$/.test(t.id)) errs.push('id должен быть вида M01');
  if (!t.level || !['A', 'B', 'C'].includes(t.level)) errs.push('level: A | B | C');
  if (!filled(t.title)) errs.push('нет title');
  if (!filled(t.description)) errs.push('нет description');
  if (!t.source_company || !['kaspi', 'zimran', 'general'].includes(t.source_company)) {
    errs.push('source_company: kaspi | zimran | general');
  }
  if (!t.dataset || !['marketplace', 'subscriptions'].includes(t.dataset)) {
    errs.push('dataset: marketplace | subscriptions');
  }
  if (!Array.isArray(t.tables) || t.tables.length === 0) errs.push('нет tables');
  for (const name of t.tables ?? []) {
    const table = SCHEMA_TABLES.find((x) => x.name === name);
    if (!table) errs.push(`неизвестная таблица ${name}`);
    else if (t.dataset && table.dataset !== t.dataset)
      errs.push(`таблица ${name} не из ${t.dataset}`);
  }
  if (!Array.isArray(t.cards) || t.cards.length === 0) errs.push('cards: хотя бы одна карточка');
  for (const c of t.cards ?? []) {
    if (opts.cardIds && !opts.cardIds.has(c)) errs.push(`cards → нет карточки ${c}`);
  }
  if (!Array.isArray(t.answers) || t.answers.length === 0) errs.push('answers: хотя бы одно поле');
  const keys = new Set<string>();
  for (const f of t.answers ?? []) {
    if (!f.key || !/^[a-z][a-z0-9_]*$/.test(f.key)) errs.push(`answers: плохой key ${f.key}`);
    if (keys.has(f.key)) errs.push(`answers: key ${f.key} повторяется`);
    keys.add(f.key);
    if (!filled(f.label)) errs.push(`answers.${f.key}: нет label`);
    if (!UNITS.has(f.unit)) errs.push(`answers.${f.key}: unit — % | ₸ | $ | ""`);
    for (const k of ['tol', 'rel'] as const) {
      if (f[k] !== undefined && !(finite(f[k]) && f[k] >= 0)) {
        errs.push(`answers.${f.key}: ${k} ≥ 0`);
      }
    }
  }
  if (
    !Array.isArray(t.hints) ||
    t.hints.length < 2 ||
    t.hints.length > 3 ||
    !t.hints.every(filled)
  ) {
    errs.push('hints: 2–3 подсказки');
  }
  if (opts.draft) {
    if (!filled(t.solution?.sql) && !filled(t.solution_enc)) errs.push('нет solution.sql');
  } else {
    if (!filled(t.solution_enc)) errs.push('нет solution_enc — запусти npm run seal:metrics');
    if (t.solution !== undefined)
      errs.push('открытый solution в файле — запусти npm run seal:metrics');
  }
  return errs;
}

/** Ответы из результата эталонного запроса: одна строка, колонки — ключи полей. */
export function answersFromResult(task: MetricTask, res: QueryResult): Record<string, number> {
  if (res.rows.length !== 1) throw new Error(`эталон вернул ${res.rows.length} строк, нужна одна`);
  const out: Record<string, number> = {};
  for (const f of task.answers) {
    const i = res.columns.findIndex((c) => c.name === f.key);
    if (i < 0) throw new Error(`в результате нет колонки ${f.key}`);
    const v = res.rows[0][i];
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${f.key} = ${String(v)}`);
    out[f.key] = v;
  }
  return out;
}

export function validateSolution(task: MetricTask, sol: MetricSolution): string[] {
  const errs: string[] = [];
  if (!filled(sol.sql)) errs.push('пустой sql');
  const want = task.answers.map((f) => f.key).sort();
  const got = Object.keys(sol.answers ?? {}).sort();
  if (want.join() !== got.join()) errs.push(`ответы ${got.join(', ')} ≠ поля ${want.join(', ')}`);
  for (const f of task.answers) {
    const x = sol.answers?.[f.key];
    if (!finite(x)) errs.push(`${f.key}: не число`);
    else if (f.unit === '%' && Math.abs(x) > 1)
      errs.push(`${f.key}: доля вне [−1, 1] — проценты храним долями`);
  }
  return errs;
}

// ------------------------------------------------------------------ деревья

export function validateTree(t: MetricTree): string[] {
  const errs: string[] = [];
  if (!filled(t.id)) errs.push('нет id');
  if (!filled(t.title)) errs.push('нет title');
  if (!filled(t.description)) errs.push('нет description');
  if (!finite(t.order)) errs.push('order: число');
  const byId = new Map(t.nodes.map((n) => [n.id, n]));
  if (byId.size !== t.nodes.length) errs.push('id узлов повторяются');
  if (!byId.has(t.root)) errs.push(`нет корня ${t.root}`);
  for (const n of t.nodes) {
    const p = `${n.id}:`;
    if (!/^[a-z][a-z0-9_]*$/.test(n.id) || RESERVED.has(n.id)) errs.push(`${p} плохой id`);
    if (!filled(n.label)) errs.push(`${p} нет label`);
    if (!FORMATS.has(n.format)) errs.push(`${p} format — int | money | pct | num`);
    if (n.better !== undefined && n.better !== 'up' && n.better !== 'down') {
      errs.push(`${p} better — up | down`);
    }
    if (n.formula) {
      if (!Array.isArray(n.children) || n.children.length === 0) errs.push(`${p} нет children`);
      for (const c of n.children ?? []) if (!byId.has(c)) errs.push(`${p} нет узла ${c}`);
      try {
        const vars = exprVariables(n.formula);
        const extra = vars.filter((v) => !n.children?.includes(v));
        if (extra.length) errs.push(`${p} формула ссылается не на детей: ${extra.join(', ')}`);
        const unused = (n.children ?? []).filter((c) => !vars.includes(c));
        if (unused.length) errs.push(`${p} дети не входят в формулу: ${unused.join(', ')}`);
      } catch (e) {
        errs.push(`${p} формула: ${(e as Error).message}`);
      }
      if (!filled(n.display)) errs.push(`${p} нет display`);
    } else {
      if (!finite(n.value)) errs.push(`${p} у листа нет value`);
      if (!finite(n.min) || !finite(n.max) || n.min >= n.max) errs.push(`${p} min < max`);
      else if (finite(n.value) && (n.value < n.min || n.value > n.max)) {
        errs.push(`${p} value вне [min, max]`);
      }
      if (!finite(n.step) || n.step <= 0) errs.push(`${p} step > 0`);
    }
  }
  if (errs.length) return errs;
  // все узлы достижимы из корня, циклов нет
  const seen = new Set<string>();
  const walk = (id: string, path: string[]) => {
    if (path.includes(id)) {
      errs.push(`цикл: ${[...path, id].join(' → ')}`);
      return;
    }
    seen.add(id);
    for (const c of byId.get(id)?.children ?? []) walk(c, [...path, id]);
  };
  walk(t.root, []);
  for (const n of t.nodes) if (!seen.has(n.id)) errs.push(`${n.id}: не достижим из корня`);
  if (errs.length) return errs;
  const check = (label: string, values: Record<string, number>) => {
    try {
      const v = evaluateTree(t, values);
      for (const [k, x] of Object.entries(v)) {
        if (!Number.isFinite(x)) errs.push(`${label}: ${k} = ${x}`);
      }
    } catch (e) {
      errs.push(`${label}: ${(e as Error).message}`);
    }
  };
  check('база', {});
  for (const p of t.presets ?? []) {
    if (!filled(p.label)) errs.push('пресет без label');
    for (const [k, x] of Object.entries(p.values)) {
      const n = byId.get(k);
      if (!n || !isLeaf(n)) errs.push(`пресет «${p.label}»: ${k} — не лист`);
      else if (!finite(x) || x < (n.min as number) || x > (n.max as number)) {
        errs.push(`пресет «${p.label}»: ${k} = ${x} вне [min, max]`);
      }
    }
    check(`пресет «${p.label}»`, p.values);
  }
  return errs;
}
