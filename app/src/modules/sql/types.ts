export type Level = 'A' | 'B' | 'C';
export type Company = 'kaspi' | 'zimran' | 'general';
export type Dataset = 'marketplace' | 'subscriptions';

/** Задача SQL-тренажёра — файл src/content/sql/<id>.json. */
export interface SqlTask {
  id: string;
  level: Level;
  title: string;
  /** Markdown. */
  description: string;
  tables: string[];
  hints: string[];
  tags: string[];
  source_company: Company;
  dataset: Dataset;
  /** Важен ли порядок строк (задача требует ORDER BY). */
  ordered: boolean;
  /** Ожидаемые колонки — для подсказки в условии; имена при проверке не сравниваются. */
  expected_columns: string[];
  /** sha256 канонического эталонного результата. */
  expected_result_hash: string;
  /** Эталонный запрос, запечатанный sealText(sql, `sql:${id}`). */
  solution_enc: string;
  /** Только в черновике: открытый эталон до `npm run seal`. */
  solution?: string | string[];
}

export const LEVELS: Level[] = ['A', 'B', 'C'];

export const LEVEL_POINTS: Record<Level, number> = { A: 10, B: 20, C: 30 };

export const solutionSalt = (id: string) => `sql:${id}`;

export const COMPANY_LABEL: Record<Company, string> = {
  kaspi: 'Kaspi-like',
  zimran: 'Zimran-like',
  general: 'Общее',
};
