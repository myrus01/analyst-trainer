import type { CaseAiGrade } from '../../lib/claude/caseGrade';
import type { CaseSectionKey } from '../cases/types';
import type { Level } from '../sql/types';

export type BlockKind = 'sql' | 'prob' | 'ab' | 'case';
export type AbQuestionType = 'sample_size' | 'ztest' | 'srm' | 'mde';

/** Блоки собеседования по ТЗ: 2 SQL (B + C), 2 задачи на вероятность, вопрос по A/B, кейс. */
export interface BlockSpec {
  kind: BlockKind;
  title: string;
  /** Рекомендуемое время, минут; в сумме — 45. */
  minutes: number;
  points: number;
  level?: Level;
}

export const MOCK_MINUTES = 45;

export const BLOCKS: BlockSpec[] = [
  { kind: 'sql', title: 'SQL · уровень B', minutes: 8, points: 15, level: 'B' },
  { kind: 'sql', title: 'SQL · уровень C', minutes: 12, points: 20, level: 'C' },
  { kind: 'prob', title: 'Вероятность · задача 1', minutes: 4, points: 10 },
  { kind: 'prob', title: 'Вероятность · задача 2', minutes: 4, points: 10 },
  { kind: 'ab', title: 'Вопрос по A/B', minutes: 5, points: 15 },
  { kind: 'case', title: 'Кейс', minutes: 12, points: 30 },
];

export const MAX_POINTS = BLOCKS.reduce((s, b) => s + b.points, 0);

export interface SqlBlock {
  kind: 'sql';
  taskId: string;
  sql: string;
}

export interface ProbBlock {
  kind: 'prob';
  templateId: string;
  seed: number;
  inputs: Record<string, string>;
  /** Для задач с выбором: индексы вариантов пула. */
  selected: number[];
}

export interface AbBlock {
  kind: 'ab';
  type: AbQuestionType;
  seed: number;
  inputs: Record<string, string>;
  choice: string | null;
}

export interface CaseBlock {
  kind: 'case';
  caseId: string;
  sections: Record<CaseSectionKey, string>;
}

export type MockBlock = SqlBlock | ProbBlock | AbBlock | CaseBlock;

export type ResultStatus = 'ok' | 'partial' | 'wrong' | 'empty' | 'pending';

export interface BlockResult {
  /** Баллы; у кейса — после самопроверки по рубрике. */
  points: number;
  max: number;
  status: ResultStatus;
  /** Короткое пояснение: «результат совпал с эталоном», «верно 2 из 3». */
  note: string;
}

/** Пробное собеседование — хранится в прогрессе (модуль interview, поле mock). */
export interface MockSession {
  id: string;
  startedAt: number;
  limitMs: number;
  finishedAt?: number;
  endedBy?: 'time' | 'user';
  blocks: MockBlock[];
  /** Время в каждом блоке, мс, без текущего отрезка открытого блока. */
  spentMs: number[];
  /** Открытый блок и с какого момента он открыт. */
  active: number;
  activeSince: number;
  /** Оценки по блокам — появляются при завершении. */
  results?: BlockResult[];
  /** Отмеченные пункты рубрики кейса; undefined — самопроверки ещё не было. */
  caseTicked?: number[];
  /** Оценка ответа на кейс через Claude (по желанию). */
  caseAi?: CaseAiGrade;
}
