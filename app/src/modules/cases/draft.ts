/** Черновик ответа на кейс — хранится в TaskProgress.draft как JSON. */
import { parseStoredGrade, type CaseAiGrade } from '../../lib/claude/caseGrade';
import { caseScore } from './grading';
import { SECTION_KEYS, type Case, type CaseSectionKey } from './types';

export interface CaseDraft {
  /** Тексты семи разделов ответа. */
  sections: Record<CaseSectionKey, string>;
  /** Текст SQL-консоли. */
  sql: string;
  /** Значения полей задания на данных. */
  data: Record<string, string>;
  /** Все поля задания на данных совпали (в этом прохождении). */
  dataSolved: boolean;
  /** Неудачные проверки данных в этом прохождении. */
  dataFails: number;
  /** Время работы над кейсом в этом прохождении, мс (до отправки). */
  elapsedMs: number;
  /** Ответ отправлен: открыты рубрика и разбор, текст больше не меняется. */
  submittedAt?: number;
  /** Отмеченные пункты рубрики — индексы. */
  ticked: number[];
  /** Номер прохождения. Балл за кейс ставится по первому, повторные — тренировка. */
  round: number;
  /** Оценка Claude по рубрике (по желанию, после отправки). */
  ai?: CaseAiGrade;
}

export const defaultCaseSql = (c: Case) =>
  `-- ${c.id}. ${c.title}\n-- Исследуй данные: запросы сохраняются вместе с ответом.\n\n`;

const blankSections = () =>
  Object.fromEntries(SECTION_KEYS.map((k) => [k, ''])) as Record<CaseSectionKey, string>;

export function blankDraft(c: Case, round = 1, sql = defaultCaseSql(c)): CaseDraft {
  return {
    sections: blankSections(),
    sql,
    data: {},
    dataSolved: false,
    dataFails: 0,
    elapsedMs: 0,
    ticked: [],
    round,
  };
}

const nonNegInt = (x: unknown, fallback: number) =>
  typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : fallback;

/** Разбор сохранённого черновика с защитой от мусора и старых форматов. */
export function parseCaseDraft(raw: string | undefined, c: Case): CaseDraft {
  const d = blankDraft(c);
  if (!raw) return d;
  let x: Partial<CaseDraft>;
  try {
    x = JSON.parse(raw) as Partial<CaseDraft>;
  } catch {
    return d;
  }
  if (!x || typeof x !== 'object') return d;
  for (const k of SECTION_KEYS) {
    const v = x.sections?.[k];
    if (typeof v === 'string') d.sections[k] = v;
  }
  if (typeof x.sql === 'string') d.sql = x.sql;
  for (const f of c.fields ?? []) {
    const v = x.data?.[f.key];
    if (typeof v === 'string') d.data[f.key] = v;
  }
  d.dataSolved = x.dataSolved === true && c.kind === 'data';
  d.dataFails = nonNegInt(x.dataFails, 0);
  d.elapsedMs = nonNegInt(x.elapsedMs, 0);
  if (typeof x.submittedAt === 'number' && Number.isFinite(x.submittedAt)) {
    d.submittedAt = x.submittedAt;
  }
  if (Array.isArray(x.ticked)) {
    d.ticked = [...new Set(x.ticked.filter((i) => Number.isInteger(i) && i >= 0))].sort(
      (a, b) => a - b,
    );
  }
  d.round = Math.max(1, nonNegInt(x.round, 1));
  const ai = d.submittedAt !== undefined ? parseStoredGrade(x.ai) : undefined;
  if (ai) d.ai = ai;
  return d;
}

export const filledSections = (d: CaseDraft) =>
  SECTION_KEYS.filter((k) => d.sections[k].trim().length > 0).length;

/** Балл прохождения по черновику (рубрика из total пунктов). */
export function draftScore(c: Case, d: CaseDraft, total: number): number {
  return caseScore({
    kind: c.kind,
    ticked: d.ticked.filter((i) => i < total).length,
    total,
    dataSolved: d.dataSolved,
    dataFails: d.dataFails,
  });
}
