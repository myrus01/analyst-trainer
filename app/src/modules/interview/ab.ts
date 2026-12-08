/**
 * Вопрос по A/B для пробного собеседования: числа генерируются по зерну, ответы считаются
 * функциями из lib/stats (сверены со statsmodels/scipy). Проверка — с допусками, как в тренажёре.
 */
import { plural } from '../../lib/format';
import { normPpf } from '../../lib/stats/distributions';
import { mdeForN1, sampleSize } from '../../lib/stats/power';
import { mulberry32, randNormal, type Rng } from '../../lib/stats/random';
import { chiSquareGOF, twoPropZTest } from '../../lib/stats/tests';
import { checkField, formatValue } from '../probability/engine';
import type { AnswerField } from '../probability/types';
import type { AbQuestionType } from './types';

export const AB_TYPES: AbQuestionType[] = ['sample_size', 'ztest', 'srm', 'mde'];

const users = (n: number) => plural(n, 'пользователь', 'пользователя', 'пользователей');
const purchases = (n: number) => plural(n, 'покупка', 'покупки', 'покупок');

export interface AbChoice {
  label: string;
  options: { key: string; text: string }[];
  answer: string;
}

export interface AbQuestion {
  type: AbQuestionType;
  title: string;
  /** Markdown. */
  text: string;
  fields: AnswerField[];
  expected: Record<string, number>;
  /** Допустимые эталоны поля, если корректных методов расчёта два (h Коэна и классическая формула). */
  accept?: Record<string, number[]>;
  choice?: AbChoice;
  /** Markdown: решение с числами — для отчёта. */
  explanation: string;
}

const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];
const pct = (x: number) => formatValue(x, '%');
const int = (x: number) => formatValue(x, 'int');
const num = (x: number, d = 3) => formatValue(x, String(d));
const pv = (p: number) => (p < 0.001 ? formatValue(p, 's2') : num(p, 4));
const Z_975 = normPpf(0.975);

const SMALL_P = 'Если p-value меньше 0,001, можно ввести 0.';

function sampleSizeQ(rng: Rng): AbQuestion {
  const p0 = pick(rng, [0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.12, 0.15, 0.2]);
  const uplift = pick(rng, [0.05, 0.08, 0.1, 0.15, 0.2]);
  const power = pick(rng, [0.8, 0.9]);
  const what = pick(rng, ['экран оплаты', 'онбординг', 'пейвол', 'карточка товара']);
  const p1 = p0 * (1 + uplift);
  const r = sampleSize({ p0, p1, alpha: 0.05, power });
  const classic = Math.ceil(r.n1Classic - 1e-9);
  const zb = normPpf(power);
  const pbar = (p0 + p1) / 2;
  return {
    type: 'sample_size',
    title: 'Размер выборки',
    text:
      `Конверсия в покупку в контроле — **${pct(p0)}**. Команда ожидает, что новый ${what} ` +
      `поднимет её на **${pct(uplift)} относительно** (до ${pct(p1)}). Тест двусторонний, ` +
      `α = 5%, мощность ${pct(power)}, группы равные.\n\n` +
      `Сколько пользователей нужно в **каждую** группу?`,
    fields: [{ key: 'n', label: 'Пользователей в каждой группе', kind: 'int', rel: 0.05 }],
    expected: { n: r.n1 },
    accept: { n: [r.n1, classic] },
    explanation:
      `Классическая формула для двух долей:\n\n` +
      `n = (z₁₋α/₂·√(2·p̄·(1 − p̄)) + z₁₋β·√(p₀(1 − p₀) + p₁(1 − p₁)))² / (p₁ − p₀)²\n\n` +
      `- p₀ = ${pct(p0)}, p₁ = ${pct(p1)}, p̄ = ${pct(pbar)};\n` +
      `- z₁₋α/₂ = ${num(Z_975, 2)}, z₁₋β = ${num(zb, 2)} (мощность ${pct(power)});\n` +
      `- n ≈ **${int(classic)}** на группу.\n\n` +
      `Через размер эффекта Коэна h = 2·arcsin√p₁ − 2·arcsin√p₀ (так считают statsmodels и ` +
      `калькулятор тренажёра) — **${int(r.n1)}**. Засчитывается ответ в пределах 5% от любого ` +
      `из двух.`,
  };
}

function zTestQ(rng: Rng): AbQuestion {
  const n = pick(rng, [4000, 5000, 8000, 10000, 12000, 15000, 20000]);
  const p0 = pick(rng, [0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.12]);
  const eff = pick(rng, [-0.1, -0.05, 0, 0.03, 0.06, 0.1, 0.15]);
  const sd = Math.sqrt(n * p0 * (1 - p0));
  const n0 = n;
  const n1 = n + Math.round(randNormal(rng) * Math.sqrt(n) * 0.5);
  const x0 = Math.max(1, Math.round(n0 * p0 + 0.5 * sd * randNormal(rng)));
  const x1 = Math.max(1, Math.round(n1 * p0 * (1 + eff) + 0.5 * sd * randNormal(rng)));
  const t = twoPropZTest(x0, n0, x1, n1);
  const pooled = (x0 + x1) / (n0 + n1);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / n0 + 1 / n1));
  const decision = t.p < 0.05 ? (t.diff > 0 ? 'rollout' : 'worse') : 'none';
  const verdict = {
    rollout:
      'p-value < 0,05 и тест лучше контроля — эффект значимый и положительный: раскатывать (если контрметрики в норме).',
    worse:
      'p-value < 0,05, но тест хуже контроля — эффект значимый и отрицательный: не раскатывать.',
    none: 'p-value ≥ 0,05 — значимой разницы нет: эффект не доказан, раскатывать на основании теста нельзя.',
  }[decision];
  return {
    type: 'ztest',
    title: 'z-тест для конверсий',
    text:
      `A/B-тест нового экрана оплаты. Контроль: **${int(n0)}** ${users(n0)}, **${int(x0)}** ` +
      `${purchases(x0)}. Тест: **${int(n1)}** ${users(n1)}, **${int(x1)}** ${purchases(x1)}.\n\n` +
      `Сравни конверсии z-тестом для двух долей (двусторонний, α = 5%): посчитай z-статистику ` +
      `(тест − контроль), p-value и прими решение. ${SMALL_P}`,
    fields: [
      { key: 'z', label: 'z-статистика', kind: 'number', tol: 0.05 },
      { key: 'p', label: 'p-value', kind: 'prob', tol: 0.005 },
    ],
    expected: { z: t.z, p: t.p },
    choice: {
      label: 'Решение',
      options: [
        { key: 'rollout', text: 'Раскатывать: эффект значимый и положительный' },
        { key: 'worse', text: 'Не раскатывать: тест значимо хуже' },
        { key: 'none', text: 'Эффект не доказан: разница незначима' },
      ],
      answer: decision,
    },
    explanation:
      `- Конверсии: контроль ${pct(t.p1)}, тест ${pct(t.p2)}, разница ${formatValue(t.diff * 100, '3')} п.п.\n` +
      `- Объединённая доля p̄ = (x_к + x_т) / (n_к + n_т) = ${pct(pooled)}.\n` +
      `- SE = √(p̄(1 − p̄)(1/n_к + 1/n_т)) = ${formatValue(se, 's3')}.\n` +
      `- z = (p_т − p_к) / SE = **${num(t.z, 2)}**, p-value = 2·(1 − Φ(|z|)) = **${pv(t.p)}**.\n\n` +
      verdict,
  };
}

function srmQ(rng: Rng): AbQuestion {
  const total = pick(rng, [20000, 40000, 60000, 100000, 150000, 200000]);
  const broken = rng() < 0.5;
  let nC: number;
  if (broken) {
    const d = 0.006 + rng() * 0.014;
    nC = Math.round(total * (0.5 + d));
  } else {
    nC = Math.round(total / 2 + 0.35 * Math.sqrt(total) * randNormal(rng));
  }
  const nT = total - nC;
  const r = chiSquareGOF([nC, nT]);
  const srm = r.p < 0.01;
  const e = total / 2;
  return {
    type: 'srm',
    title: 'Проверка SRM',
    text:
      `Пользователей делили 50/50. В контроль попало **${int(nC)}**, в тест — **${int(nT)}**.\n\n` +
      `Проверь, нет ли SRM (sample ratio mismatch): посчитай χ² и p-value. Порог — p < 0,01. ` +
      SMALL_P,
    fields: [
      { key: 'chi2', label: 'χ²', kind: 'number', tol: 0.05, rel: 0.02 },
      { key: 'p', label: 'p-value', kind: 'prob', tol: 0.005 },
    ],
    expected: { chi2: r.chi2, p: r.p },
    choice: {
      label: 'Вывод',
      options: [
        { key: 'srm', text: 'SRM есть: сплит сломан, сравнивать метрики нельзя' },
        { key: 'ok', text: 'SRM нет: расхождение в пределах случайности' },
      ],
      answer: srm ? 'srm' : 'ok',
    },
    explanation:
      `- Ожидаемый размер каждой группы при сплите 50/50: E = ${int(e)}.\n` +
      `- χ² = (n_к − E)²/E + (n_т − E)²/E = **${num(r.chi2, 2)}**, степеней свободы 1.\n` +
      `- p-value = P(χ²₁ > ${num(r.chi2, 2)}) = **${pv(r.p)}**.\n\n` +
      (srm
        ? 'p < 0,01 — SRM есть: сплит сломан. Прежде чем смотреть метрики, нужно найти причину (баги назначения, фильтры, боты, разные условия логирования).'
        : 'p ≥ 0,01 — SRM нет: расхождение объясняется случайностью, сплит в порядке.'),
  };
}

function mdeQ(rng: Rng): AbQuestion {
  const n = pick(rng, [5000, 10000, 20000, 30000, 50000]);
  const p0 = pick(rng, [0.02, 0.04, 0.05, 0.08, 0.1]);
  const mde = mdeForN1(p0, n, 0.05, 0.8);
  const classic = (Z_975 + normPpf(0.8)) * Math.sqrt((2 * p0 * (1 - p0)) / n);
  // ожидаемый эффект — не впритык к MDE, чтобы вывод был однозначным
  const lifts = [0.03, 0.05, 0.1, 0.15, 0.2, 0.3].filter(
    (l) => Math.abs(p0 * l - mde) / mde > 0.15 && Math.abs(p0 * l - classic) / classic > 0.15,
  );
  const lift = pick(rng, lifts);
  const enough = p0 * lift > mde;
  return {
    type: 'mde',
    title: 'MDE при заданной выборке',
    text:
      `В тест можно отправить **${int(n)}** пользователей в каждую группу. Базовая конверсия — ` +
      `**${pct(p0)}**, α = 5%, мощность 80%, тест двусторонний.\n\n` +
      `Каким будет минимальный обнаружимый эффект (MDE) — абсолютный, в процентных пунктах? ` +
      `Хватит ли теста, чтобы поймать ожидаемый рост конверсии на ${pct(lift)} относительно?`,
    fields: [{ key: 'mde', label: 'MDE, п.п.', kind: 'number', tol: 0.005, rel: 0.07 }],
    expected: { mde: mde * 100 },
    accept: { mde: [mde * 100, classic * 100] },
    choice: {
      label: 'Хватит ли теста?',
      options: [
        { key: 'yes', text: 'Да: ожидаемый эффект больше MDE' },
        { key: 'no', text: 'Нет: ожидаемый эффект меньше MDE — нужно больше пользователей' },
      ],
      answer: enough ? 'yes' : 'no',
    },
    explanation:
      `- MDE ≈ (z₁₋α/₂ + z₁₋β)·√(2·p₀(1 − p₀)/n) = (${num(Z_975, 2)} + ${num(normPpf(0.8), 2)})·` +
      `√(2·${formatValue(p0, '')}·${formatValue(1 - p0, '')}/${int(n)}) ≈ **${formatValue(classic * 100, '3')} п.п.**\n` +
      `- Точный расчёт через h Коэна (statsmodels) — **${formatValue(mde * 100, '3')} п.п.** ` +
      `Засчитывается любой из двух с допуском 7%.\n` +
      `- Ожидаемый эффект: ${pct(p0)} × ${pct(lift)} = ${formatValue(p0 * lift * 100, '3')} п.п. — ` +
      (enough
        ? 'больше MDE: тест его поймает с мощностью не ниже 80%.'
        : 'меньше MDE: тест, скорее всего, его не увидит — нужно больше пользователей или дольше тест.'),
  };
}

const MAKERS: Record<AbQuestionType, (rng: Rng) => AbQuestion> = {
  sample_size: sampleSizeQ,
  ztest: zTestQ,
  srm: srmQ,
  mde: mdeQ,
};

/** Один и тот же (тип, зерно) — один и тот же вопрос: после перезагрузки числа не меняются. */
export function makeAbQuestion(type: AbQuestionType, seed: number): AbQuestion {
  return MAKERS[type](mulberry32(seed));
}

export interface AbFieldGrade {
  key: string;
  ok: boolean;
  empty: boolean;
  error?: string;
}

export interface AbGrade {
  fields: AbFieldGrade[];
  /** null — в вопросе нет выбора. */
  choiceOk: boolean | null;
  correct: number;
  total: number;
  answered: boolean;
}

export function gradeAb(
  q: AbQuestion,
  inputs: Record<string, string>,
  choice: string | null,
): AbGrade {
  const fields = q.fields.map((f): AbFieldGrade => {
    const raw = inputs[f.key] ?? '';
    if (!raw.trim()) return { key: f.key, ok: false, empty: true };
    const targets = q.accept?.[f.key] ?? [q.expected[f.key]];
    const results = targets.map((t) => checkField(f, raw, t));
    return {
      key: f.key,
      ok: results.some((r) => r.ok),
      empty: false,
      error: results[0].error,
    };
  });
  const choiceOk = q.choice ? choice === q.choice.answer : null;
  return {
    fields,
    choiceOk,
    correct: fields.filter((f) => f.ok).length + (choiceOk ? 1 : 0),
    total: q.fields.length + (q.choice ? 1 : 0),
    answered: fields.some((f) => !f.empty) || choice !== null,
  };
}
