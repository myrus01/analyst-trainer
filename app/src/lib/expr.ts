/**
 * Безопасный вычислитель выражений для шаблонов задач (без eval).
 *
 * Синтаксис: числа, переменные, + − * / ^ (степень, правоассоциативна), скобки,
 * сравнения < <= > >= == !=, логика && || !, тернарный a ? b : c, вызовы функций из FUNCS.
 * Унарный минус слабее степени: -2^2 = −4.
 */
import {
  binomCdf,
  binomPmf,
  chi2Cdf,
  chi2Sf,
  comb,
  fact,
  geomPmf,
  harmonic,
  hyperCdf,
  hyperPmf,
  normCdf,
  normPdf,
  normPpf,
  normSf,
  perm,
  poisCdf,
  poisPmf,
  tCdf,
  tPpf,
  tSf,
} from './stats/distributions';
import { lgamma } from './stats/special';

export class ExprError extends Error {}

type Node =
  | { t: 'num'; v: number }
  | { t: 'var'; name: string }
  | { t: 'un'; op: '-' | '+' | '!'; a: Node }
  | { t: 'bin'; op: string; a: Node; b: Node }
  | { t: 'tern'; c: Node; a: Node; b: Node }
  | { t: 'call'; name: string; args: Node[] };

/** Округление до k знаков без артефактов двоичной записи (1.005 → 1.01). */
export function roundTo(x: number, k = 0): number {
  if (!Number.isFinite(x)) return x;
  const sign = x < 0 ? -1 : 1;
  return sign * Number(`${Math.round(Number(`${Math.abs(x)}e${k}`))}e${-k}`);
}

const FUNCS: Record<string, (...a: number[]) => number> = {
  abs: Math.abs,
  sqrt: Math.sqrt,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log,
  log10: Math.log10,
  log2: Math.log2,
  pow: Math.pow,
  min: Math.min,
  max: Math.max,
  floor: Math.floor,
  ceil: Math.ceil,
  round: roundTo,
  sign: Math.sign,
  sin: Math.sin,
  cos: Math.cos,
  asin: Math.asin,
  clamp: (x, lo, hi) => Math.min(hi, Math.max(lo, x)),
  fact,
  comb,
  perm,
  lgamma,
  harm: harmonic,
  normCdf,
  normSf,
  normPdf,
  normInv: normPpf,
  binomPmf,
  binomCdf,
  poisPmf,
  poisCdf,
  geomPmf,
  hyperPmf,
  hyperCdf,
  tCdf,
  tSf,
  tInv: tPpf,
  chi2Cdf,
  chi2Sf,
};

const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

export const EXPR_FUNCTIONS = Object.keys(FUNCS);

type Tok =
  | { k: 'num'; v: number; pos: number }
  | { k: 'id'; v: string; pos: number }
  | { k: 'op'; v: string; pos: number };

const OPS = [
  '<=',
  '>=',
  '==',
  '!=',
  '&&',
  '||',
  '+',
  '-',
  '*',
  '/',
  '^',
  '(',
  ')',
  ',',
  '?',
  ':',
  '<',
  '>',
  '!',
];

function tokenize(src: string): Tok[] {
  const s = src.replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/');
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const num = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(i));
    if (num) {
      out.push({ k: 'num', v: Number(num[0]), pos: i });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (id) {
      out.push({ k: 'id', v: id[0], pos: i });
      i += id[0].length;
      continue;
    }
    const op = OPS.find((o) => s.startsWith(o, i));
    if (!op) throw new ExprError(`Непонятный символ «${ch}» в позиции ${i + 1}`);
    out.push({ k: 'op', v: op, pos: i });
    i += op.length;
  }
  return out;
}

class Parser {
  private i = 0;
  constructor(private readonly toks: Tok[]) {}

  parse(): Node {
    const n = this.ternary();
    if (this.i < this.toks.length) throw new ExprError(`Лишнее «${this.toks[this.i].v}»`);
    return n;
  }

  private peekOp(...ops: string[]): string | undefined {
    const t = this.toks[this.i];
    return t?.k === 'op' && ops.includes(t.v) ? t.v : undefined;
  }

  private expect(op: string) {
    if (!this.peekOp(op)) throw new ExprError(`Ожидалось «${op}»`);
    this.i++;
  }

  private ternary(): Node {
    const c = this.or();
    if (this.peekOp('?')) {
      this.i++;
      const a = this.ternary();
      this.expect(':');
      const b = this.ternary();
      return { t: 'tern', c, a, b };
    }
    return c;
  }

  private or(): Node {
    let a = this.and();
    while (this.peekOp('||')) {
      this.i++;
      a = { t: 'bin', op: '||', a, b: this.and() };
    }
    return a;
  }

  private and(): Node {
    let a = this.cmp();
    while (this.peekOp('&&')) {
      this.i++;
      a = { t: 'bin', op: '&&', a, b: this.cmp() };
    }
    return a;
  }

  private cmp(): Node {
    const a = this.add();
    const op = this.peekOp('<', '<=', '>', '>=', '==', '!=');
    if (op) {
      this.i++;
      return { t: 'bin', op, a, b: this.add() };
    }
    return a;
  }

  private add(): Node {
    let a = this.mul();
    for (let op = this.peekOp('+', '-'); op; op = this.peekOp('+', '-')) {
      this.i++;
      a = { t: 'bin', op, a, b: this.mul() };
    }
    return a;
  }

  private mul(): Node {
    let a = this.unary();
    for (let op = this.peekOp('*', '/'); op; op = this.peekOp('*', '/')) {
      this.i++;
      a = { t: 'bin', op, a, b: this.unary() };
    }
    return a;
  }

  private unary(): Node {
    const op = this.peekOp('-', '+', '!');
    if (op) {
      this.i++;
      return { t: 'un', op: op as '-' | '+' | '!', a: this.unary() };
    }
    return this.pow();
  }

  private pow(): Node {
    const base = this.primary();
    if (this.peekOp('^')) {
      this.i++;
      return { t: 'bin', op: '^', a: base, b: this.unary() };
    }
    return base;
  }

  private primary(): Node {
    const t = this.toks[this.i];
    if (!t) throw new ExprError('Выражение оборвалось');
    if (t.k === 'num') {
      this.i++;
      return { t: 'num', v: t.v };
    }
    if (t.k === 'id') {
      this.i++;
      if (this.peekOp('(')) {
        this.i++;
        if (!(t.v in FUNCS)) throw new ExprError(`Неизвестная функция ${t.v}`);
        const args: Node[] = [];
        if (!this.peekOp(')')) {
          args.push(this.ternary());
          while (this.peekOp(',')) {
            this.i++;
            args.push(this.ternary());
          }
        }
        this.expect(')');
        return { t: 'call', name: t.v, args };
      }
      return { t: 'var', name: t.v };
    }
    if (t.v === '(') {
      this.i++;
      const n = this.ternary();
      this.expect(')');
      return n;
    }
    throw new ExprError(`Неожиданное «${t.v}»`);
  }
}

const cache = new Map<string, Node>();

export function parseExpr(src: string): Node {
  let n = cache.get(src);
  if (!n) {
    n = new Parser(tokenize(src)).parse();
    if (cache.size > 2000) cache.clear();
    cache.set(src, n);
  }
  return n;
}

export type Env = Readonly<Record<string, number>>;

function ev(n: Node, env: Env): number {
  switch (n.t) {
    case 'num':
      return n.v;
    case 'var': {
      if (Object.hasOwn(env, n.name)) return env[n.name];
      if (Object.hasOwn(CONSTS, n.name)) return CONSTS[n.name];
      throw new ExprError(`Неизвестная переменная ${n.name}`);
    }
    case 'un': {
      const a = ev(n.a, env);
      return n.op === '-' ? -a : n.op === '+' ? a : a ? 0 : 1;
    }
    case 'tern':
      return ev(n.c, env) ? ev(n.a, env) : ev(n.b, env);
    case 'call':
      return FUNCS[n.name](...n.args.map((x) => ev(x, env)));
    case 'bin': {
      if (n.op === '&&') return ev(n.a, env) && ev(n.b, env) ? 1 : 0;
      if (n.op === '||') return ev(n.a, env) || ev(n.b, env) ? 1 : 0;
      const a = ev(n.a, env);
      const b = ev(n.b, env);
      switch (n.op) {
        case '+':
          return a + b;
        case '-':
          return a - b;
        case '*':
          return a * b;
        case '/':
          return a / b;
        case '^':
          return a ** b;
        case '<':
          return a < b ? 1 : 0;
        case '<=':
          return a <= b ? 1 : 0;
        case '>':
          return a > b ? 1 : 0;
        case '>=':
          return a >= b ? 1 : 0;
        case '==':
          return Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b)) ? 1 : 0;
        case '!=':
          return Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b)) ? 0 : 1;
      }
    }
  }
  throw new ExprError('Внутренняя ошибка вычислителя');
}

export function evalExpr(src: string, env: Env = {}): number {
  return ev(parseExpr(src), env);
}

/** Переменные, на которые ссылается выражение (для проверки шаблонов). */
export function exprVariables(src: string): string[] {
  const out = new Set<string>();
  const walk = (n: Node) => {
    if (n.t === 'var' && !Object.hasOwn(CONSTS, n.name)) out.add(n.name);
    else if (n.t === 'un') walk(n.a);
    else if (n.t === 'bin') {
      walk(n.a);
      walk(n.b);
    } else if (n.t === 'tern') {
      walk(n.c);
      walk(n.a);
      walk(n.b);
    } else if (n.t === 'call') n.args.forEach(walk);
  };
  walk(parseExpr(src));
  return [...out];
}

// ------------------------------------------------------------------ ввод ответа

export type ParsedNumber =
  { ok: true; value: number; percent: boolean } | { ok: false; error: string };

/**
 * Разбор числа, которое ввёл пользователь: «0,25», «0.25», «25%», «1/4», «1 − 0.9^5»,
 * «12 500» (пробел как разделитель разрядов). Функции не разрешены — только арифметика.
 */
export function parseUserNumber(raw: string): ParsedNumber {
  let s = raw.trim().replace(/[\u00a0\u202f\u2009]/g, ' ');
  if (!s) return { ok: false, error: 'Введи число' };
  let percent = false;
  if (s.endsWith('%')) {
    percent = true;
    s = s.slice(0, -1).trim();
  }
  // пробелы между цифрами — разделитель разрядов
  s = s.replace(/(\d) (?=\d{3}\b)/g, '$1');
  // запятая как десятичный разделитель (аргументов функций во вводе нет)
  s = s.replace(/(\d),(\d)/g, '$1.$2');
  if (/[A-Za-zА-Яа-я_]/.test(s.replace(/e[+-]?\d/gi, ''))) {
    return { ok: false, error: 'Можно вводить только число или арифметику: 0,25 · 25% · 1/4' };
  }
  try {
    const v = evalExpr(s);
    if (!Number.isFinite(v)) return { ok: false, error: 'Получилось не число' };
    return { ok: true, value: percent ? v / 100 : v, percent };
  } catch {
    return { ok: false, error: 'Не получилось разобрать число' };
  }
}
