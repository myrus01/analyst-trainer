import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { MockSession } from '../../modules/interview/types';
import type { ProjectState } from '../../modules/projects/types';
import type { SrsState } from '../srs';

/**
 * cards — карточки метрик (SM-2), metrics — задачи на расчёт метрик,
 * projects — портфолио-проекты (поле project), interview — пробные собеседования (поле mock).
 */
export type ModuleId =
  'sql' | 'probability' | 'abtest' | 'metrics' | 'cards' | 'cases' | 'projects' | 'interview';

/** Прогресс по одной задаче. */
export interface TaskProgress {
  /** `${module}:${taskId}` */
  key: string;
  module: ModuleId;
  taskId: string;
  status: 'started' | 'solved';
  /** Неудачные проверки. */
  failedChecks: number;
  /** Все нажатия «Проверить». */
  checks: number;
  hintsUsed: number;
  /** Эталон показан. */
  revealed: boolean;
  /** Эталон показан до решения — баллы не начисляются. */
  revealedBeforeSolve: boolean;
  score: number;
  maxScore: number;
  firstOpenedAt: number;
  solvedAt?: number;
  /** Время на задачу до решения, мс. */
  timeSpentMs: number;
  /** Черновик решения (текст редактора). */
  draft?: string;
  /** Расписание повторения — только у карточек метрик. */
  srs?: SrsState;
  /** Статус, этапы, GitHub и строка для резюме — только у портфолио-проектов. */
  project?: ProjectState;
  /** Пробное собеседование — только у записей модуля interview. */
  mock?: MockSession;
  updatedAt: number;
}

/** Каждая проверка ответа — для статистики точности, времени и серий дней. */
export interface Attempt {
  id?: number;
  module: ModuleId;
  taskId: string;
  ts: number;
  correct: boolean;
  /** Время с открытия задачи до проверки, мс. */
  elapsedMs: number;
  level?: string;
  tags?: string[];
  /** mock — проверка на пробном собеседовании: в точность и темы входит, баллы модуля не меняет. */
  source?: 'mock';
}

interface TrainerDB extends DBSchema {
  progress: { key: string; value: TaskProgress; indexes: { by_module: string } };
  attempts: { key: number; value: Attempt; indexes: { by_task: [string, string]; by_ts: number } };
}

const DB_NAME = 'analyst-trainer';
let dbPromise: Promise<IDBPDatabase<TrainerDB>> | undefined;

export function db(): Promise<IDBPDatabase<TrainerDB>> {
  dbPromise ??= openDB<TrainerDB>(DB_NAME, 1, {
    upgrade(d) {
      const p = d.createObjectStore('progress', { keyPath: 'key' });
      p.createIndex('by_module', 'module');
      const a = d.createObjectStore('attempts', { keyPath: 'id', autoIncrement: true });
      a.createIndex('by_task', ['module', 'taskId']);
      a.createIndex('by_ts', 'ts');
    },
  });
  return dbPromise;
}

const changes = new EventTarget();

export function onProgressChange(cb: () => void): () => void {
  changes.addEventListener('change', cb);
  return () => changes.removeEventListener('change', cb);
}

function emit() {
  changes.dispatchEvent(new Event('change'));
}

export const progressKey = (module: ModuleId, taskId: string) => `${module}:${taskId}`;

export async function getProgress(
  module: ModuleId,
  taskId: string,
): Promise<TaskProgress | undefined> {
  return (await db()).get('progress', progressKey(module, taskId));
}

export async function listProgress(module?: ModuleId): Promise<TaskProgress[]> {
  const d = await db();
  return module ? d.getAllFromIndex('progress', 'by_module', module) : d.getAll('progress');
}

export async function listAttempts(): Promise<Attempt[]> {
  return (await db()).getAll('attempts');
}

export function blankProgress(module: ModuleId, taskId: string, maxScore: number): TaskProgress {
  const now = Date.now();
  return {
    key: progressKey(module, taskId),
    module,
    taskId,
    status: 'started',
    failedChecks: 0,
    checks: 0,
    hintsUsed: 0,
    revealed: false,
    revealedBeforeSolve: false,
    score: 0,
    maxScore,
    firstOpenedAt: now,
    timeSpentMs: 0,
    updatedAt: now,
  };
}

/** Атомарно обновляет запись прогресса (создаёт, если её нет). */
export async function updateProgress(
  module: ModuleId,
  taskId: string,
  maxScore: number,
  fn: (p: TaskProgress) => TaskProgress,
  opts: { silent?: boolean } = {},
): Promise<TaskProgress> {
  const d = await db();
  const tx = d.transaction('progress', 'readwrite');
  const prev =
    (await tx.store.get(progressKey(module, taskId))) ?? blankProgress(module, taskId, maxScore);
  const next = { ...fn({ ...prev }), updatedAt: Date.now() };
  await tx.store.put(next);
  await tx.done;
  if (!opts.silent) emit();
  return next;
}

/**
 * Входит ли попытка в «точность»: оценка карточки — самооценка, отправка кейса (tag submit) —
 * не проверка ответа, а проверка данных в кейсе — проверка.
 */
export function isGradedAttempt(a: Attempt): boolean {
  return a.module !== 'cards' && !a.tags?.includes('submit');
}

export async function addAttempt(a: Attempt): Promise<void> {
  await (await db()).add('attempts', a);
  emit();
}

// ------------------------------------------------------------------ экспорт / импорт

export interface ProgressExport {
  app: 'analyst-trainer';
  version: 1;
  exportedAt: string;
  progress: TaskProgress[];
  attempts: Attempt[];
  settings?: unknown;
}

export async function exportProgress(settings: unknown): Promise<ProgressExport> {
  const d = await db();
  return {
    app: 'analyst-trainer',
    version: 1,
    exportedAt: new Date().toISOString(),
    progress: await d.getAll('progress'),
    attempts: await d.getAll('attempts'),
    settings,
  };
}

export function parseExport(raw: unknown): ProgressExport {
  const x = raw as Partial<ProgressExport>;
  if (!x || x.app !== 'analyst-trainer' || x.version !== 1) {
    throw new Error('Это не файл прогресса Analyst Trainer');
  }
  if (!Array.isArray(x.progress) || !Array.isArray(x.attempts)) throw new Error('Файл повреждён');
  for (const p of x.progress) {
    if (typeof p?.key !== 'string' || typeof p?.taskId !== 'string')
      throw new Error('Файл повреждён');
  }
  return x as ProgressExport;
}

/** Полностью заменяет прогресс данными из экспорта. */
export async function importProgress(data: ProgressExport): Promise<void> {
  const d = await db();
  const tx = d.transaction(['progress', 'attempts'], 'readwrite');
  await tx.objectStore('progress').clear();
  await tx.objectStore('attempts').clear();
  for (const p of data.progress) await tx.objectStore('progress').put(p);
  for (const a of data.attempts) {
    const { id: _id, ...rest } = a;
    void _id;
    await tx.objectStore('attempts').add(rest);
  }
  await tx.done;
  emit();
}

export async function resetProgress(): Promise<void> {
  const d = await db();
  const tx = d.transaction(['progress', 'attempts'], 'readwrite');
  await tx.objectStore('progress').clear();
  await tx.objectStore('attempts').clear();
  await tx.done;
  emit();
}
