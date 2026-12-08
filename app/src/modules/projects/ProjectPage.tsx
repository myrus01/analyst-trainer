import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { IconArrowLeft, IconCheck } from '../../components/icons';
import { Button, Card, LevelBadge, ProgressBar, Tag } from '../../components/ui';
import { cx } from '../../lib/cx';
import { updateProgress, type TaskProgress } from '../../lib/progress/db';
import { useProgressMap } from '../../lib/progress/hooks';
import { COMPANY_LABEL } from '../sql/types';
import { PROJECT_BY_ID, PROJECTS } from './content';
import {
  isFinished,
  isGithubUrl,
  readState,
  RESUME_SOFT_LIMIT,
  setStatus,
  stagesDone,
  statusBlocker,
  suggestDone,
  toggleStage,
  withState,
} from './state';
import { STATUS_LABEL, STATUSES, type Project, type ProjectState } from './types';
import { Inline, StatusChip } from './ui';

const dateRu = (ts: number) =>
  new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

export default function ProjectPage() {
  const { id } = useParams();
  const project = id ? PROJECT_BY_ID.get(id.toUpperCase()) : undefined;
  const progress = useProgressMap('projects');
  if (!project) {
    return (
      <div className="mx-auto max-w-xl text-center">
        <p className="text-lg">Проект не найден.</p>
        <Link
          to="/projects"
          className="mt-3 inline-block text-indigo-600 underline dark:text-indigo-400"
        >
          Ко всем проектам
        </Link>
      </div>
    );
  }
  if (!progress) {
    return (
      <div className="mx-auto h-64 max-w-5xl animate-pulse rounded-xl bg-slate-100 dark:bg-slate-900" />
    );
  }
  // key: при переходе к соседнему проекту поля ввода берут значения нового проекта
  return <ProjectView key={project.id} project={project} record={progress.get(project.id)} />;
}

function ProjectView({ project, record }: { project: Project; record?: TaskProgress }) {
  const state = readState(record, project);
  const idx = PROJECTS.findIndex((p) => p.id === project.id);
  const prev = PROJECTS[idx - 1];
  const next = PROJECTS[idx + 1];

  // поля ввода — локальные: запись в IndexedDB на каждое изменение, без прыжков курсора
  const [github, setGithub] = useState(state.github);
  const [resume, setResume] = useState(state.resume);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  const update = (fn: (s: ProjectState) => ProjectState) =>
    void updateProgress('projects', project.id, 0, (p) =>
      withState(p, fn(readState(p, project)), Date.now()),
    );

  const githubOk = isGithubUrl(github);
  const draftState: ProjectState = { ...state, github };
  const done = stagesDone(state, project);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(resume.trim());
      setCopied(true);
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* буфер обмена недоступен — текст можно выделить вручную */
    }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to="/projects"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <IconArrowLeft size={16} /> Проекты
        </Link>
        <div className="ml-auto flex items-center gap-2">
          {prev && (
            <Link
              to={`/projects/${prev.id}`}
              className="rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              title={prev.title}
            >
              ← {prev.id}
            </Link>
          )}
          {next && (
            <Link
              to={`/projects/${next.id}`}
              className="rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              title={next.title}
            >
              {next.id} →
            </Link>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <LevelBadge level={project.level} />
        <span className="font-mono text-sm text-slate-500">{project.id}</span>
        <h1 className="text-xl font-semibold md:text-2xl">{project.title}</h1>
        <StatusChip status={state.status} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        {project.companies.map((c) => (
          <Tag key={c}>{COMPANY_LABEL[c]}</Tag>
        ))}
        <span>Вакансии: {project.vacancies}</span>
        <span>·</span>
        <span>Показывает: {project.shows}</span>
      </div>

      <Card className="mt-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-semibold">Статус</h2>
          <div
            className="inline-flex flex-wrap rounded-lg border border-slate-200 p-0.5 dark:border-slate-700"
            role="group"
            aria-label="Статус проекта"
          >
            {STATUSES.map((s) => {
              const blocker = statusBlocker(draftState, s);
              const active = state.status === s;
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={active}
                  disabled={Boolean(blocker) && !active}
                  title={blocker ?? undefined}
                  // ссылка из поля уже записана (onChange) — транзакции IndexedDB идут по порядку
                  onClick={() =>
                    update((cur) => (statusBlocker(cur, s) ? cur : setStatus(cur, s, Date.now())))
                  }
                  className={cx(
                    'rounded-md px-3 py-1.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                    active
                      ? 'bg-indigo-600 font-medium text-white dark:bg-indigo-500'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
                  )}
                >
                  {STATUS_LABEL[s]}
                </button>
              );
            })}
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {[
              state.startedAt && `начат ${dateRu(state.startedAt)}`,
              state.doneAt && `готов ${dateRu(state.doneAt)}`,
              state.publishedAt && `опубликован ${dateRu(state.publishedAt)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
        {!githubOk && state.status !== 'published' && (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            «Опубликован» — после того как проект выложен: нужна ссылка на репозиторий GitHub (поле
            справа).
          </p>
        )}
      </Card>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-4">
          <Card>
            <h2 className="font-semibold">Бизнес-вопрос</h2>
            <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{project.question}</p>
          </Card>

          <Card>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-semibold">Этапы</h2>
              <span className="text-sm text-slate-500 tabular-nums dark:text-slate-400">
                {done}/{project.stages.length}
              </span>
            </div>
            <ProgressBar className="mt-2" value={done} max={project.stages.length} />
            <ul className="mt-3 space-y-1">
              {project.stages.map((st, i) => {
                const on = state.stages.includes(st.id);
                return (
                  <li key={st.id}>
                    <label
                      className={cx(
                        'flex cursor-pointer gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60',
                        on && 'text-slate-500 dark:text-slate-400',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => update((cur) => toggleStage(cur, st.id, Date.now()))}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600"
                      />
                      <span className="min-w-0">
                        <span className={cx('block text-sm font-medium', on && 'line-through')}>
                          {i + 1}. {st.title}
                        </span>
                        <span className="mt-0.5 block text-sm text-slate-500 dark:text-slate-400">
                          <Inline text={st.hint} />
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            {suggestDone(state, project) && (
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                <span className="min-w-0 flex-1">
                  Все этапы отмечены. Если критерии готовности ниже выполнены — проект можно
                  отметить готовым.
                </span>
                <Button
                  variant="success"
                  onClick={() => update((cur) => setStatus(cur, 'done', Date.now()))}
                >
                  <IconCheck size={16} /> Отметить готовым
                </Button>
              </div>
            )}
          </Card>

          <Card>
            <h2 className="font-semibold">Критерии готовности</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
              {project.done_criteria.map((c) => (
                <li key={c}>
                  <Inline text={c} />
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <h2 className="font-semibold">Папка и запуск</h2>
            <p className="mt-2 font-mono text-sm break-all">projects/{project.folder}</p>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs leading-relaxed text-slate-100">
              {[
                'pip install -r requirements.txt',
                'python data/get_data.py',
                'pytest',
                'jupyter lab',
              ].join('\n')}
            </pre>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Пока функции в <code>src/</code> не написаны, <code>pytest</code> красный. Подробности
              — в README проекта, раздел «Как запустить».
            </p>
            <h3 className="mt-4 text-sm font-semibold">Данные</h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{project.data}</p>
            <h3 className="mt-4 text-sm font-semibold">Навыки</h3>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {project.skills.map((s) => (
                <Tag key={s}>{s}</Tag>
              ))}
            </div>
          </Card>

          <Card>
            <label htmlFor="gh" className="font-semibold">
              Репозиторий на GitHub
            </label>
            <input
              id="gh"
              type="url"
              inputMode="url"
              spellCheck={false}
              placeholder="https://github.com/<логин>/<репозиторий>"
              value={github}
              onChange={(e) => {
                const v = e.target.value;
                setGithub(v);
                update((cur) => ({ ...cur, github: v.trim() }));
              }}
              className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-950"
            />
            {github.trim() && !githubOk && (
              <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                Нужна ссылка вида https://github.com/логин/репозиторий
              </p>
            )}
            {!githubOk && state.status === 'published' && (
              <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">
                Статус «Опубликован», а ссылки нет: стоит вернуть ссылку или сменить статус.
              </p>
            )}
            {githubOk && (
              <a
                href={github.trim()}
                target="_blank"
                rel="noreferrer noopener"
                className="mt-1.5 inline-block text-sm text-indigo-600 underline dark:text-indigo-400"
              >
                Открыть репозиторий ↗
              </a>
            )}
          </Card>

          <Card>
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="resume" className="font-semibold">
                Строка для резюме
              </label>
              <span
                className={cx(
                  'text-xs tabular-nums',
                  resume.length > RESUME_SOFT_LIMIT
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-500 dark:text-slate-400',
                )}
                title={`Ориентир — до ${RESUME_SOFT_LIMIT} символов`}
              >
                {resume.length}/{RESUME_SOFT_LIMIT}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Пишется самостоятельно, по итогам проекта: что сделано, каким методом и какой
              результат в цифрах из раздела «Результаты».
            </p>
            <textarea
              id="resume"
              rows={4}
              value={resume}
              onChange={(e) => {
                const v = e.target.value;
                setResume(v);
                update((cur) => ({ ...cur, resume: v }));
              }}
              className="mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button onClick={() => void copy()} disabled={!resume.trim()}>
                {copied ? (
                  <>
                    <IconCheck size={16} /> Скопировано
                  </>
                ) : (
                  'Скопировать'
                )}
              </Button>
              {resume.trim() && !isFinished(state.status) && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Проект ещё не отмечен готовым — цифры в строке стоит сверить с итогом.
                </span>
              )}
            </div>
          </Card>
        </div>
      </div>

      <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">
        Тренажёр, а не решебник: в каркасе нет решений — только вопросы, заглушки функций и тесты.
        Если этап не идёт — подсказка этапа выше и теория в разделах тренажёра (SQL, A/B, метрики).
      </p>
    </div>
  );
}
