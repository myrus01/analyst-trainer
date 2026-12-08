import { describe, expect, it } from 'vitest';
import { blankProgress, type TaskProgress } from '../../lib/progress/db';
import {
  countByStatus,
  emptyState,
  isGithubUrl,
  readState,
  setStatus,
  stagesDone,
  statusBlocker,
  suggestDone,
  toggleStage,
  withState,
} from './state';
import type { Project, ProjectState } from './types';

const project: Project = {
  id: 'B1',
  level: 'B',
  order: 3,
  title: 'Когорты',
  folder: 'B1_cohort_retention',
  summary: '',
  vacancies: '',
  shows: '',
  companies: ['kaspi'],
  data: '',
  question: '',
  skills: [],
  stages: [
    { id: 'data', title: 'Данные', hint: '' },
    { id: 'sql', title: 'SQL', hint: '' },
    { id: 'report', title: 'Отчёт', hint: '' },
  ],
  done_criteria: ['pytest зелёный'],
};

const record = (project?: unknown): TaskProgress =>
  ({ ...blankProgress('projects', 'B1', 0), project }) as TaskProgress;

describe('состояние проекта', () => {
  it('нет записи — проект не начат', () => {
    expect(readState(undefined)).toEqual(emptyState());
    expect(readState(record())).toEqual(emptyState());
  });

  it('мусор из импортированного файла не роняет страницу', () => {
    const s = readState(
      record({ status: 'wat', stages: ['sql', 7, 'sql', 'ghost'], github: 5, startedAt: 'x' }),
      project,
    );
    expect(s).toEqual({ status: 'todo', stages: ['sql'], github: '', resume: '' });
  });

  it('первая отметка этапа переводит проект в работу; снятие отметки статус не трогает', () => {
    const a = toggleStage(emptyState(), 'data', 100);
    expect(a).toMatchObject({ status: 'active', stages: ['data'], startedAt: 100 });
    const b = toggleStage(a, 'sql', 200);
    expect(b.startedAt).toBe(100);
    const c = toggleStage(toggleStage(b, 'data', 300), 'sql', 300);
    expect(c).toMatchObject({ status: 'active', stages: [] });
  });

  it('все этапы отмечены — предлагается отметить готовым', () => {
    let s = emptyState();
    for (const st of project.stages) s = toggleStage(s, st.id, 1);
    expect(stagesDone(s, project)).toBe(3);
    expect(suggestDone(s, project)).toBe(true);
    expect(suggestDone(setStatus(s, 'done', 2), project)).toBe(false);
  });

  it('статусы и отметки времени', () => {
    const done = setStatus(emptyState(), 'done', 10);
    expect(done).toMatchObject({ status: 'done', startedAt: 10, doneAt: 10 });
    expect(done.publishedAt).toBeUndefined();

    const pub = setStatus({ ...done, github: 'https://github.com/me/cohorts' }, 'published', 20);
    expect(pub).toMatchObject({ startedAt: 10, doneAt: 10, publishedAt: 20 });

    const back = setStatus(pub, 'active', 30);
    expect(back).toMatchObject({ status: 'active', startedAt: 10 });
    expect(back.doneAt).toBeUndefined();
    expect(back.publishedAt).toBeUndefined();
    expect(back.github).toBe('https://github.com/me/cohorts');

    expect(setStatus(back, 'todo', 40).startedAt).toBeUndefined();
  });

  it('опубликовать можно только со ссылкой на GitHub', () => {
    expect(statusBlocker(emptyState(), 'published')).toMatch(/GitHub/);
    expect(statusBlocker(emptyState(), 'done')).toBeNull();
    const s: ProjectState = { ...emptyState(), github: 'https://github.com/me/repo' };
    expect(statusBlocker(s, 'published')).toBeNull();
  });

  it('ссылки на GitHub', () => {
    for (const ok of [
      'https://github.com/me/cohort-retention',
      'http://github.com/me/repo/',
      'https://www.github.com/Me-2/repo.name',
      'https://github.com/me/portfolio/tree/main/B1_cohort_retention',
      '  https://github.com/me/repo  ',
    ]) {
      expect(isGithubUrl(ok), ok).toBe(true);
    }
    for (const bad of [
      '',
      'github.com/me/repo',
      'https://github.com/me',
      'https://gitlab.com/me/repo',
      'https://github.com.evil.io/me/repo',
      'https://github.com/-me/repo',
      'javascript:alert(1)//github.com/me/repo',
    ]) {
      expect(isGithubUrl(bad), bad).toBe(false);
    }
  });

  it('готовый и опубликованный проект — «решён» в прогрессе', () => {
    const p = record();
    const active = withState(p, toggleStage(emptyState(), 'data', 5), 5);
    expect(active.status).toBe('started');
    expect(active.solvedAt).toBeUndefined();

    const done = withState(active, setStatus(active.project!, 'done', 9), 9);
    expect(done).toMatchObject({ status: 'solved', solvedAt: 9 });

    const reopened = withState(done, setStatus(done.project!, 'active', 12), 12);
    expect(reopened.status).toBe('started');
    expect(reopened.solvedAt).toBeUndefined();
  });

  it('счётчики по статусам', () => {
    const states = [
      emptyState(),
      setStatus(emptyState(), 'active', 1),
      setStatus(emptyState(), 'done', 1),
      setStatus(emptyState(), 'done', 1),
    ];
    expect(countByStatus(states)).toEqual({ todo: 1, active: 1, done: 2, published: 0 });
  });
});
