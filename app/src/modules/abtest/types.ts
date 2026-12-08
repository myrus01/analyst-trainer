import type { Dataset } from '../sql/types';

/** Тип основной метрики: доля (конверсия) или среднее (AOV). */
export type MetricKind = 'prop' | 'mean';
export type TestId = 'z' | 'welch' | 'bootstrap' | 'mannwhitney';
export type Decision = 'rollout' | 'rollout_caution' | 'no_rollout' | 'broken';
export type SrmConclusion = 'ok' | 'srm';
export type CounterConclusion = 'worse' | 'same' | 'better';

export interface MetricSpec {
  kind: MetricKind;
  /** «Конверсия в покупку», «Средний чек (AOV)» */
  name: string;
}

/** Открытая часть эксперимента: бриф и определения метрик. Эталон — только в ref_enc. */
export interface Experiment {
  id: string;
  title: string;
  dataset: Dataset;
  tables: string[];
  /** первый и последний день эксперимента, включительно */
  period: [string, string];
  /** одна строка для списка */
  summary: string;
  /** Markdown: гипотеза, назначение, точные определения метрик */
  brief: string;
  primary: MetricSpec;
  counter: MetricSpec;
  ref_enc: string;
  /** открытый эталон — только до запечатывания (npm run seal:ab) */
  ref?: ExperimentRef;
}

export interface MetricRef {
  control: number;
  test: number;
  /** тест − контроль */
  diff: number;
  /** 95% ДИ разницы */
  ci: [number, number];
  p: number;
  /** размеры групп для метрики (пользователи, заказы, триалы…) */
  n_control: number;
  n_test: number;
}

export interface ExperimentRef {
  srm: { n_control: number; n_test: number; chi2: number; p: number; conclusion: SrmConclusion };
  /** тест сломан: эффект, выбор теста и контрметрика не оцениваются */
  skip_effect: boolean;
  tests: { best: TestId; ok: TestId[] };
  primary: MetricRef;
  counter: MetricRef & { conclusion: CounterConclusion };
  decision: Decision;
  /** Markdown-разбор */
  explanation: string;
  /** эталонные запросы; key связывает запрос с проверкой в тестах */
  sql: { key: 'srm' | 'primary' | 'counter'; title: string; sql: string }[];
}

export const abSalt = (id: string) => `ab:${id}`;

export const TEST_LABEL: Record<TestId, string> = {
  z: 'z-тест для двух долей',
  welch: 't-тест Уэлча',
  bootstrap: 'Бутстрап',
  mannwhitney: 'Манн — Уитни',
};

export const DECISION_LABEL: Record<Decision, string> = {
  rollout: 'Раскатить на всех',
  rollout_caution: 'Раскатить с оговорками: следить за контрметрикой',
  no_rollout: 'Не раскатывать',
  broken: 'Тест сломан — чинить и перезапускать',
};

export const COUNTER_LABEL: Record<CounterConclusion, string> = {
  worse: 'Значимо ухудшилась',
  same: 'Значимых изменений нет',
  better: 'Значимо улучшилась',
};

export const SRM_LABEL: Record<SrmConclusion, string> = {
  ok: 'SRM нет — группы сбалансированы',
  srm: 'Есть SRM — сплит нарушен',
};

/** Черновик чек-листа (хранится в прогрессе как JSON). */
export interface ExpForm {
  srmChi2: string;
  srmConclusion: SrmConclusion | '';
  test: TestId | '';
  testWhy: string;
  pControl: string;
  pTest: string;
  pDiff: string;
  pCiLow: string;
  pCiHigh: string;
  pP: string;
  cControl: string;
  cTest: string;
  cP: string;
  cConclusion: CounterConclusion | '';
  decision: Decision | '';
  decisionWhy: string;
}

export const EMPTY_FORM: ExpForm = {
  srmChi2: '',
  srmConclusion: '',
  test: '',
  testWhy: '',
  pControl: '',
  pTest: '',
  pDiff: '',
  pCiLow: '',
  pCiHigh: '',
  pP: '',
  cControl: '',
  cTest: '',
  cP: '',
  cConclusion: '',
  decision: '',
  decisionWhy: '',
};

export type SectionId = 'srm' | 'test' | 'primary' | 'counter' | 'decision';
export const SECTIONS: SectionId[] = ['srm', 'test', 'primary', 'counter', 'decision'];
