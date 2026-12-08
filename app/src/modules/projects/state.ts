import type { TaskProgress } from '../../lib/progress/db';
import { STATUSES, type Project, type ProjectState, type ProjectStatus } from './types';

/** Длина строки для резюме, после которой стоит сокращать. */
export const RESUME_SOFT_LIMIT = 250;

export function emptyState(): ProjectState {
  return { status: 'todo', stages: [], github: '', resume: '' };
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** Состояние проекта из записи прогресса. Мусор из импортированного файла не роняет страницу. */
export function readState(p: TaskProgress | undefined, project?: Project): ProjectState {
  const raw = p?.project as Partial<ProjectState> | undefined;
  if (!raw || typeof raw !== 'object') return emptyState();
  const known = project ? new Set(project.stages.map((s) => s.id)) : undefined;
  const stages = Array.isArray(raw.stages)
    ? raw.stages.filter((s): s is string => typeof s === 'string' && (!known || known.has(s)))
    : [];
  const state: ProjectState = {
    status: STATUSES.includes(raw.status as ProjectStatus) ? (raw.status as ProjectStatus) : 'todo',
    stages: [...new Set(stages)],
    github: typeof raw.github === 'string' ? raw.github : '',
    resume: typeof raw.resume === 'string' ? raw.resume : '',
  };
  const startedAt = num(raw.startedAt);
  const doneAt = num(raw.doneAt);
  const publishedAt = num(raw.publishedAt);
  if (startedAt !== undefined) state.startedAt = startedAt;
  if (doneAt !== undefined) state.doneAt = doneAt;
  if (publishedAt !== undefined) state.publishedAt = publishedAt;
  return state;
}

export const isFinished = (status: ProjectStatus) => status === 'done' || status === 'published';

/** Отметить или снять этап; первая отметка переводит проект из «не начат» в «в работе». */
export function toggleStage(s: ProjectState, stageId: string, now: number): ProjectState {
  const on = !s.stages.includes(stageId);
  const next: ProjectState = {
    ...s,
    stages: on ? [...s.stages, stageId] : s.stages.filter((x) => x !== stageId),
  };
  if (on && s.status === 'todo') {
    next.status = 'active';
    next.startedAt ??= now;
  }
  return next;
}

export function stagesDone(s: ProjectState, project: Project): number {
  return project.stages.filter((st) => s.stages.includes(st.id)).length;
}

/** Все этапы отмечены, а проект ещё не отмечен готовым — стоит предложить. */
export function suggestDone(s: ProjectState, project: Project): boolean {
  return !isFinished(s.status) && stagesDone(s, project) === project.stages.length;
}

/** Ссылка на репозиторий (или папку в нём) на github.com. */
export function isGithubUrl(url: string): boolean {
  return /^https?:\/\/(www\.)?github\.com\/[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]+(?:\/\S*)?$/.test(
    url.trim(),
  );
}

/** Почему статус сейчас поставить нельзя; null — можно. */
export function statusBlocker(s: ProjectState, status: ProjectStatus): string | null {
  if (status === 'published' && !isGithubUrl(s.github)) {
    return 'Чтобы отметить проект опубликованным, добавь ссылку на репозиторий GitHub.';
  }
  return null;
}

/**
 * Ручная смена статуса. Отметки времени соответствуют статусу: при возврате на шаг назад
 * (например, «готов» → «в работе») дата готовности стирается, при повторной отметке ставится новая.
 */
export function setStatus(s: ProjectState, status: ProjectStatus, now: number): ProjectState {
  const rank = STATUSES.indexOf(status);
  const next: ProjectState = { status, stages: s.stages, github: s.github, resume: s.resume };
  if (rank >= 1) next.startedAt = s.startedAt ?? now;
  if (rank >= 2) next.doneAt = s.doneAt ?? now;
  if (rank >= 3) next.publishedAt = s.publishedAt ?? now;
  return next;
}

/** Запись прогресса с новым состоянием проекта: готовый или опубликованный проект — «решён». */
export function withState(p: TaskProgress, state: ProjectState, now: number): TaskProgress {
  const next: TaskProgress = {
    ...p,
    project: state,
    status: isFinished(state.status) ? 'solved' : 'started',
  };
  if (next.status === 'solved') next.solvedAt = state.doneAt ?? p.solvedAt ?? now;
  else delete next.solvedAt;
  return next;
}

export function countByStatus(states: ProjectState[]): Record<ProjectStatus, number> {
  const out: Record<ProjectStatus, number> = { todo: 0, active: 0, done: 0, published: 0 };
  for (const s of states) out[s.status]++;
  return out;
}
