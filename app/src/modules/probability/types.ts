import type { Company, Level } from '../sql/types';

export type ProbTopic =
  'combinatorics' | 'bayes' | 'distributions' | 'expectation' | 'clt' | 'testing';

export const PROB_TOPICS: { id: ProbTopic; label: string; min: number }[] = [
  { id: 'combinatorics', label: 'Комбинаторика, «хотя бы один»', min: 6 },
  { id: 'bayes', label: 'Условная вероятность, Байес', min: 8 },
  { id: 'distributions', label: 'Распределения', min: 8 },
  { id: 'expectation', label: 'Матожидание и дисперсия', min: 6 },
  { id: 'clt', label: 'ЦПТ, доверительные интервалы', min: 6 },
  { id: 'testing', label: 'p-value, ошибки, мощность', min: 8 },
];

export const TOPIC_LABEL = Object.fromEntries(PROB_TOPICS.map((t) => [t.id, t.label])) as Record<
  ProbTopic,
  string
>;

/**
 * Параметр шаблона. Ровно один способ задать значение:
 *  - min/max (+ step, по умолчанию 1) — равномерно по сетке; min/max могут быть выражениями
 *    от предыдущих параметров;
 *  - values — один из списка;
 *  - expr — вычисляется из предыдущих параметров.
 */
export interface ParamSpec {
  name: string;
  min?: number | string;
  max?: number | string;
  step?: number;
  values?: number[];
  expr?: string;
}

/**
 * Поле ответа.
 *  prob  — вероятность 0…1 (можно ввести в процентах: 25%);
 *  share — доля или разница долей (может быть < 0), тоже принимает %;
 *  number — произвольное число; int — целое.
 */
export interface AnswerField {
  key: string;
  label: string;
  kind: 'prob' | 'share' | 'number' | 'int';
  /** Абсолютный допуск; по умолчанию 0.01 (для int — 0). */
  tol?: number;
  /** Относительный допуск: 0.01 = 1%. Итоговый допуск — максимум из двух. */
  rel?: number;
  /** Единица измерения после поля: ₸, мин, шт. */
  unit?: string;
}

export interface ChoiceSpec {
  /** Можно выбрать несколько вариантов. */
  multi: boolean;
  /** Сколько верных и неверных вариантов взять из пула в каждый вариант задачи. */
  correct: number;
  wrong: number;
}

interface TemplateBase {
  id: string;
  topic: ProbTopic;
  level: Level;
  title: string;
  source_company: Company;
  tags: string[];
  params: ParamSpec[];
  /** Условия на параметры (выражения ≠ 0); варианты, где они ложны, перегенерируются. */
  constraints?: string[];
  /** Markdown; {{выражение}} или {{выражение|формат}}, {{?условие|если да|если нет}}. */
  question: string;
  hint?: string;
  /** Решение (ProbSolution), запечатанное sealText(JSON, `prob:${id}`). */
  solution_enc: string;
  /** Только в черновике: открытое решение до `npm run seal:prob`. */
  solution?: ProbSolution;
}

export interface NumericTemplate extends TemplateBase {
  kind: 'numeric';
  answers: AnswerField[];
}

export interface ChoiceTemplate extends TemplateBase {
  kind: 'choice';
  choice: ChoiceSpec;
}

export type ProbTemplate = NumericTemplate | ChoiceTemplate;

export interface ChoiceOption {
  text: string;
  correct: boolean;
  /** Почему вариант верный или неверный — показывается в разборе. */
  why: string;
}

/** Контрольный пример: параметры → ожидаемые ответы (посчитаны независимо, в Python). */
export interface ProbCheck {
  params: Record<string, number>;
  expect: Record<string, number>;
}

/** Запечатанная часть шаблона. */
export interface ProbSolution {
  /** Промежуточные величины по порядку: имя → выражение. */
  derived?: Record<string, string>;
  /** Ответы: ключ поля → выражение. */
  answers?: Record<string, string>;
  /** Разбор по шагам, Markdown с подстановками. */
  steps: string;
  /** Пул вариантов для задач с выбором. */
  options?: ChoiceOption[];
  checks?: ProbCheck[];
}

export const probSalt = (id: string) => `prob:${id}`;

export const PROB_POINTS: Record<Level, number> = { A: 10, B: 20, C: 30 };
