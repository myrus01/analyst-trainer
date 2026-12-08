import type { Company, Dataset, Level } from '../sql/types';

// ------------------------------------------------------------------ карточки

export type CardGroup =
  'audience' | 'marketing' | 'money' | 'subscription' | 'marketplace' | 'service' | 'experiments';

export const CARD_GROUPS: { id: CardGroup; label: string }[] = [
  { id: 'audience', label: 'Аудитория и удержание' },
  { id: 'marketing', label: 'Реклама и привлечение' },
  { id: 'money', label: 'Деньги и юнит-экономика' },
  { id: 'subscription', label: 'Подписки' },
  { id: 'marketplace', label: 'Маркетплейс и заказы' },
  { id: 'service', label: 'Клиентский опыт' },
  { id: 'experiments', label: 'Эксперименты' },
];

export const GROUP_LABEL = Object.fromEntries(CARD_GROUPS.map((g) => [g.id, g.label])) as Record<
  CardGroup,
  string
>;

/** Флеш-карточка: на лицевой стороне term, на обороте — всё остальное. */
export interface MetricCard {
  id: string;
  /** Как метрику пишут в индустрии: CAC, LTV/CAC, trial→paid. */
  term: string;
  /** Расшифровка, обычно английская. */
  name: string;
  /** По-русски. */
  ru: string;
  group: CardGroup;
  /** Порядок в колоде: новые карточки выдаются по возрастанию. */
  order: number;
  formula: string;
  /** Что показывает и когда смотреть. */
  meaning: string;
  /** Контр-метрики: что держать рядом, чтобы рост не оказался обманчивым. */
  counter: string;
  /** Пример, частая ошибка или вопрос с собеседования. */
  note?: string;
  /** id связанных карточек. */
  related?: string[];
}

// ------------------------------------------------------------------ задачи на расчёт

export interface MetricAnswerField {
  key: string;
  label: string;
  /** «%» — ответ в процентах; «₸», «$», «» — число как есть. */
  unit: '%' | '₸' | '$' | '';
  /** Абсолютный допуск; для «%» — в долях (0,0005 = 0,05 п.п.). */
  tol?: number;
  /** Относительный допуск (0,001 = 0,1%). Итоговый допуск — больший из двух. */
  rel?: number;
}

/** Запечатанная часть задачи. */
export interface MetricSolution {
  sql: string;
  /** Ответы по ключам полей — то, что возвращает эталонный запрос. */
  answers: Record<string, number>;
}

export interface MetricTask {
  id: string;
  level: Level;
  title: string;
  source_company: Company;
  dataset: Dataset;
  tables: string[];
  /** Карточки метрик, которые тренирует задача. */
  cards: string[];
  /** Условие с точными определениями, Markdown. */
  description: string;
  answers: MetricAnswerField[];
  /** 2–3 подсказки: от определения к каркасу запроса. */
  hints: string[];
  /** Эталон (MetricSolution), запечатанный sealText(JSON, `metric:${id}`). */
  solution_enc: string;
  /** Только в черновике до `npm run seal:metrics`: эталонный запрос. */
  solution?: { sql: string };
}

export const metricSalt = (id: string) => `metric:${id}`;

// ------------------------------------------------------------------ дерево метрик

export type ValueFormat = 'int' | 'money' | 'pct' | 'num';

export interface TreeNode {
  id: string;
  /** Короткое имя: CPM, CTR, AOV. */
  label: string;
  /** Пояснение под именем. */
  hint?: string;
  /** Формула от id дочерних узлов — у вычисляемых узлов. */
  formula?: string;
  /** Формула для человека: CPM / (1000 × CTR × CR). */
  display?: string;
  children?: string[];
  /** Базовое значение — у листьев, их можно менять. */
  value?: number;
  format: ValueFormat;
  /** ₸, $, чел. */
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  /** Что лучше: рост (по умолчанию) или снижение — для цвета изменения. */
  better?: 'up' | 'down';
}

export interface TreePreset {
  label: string;
  description?: string;
  /** Новые значения листьев. */
  values: Record<string, number>;
}

export interface MetricTree {
  id: string;
  order: number;
  title: string;
  source_company: Company;
  /** Markdown: откуда базовые числа и что попробовать. */
  description: string;
  root: string;
  nodes: TreeNode[];
  presets?: TreePreset[];
}
