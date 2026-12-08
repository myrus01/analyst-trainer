import type { Company, Dataset } from '../sql/types';

/** data — в кейсе есть задание на данных с автопроверкой (сегмент + даты); open — только разбор. */
export type CaseKind = 'data' | 'open';

/** Поле задания на данных. Ответ проверяется автоматически. */
export interface CaseField {
  key: string;
  label: string;
  /** select — выбор из списка; date — дата ГГГГ-ММ-ДД; month — месяц ГГГГ-ММ. */
  type: 'select' | 'date' | 'month';
  options?: string[];
  /** Только для date: допуск в днях в обе стороны. */
  tol_days?: number;
}

/** Ответ на задание на данных — внутри запечатанной части. */
export interface CaseDataSolution {
  /** Ответы по ключам полей: значение из options, ГГГГ-ММ-ДД или ГГГГ-ММ. */
  answers: Record<string, string>;
  /** Эталонный запрос: одна строка, колонки названы как ключи полей. */
  sql: string;
}

/** Запечатанная часть кейса: открывается только после отправки ответа. */
export interface CaseSolution {
  /** Чек-лист самопроверки, 8–10 пунктов «есть ли в ответе…». */
  rubric: string[];
  /** Эталонный разбор, Markdown, по семи разделам формы ответа. */
  reference: string;
  data?: CaseDataSolution;
}

export interface Case {
  id: string;
  order: number;
  title: string;
  /** Одна строка для списка. */
  summary: string;
  source_company: Company;
  dataset: Dataset;
  kind: CaseKind;
  /** Таймер, минут (10–20). */
  minutes: number;
  /** Таблицы, с которых стоит начать (в консоли доступны все таблицы датасета). */
  tables: string[];
  /** Ситуация, Markdown. */
  situation: string;
  /** Подсказки-плейсхолдеры к разделам формы, если кейс не про «что сломалось». */
  section_hints?: Partial<Record<CaseSectionKey, string>>;
  /** Задание на данных, Markdown (только kind = data). */
  data_task?: string;
  fields?: CaseField[];
  /** sealText(JSON.stringify(CaseSolution), caseSalt(id)) */
  solution_enc: string;
  /** Открытая часть — только в черновике до npm run seal:cases. */
  solution?: CaseSolution;
}

export type CaseSectionKey =
  'questions' | 'technical' | 'external' | 'decomposition' | 'segments' | 'funnel' | 'hypotheses';

export interface CaseSection {
  key: CaseSectionKey;
  title: string;
  /** Подсказка по умолчанию — плейсхолдер поля. */
  hint: string;
}

/** Форма ответа на любой кейс — семь разделов (SPEC §7). */
export const CASE_SECTIONS: CaseSection[] = [
  {
    key: 'questions',
    title: 'Уточняющие вопросы',
    hint: 'Что спросить, прежде чем копать: как считается метрика, за какой период, с чем сравниваем, что менялось.',
  },
  {
    key: 'technical',
    title: 'Технические причины (проверить первыми)',
    hint: 'Трекинг и события, релизы, сбои, изменения в расчёте метрики или дашборде.',
  },
  {
    key: 'external',
    title: 'Внешние факторы',
    hint: 'Сезонность, праздники, конкуренты, макроэкономика, регуляторика, погода.',
  },
  {
    key: 'decomposition',
    title: 'Декомпозиция метрики',
    hint: 'На какие множители или слагаемые раскладывается метрика и какой из них изменился.',
  },
  {
    key: 'segments',
    title: 'Сегменты',
    hint: 'Платформа, версия приложения, город, страна, канал, когорта, новые и старые пользователи.',
  },
  {
    key: 'funnel',
    title: 'Шаг воронки',
    hint: 'На каком шаге воронки изменение и как это увидеть.',
  },
  {
    key: 'hypotheses',
    title: 'Гипотезы → как проверить → что делать',
    hint: 'Гипотеза → проверка на данных или экспериментом → действие по результату.',
  },
];

export const SECTION_KEYS = CASE_SECTIONS.map((s) => s.key);

export const caseSalt = (id: string) => `case:${id}`;

export const KIND_LABEL: Record<CaseKind, string> = {
  data: 'на данных',
  open: 'разбор',
};
