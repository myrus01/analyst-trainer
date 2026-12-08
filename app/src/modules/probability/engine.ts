/** Генератор вариантов задач по вероятности, подстановка чисел в текст и проверка ответов. */
import {
  evalExpr,
  exprVariables,
  parseExpr,
  parseUserNumber,
  roundTo,
  type Env,
} from '../../lib/expr';
import { mulberry32, type Rng } from '../../lib/stats/random';
import type { Level } from '../sql/types';
import {
  PROB_POINTS,
  PROB_TOPICS,
  type AnswerField,
  type ProbSolution,
  type ProbTemplate,
} from './types';

// ------------------------------------------------------------------ варианты

export interface Variant {
  seed: number;
  params: Record<string, number>;
  /** Для задач с выбором: индексы вариантов пула в порядке показа. */
  options?: number[];
}

const decimalsOf = (step: number) => {
  const s = String(step);
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
};

function sampleParams(tpl: ProbTemplate, rng: Rng): Record<string, number> {
  const env: Record<string, number> = {};
  for (const p of tpl.params) {
    if (p.values) {
      env[p.name] = p.values[Math.floor(rng() * p.values.length)];
    } else if (p.expr !== undefined) {
      env[p.name] = evalExpr(p.expr, env);
    } else {
      const lo = typeof p.min === 'string' ? evalExpr(p.min, env) : (p.min ?? 0);
      const hi = typeof p.max === 'string' ? evalExpr(p.max, env) : (p.max ?? 0);
      const step = p.step ?? 1;
      const d = decimalsOf(step);
      const first = roundTo(Math.ceil(roundTo(lo / step, 9)) * step, d);
      const count = Math.floor(roundTo((hi - first) / step, 9)) + 1;
      if (count < 1) throw new Error(`${tpl.id}: пустой диапазон параметра ${p.name}`);
      env[p.name] = roundTo(first + Math.floor(rng() * count) * step, d);
    }
  }
  return env;
}

/** Детерминированный вариант по зерну: параметры удовлетворяют constraints. */
export function generateVariant(tpl: ProbTemplate, seed: number, sol?: ProbSolution): Variant {
  const rng = mulberry32(seed);
  for (let attempt = 0; attempt < 2000; attempt++) {
    const params = sampleParams(tpl, rng);
    if (!(tpl.constraints ?? []).every((c) => evalExpr(c, params))) continue;
    const v: Variant = { seed, params };
    if (tpl.kind === 'choice' && sol?.options) v.options = pickOptions(tpl.choice, sol, rng);
    return v;
  }
  throw new Error(`${tpl.id}: не удалось подобрать параметры под constraints`);
}

function shuffle<T>(xs: T[], rng: Rng): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pickOptions(spec: { correct: number; wrong: number }, sol: ProbSolution, rng: Rng) {
  const idx = (sol.options ?? []).map((o, i) => ({ o, i }));
  const right = shuffle(
    idx.filter((x) => x.o.correct),
    rng,
  ).slice(0, spec.correct);
  const wrong = shuffle(
    idx.filter((x) => !x.o.correct),
    rng,
  ).slice(0, spec.wrong);
  return shuffle([...right, ...wrong], rng).map((x) => x.i);
}

/** Все величины варианта: параметры, промежуточные и ответы. */
export function solveVariant(sol: ProbSolution, params: Env): Record<string, number> {
  const env: Record<string, number> = { ...params };
  for (const [k, e] of Object.entries(sol.derived ?? {})) env[k] = evalExpr(e, env);
  for (const [k, e] of Object.entries(sol.answers ?? {})) env[k] = evalExpr(e, env);
  return env;
}

export function expectedAnswers(sol: ProbSolution, params: Env): Record<string, number> {
  const env = solveVariant(sol, params);
  return Object.fromEntries(Object.keys(sol.answers ?? {}).map((k) => [k, env[k]]));
}

// ------------------------------------------------------------------ форматирование

const formatters = new Map<string, Intl.NumberFormat>();
function nf(opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = JSON.stringify(opts);
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat('ru-RU', opts);
    formatters.set(key, f);
  }
  return f;
}

const fixed = (x: number, d: number) =>
  nf({ minimumFractionDigits: d, maximumFractionDigits: d }).format(x);

function auto(x: number): string {
  const ax = Math.abs(x);
  if (ax !== 0 && ax < 1e-4) return nf({ maximumSignificantDigits: 3 }).format(x);
  if (Number.isInteger(roundTo(x, 9))) return nf({ maximumFractionDigits: 0 }).format(x);
  const d = ax >= 100 ? 2 : ax >= 1 ? 3 : 4;
  return nf({ maximumFractionDigits: d }).format(x);
}

/**
 * Форматы: (пусто) — авто; 0…9 — знаков после запятой; % — проценты (авто, до 2 знаков);
 * %0…%3 — проценты с фиксированными знаками; int — целое; ₸ — тенге; s3 — значащие цифры;
 * p — p-value (< 0,001).
 */
export function formatValue(x: number, fmt = ''): string {
  if (Number.isNaN(x)) return '—';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  let out: string;
  if (fmt === '' || fmt === 'auto') out = auto(x);
  else if (/^\d$/.test(fmt)) out = fixed(x, Number(fmt));
  else if (fmt === '%') out = `${nf({ maximumFractionDigits: 2 }).format(roundTo(x * 100, 6))}%`;
  else if (/^%\d$/.test(fmt)) out = `${fixed(x * 100, Number(fmt[1]))}%`;
  else if (fmt === 'int') out = nf({ maximumFractionDigits: 0 }).format(Math.round(x));
  else if (fmt === '₸') out = `${nf({ maximumFractionDigits: 0 }).format(Math.round(x))}\u00a0₸`;
  else if (/^s\d$/.test(fmt)) out = nf({ maximumSignificantDigits: Number(fmt[1]) }).format(x);
  else if (fmt === 'p') out = x < 0.001 ? '< 0,001' : fixed(x, 3);
  else throw new Error(`Неизвестный формат «${fmt}»`);
  return out.replace(/-/g, '−');
}

// ветка условия может содержать подстановки без формата: {{?k == 1|одну|{{k}} шт.}}
const BRANCH = String.raw`(?:[^|{}]|\{\{[^{}|]*\}\})*`;
const COND_RE = new RegExp(String.raw`\{\{\?([^|{}]+)\|(${BRANCH})\|(${BRANCH})\}\}`, 'g');
const VALUE_RE = /\{\{([^{}|?][^{}|]*)(?:\|([^{}|]+))?\}\}/g;

/**
 * Подстановка в текст: {{?условие|да|нет}}, затем {{выражение|формат}}.
 * strict — бросать ошибку на нечисловых значениях (для проверки шаблонов).
 */
export function renderText(text: string, env: Env, opts: { strict?: boolean } = {}): string {
  return text
    .replace(COND_RE, (_, c: string, a: string, b: string) => (evalExpr(c, env) ? a : b))
    .replace(VALUE_RE, (_, e: string, f?: string) => {
      const v = evalExpr(e.trim(), env);
      if (opts.strict && !Number.isFinite(v)) throw new Error(`{{${e}}} = ${v}`);
      return formatValue(v, f?.trim());
    });
}

/** Все выражения в тексте (включая обе ветки условий) — для проверки шаблонов. */
export function textExpressions(text: string): string[] {
  const out: string[] = [];
  const values = (s: string) => {
    for (const m of s.matchAll(VALUE_RE)) out.push(m[1].trim());
  };
  for (const m of text.matchAll(COND_RE)) {
    out.push(m[1]);
    values(m[2]);
    values(m[3]);
  }
  values(text.replace(COND_RE, ''));
  return out;
}

// ------------------------------------------------------------------ проверка ответа

export function tolerance(f: AnswerField, expected: number): number {
  const abs = f.tol ?? (f.kind === 'int' ? 0 : 0.01);
  return Math.max(abs, (f.rel ?? 0) * Math.abs(expected));
}

export function toleranceLabel(f: AnswerField): string {
  const parts: string[] = [];
  const abs = f.tol ?? (f.kind === 'int' ? 0 : 0.01);
  if (abs > 0) parts.push(`±${formatValue(abs)}`);
  if (f.rel) parts.push(`±${formatValue(f.rel, '%')}`);
  if (!parts.length) return 'точное значение';
  return `допуск ${parts.join(' или ')}`;
}

export interface FieldResult {
  key: string;
  ok: boolean;
  value?: number;
  error?: string;
  /** Похоже, введены проценты без знака % (25 вместо 0,25). */
  percentHint?: boolean;
  /** Не попал в допуск, но очень близко (до 5 допусков) — вероятно, округление. */
  near?: boolean;
}

export function checkField(f: AnswerField, raw: string, expected: number): FieldResult {
  const parsed = parseUserNumber(raw);
  if (!parsed.ok) return { key: f.key, ok: false, error: parsed.error };
  const v = parsed.value;
  const tol = tolerance(f, expected) + 1e-12 * Math.max(1, Math.abs(expected));
  const ok = Math.abs(v - expected) <= tol;
  const res: FieldResult = { key: f.key, ok, value: v };
  if (!ok) {
    if ((f.kind === 'prob' || f.kind === 'share') && !parsed.percent) {
      res.percentHint = Math.abs(v / 100 - expected) <= tol;
    }
    res.near = !res.percentHint && Math.abs(v - expected) <= 5 * Math.max(tol, 1e-9);
  }
  return res;
}

// ------------------------------------------------------------------ баллы

/**
 * Баллы за решённый вариант: уровень A/B/C = 10/20/30;
 * −20% за подсказку, −25% за каждую неверную попытку (не ниже 50%); 0 — если смотрел разбор.
 */
export function variantScore(
  level: Level,
  s: { wrong: number; hint: boolean; stepsShown: boolean },
): number {
  if (s.stepsShown) return 0;
  const k = 1 - (s.hint ? 0.2 : 0) - 0.25 * Math.min(2, s.wrong);
  return Math.round(PROB_POINTS[level] * k);
}

// ------------------------------------------------------------------ валидация шаблонов

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Проблемы в шаблоне (пусто — всё хорошо). С решением проверяются и формулы. */
export function validateTemplate(
  t: Partial<ProbTemplate>,
  sol?: ProbSolution,
  opts: { draft?: boolean } = {},
): string[] {
  const errs: string[] = [];
  if (!t.id || !/^P\d{2,3}$/.test(t.id)) errs.push('id должен быть вида P01');
  if (!t.kind || !['numeric', 'choice'].includes(t.kind)) errs.push('kind: numeric | choice');
  if (!t.topic || !PROB_TOPICS.some((x) => x.id === t.topic)) errs.push('неизвестная topic');
  if (!t.level || !['A', 'B', 'C'].includes(t.level)) errs.push('level: A | B | C');
  if (!t.title) errs.push('нет title');
  if (!t.question) errs.push('нет question');
  if (!Array.isArray(t.tags) || t.tags.length === 0) errs.push('нет tags');
  if (!t.source_company || !['kaspi', 'zimran', 'general'].includes(t.source_company)) {
    errs.push('source_company: kaspi | zimran | general');
  }
  const known = new Set<string>();
  for (const p of t.params ?? []) {
    if (!IDENT.test(p.name)) errs.push(`плохое имя параметра ${p.name}`);
    const ways = [p.values !== undefined, p.expr !== undefined, p.min !== undefined].filter(
      Boolean,
    );
    if (ways.length !== 1)
      errs.push(`параметр ${p.name}: задай ровно одно из min/max, values, expr`);
    if (p.min !== undefined && p.max === undefined) errs.push(`параметр ${p.name}: нет max`);
    for (const e of [p.expr, p.min, p.max]) {
      if (typeof e === 'string') {
        try {
          for (const v of exprVariables(e))
            if (!known.has(v)) errs.push(`параметр ${p.name}: ${v} ещё не определён`);
        } catch (err) {
          errs.push(`параметр ${p.name}: ${(err as Error).message}`);
        }
      }
    }
    known.add(p.name);
  }
  if (t.kind === 'numeric') {
    const keys = (t.answers ?? []).map((a) => a.key);
    if (keys.length === 0) errs.push('нет answers');
    if (new Set(keys).size !== keys.length) errs.push('повторяются ключи answers');
    for (const a of t.answers ?? []) {
      if (!['prob', 'share', 'number', 'int'].includes(a.kind)) errs.push(`${a.key}: плохой kind`);
      if (!a.label) errs.push(`${a.key}: нет label`);
    }
    if (sol) {
      for (const k of keys) if (!sol.answers?.[k]) errs.push(`в решении нет формулы для ${k}`);
    }
  }
  if (t.kind === 'choice') {
    const c = t.choice;
    if (!c || c.correct < 1 || c.wrong < 0) errs.push('choice: correct ≥ 1, wrong ≥ 0');
    if (c && !c.multi && c.correct !== 1)
      errs.push('choice: при multi = false верный вариант один');
    if (sol && c) {
      const opts2 = sol.options ?? [];
      if (opts2.filter((o) => o.correct).length < c.correct)
        errs.push('в пуле мало верных вариантов');
      if (opts2.filter((o) => !o.correct).length < c.wrong)
        errs.push('в пуле мало неверных вариантов');
      if (opts2.some((o) => !o.text || !o.why)) errs.push('у варианта нет text или why');
    }
  }
  if (sol) {
    if (!sol.steps) errs.push('нет разбора steps');
    for (const e of Object.values({ ...sol.derived, ...sol.answers })) {
      try {
        parseExpr(e);
      } catch (err) {
        errs.push(`формула «${e}»: ${(err as Error).message}`);
      }
    }
  }
  if (!opts.draft) {
    if (!t.solution_enc) errs.push('нет solution_enc — запусти npm run seal:prob');
    if (t.solution !== undefined)
      errs.push('открытое solution в файле — запусти npm run seal:prob');
  }
  return errs;
}
