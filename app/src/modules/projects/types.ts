import type { Company, Level } from '../sql/types';

/** Статус портфолио-проекта: не начат → в работе → готов → опубликован. */
export type ProjectStatus = 'todo' | 'active' | 'done' | 'published';

export const STATUSES: ProjectStatus[] = ['todo', 'active', 'done', 'published'];

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  todo: 'Не начат',
  active: 'В работе',
  done: 'Готов',
  published: 'Опубликован',
};

export interface ProjectStage {
  id: string;
  title: string;
  /** Что сделать на этапе — без решения. */
  hint: string;
}

/**
 * Каркас проекта — content/projects/<ID>.json. Файлы генерируются вместе с папкой projects/<folder>/,
 * поэтому этапы здесь и в README проекта совпадают.
 */
export interface Project {
  id: string;
  level: Level;
  order: number;
  title: string;
  /** Папка в projects/ репозитория. */
  folder: string;
  /** Одна строка для карточки. */
  summary: string;
  /** Для каких вакансий, как в ТЗ. */
  vacancies: string;
  /** Что проект показывает работодателю. */
  shows: string;
  companies: Exclude<Company, 'general'>[];
  /** Коротко: какие данные. */
  data: string;
  question: string;
  skills: string[];
  stages: ProjectStage[];
  done_criteria: string[];
}

/** Состояние проекта у пользователя — хранится в записи прогресса (модуль projects), поле project. */
export interface ProjectState {
  status: ProjectStatus;
  /** id отмеченных этапов. */
  stages: string[];
  github: string;
  /** Строка для резюме — пишется самостоятельно после завершения. */
  resume: string;
  startedAt?: number;
  doneAt?: number;
  publishedAt?: number;
}
