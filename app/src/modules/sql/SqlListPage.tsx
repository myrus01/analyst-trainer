import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { StatusDot } from '../../components/StatusDot';
import { Card, LevelBadge, ProgressBar, Tag } from '../../components/ui';
import { cx } from '../../lib/cx';
import type { TaskProgress } from '../../lib/progress/db';
import { useProgressMap } from '../../lib/progress/hooks';
import { ALL_TAGS, SQL_TASKS } from './tasks';
import { COMPANY_LABEL, LEVEL_POINTS, LEVELS, type Company, type SqlTask } from './types';

type StatusFilter = 'all' | 'todo' | 'solved';

function TaskRow({ task, p }: { task: SqlTask; p?: TaskProgress }) {
  return (
    <li>
      <Link
        to={`/sql/${task.id}`}
        className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30"
      >
        <StatusDot p={p} />
        <span className="w-9 font-mono text-xs text-slate-500">{task.id}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{task.title}</span>
          <span className="mt-1 hidden flex-wrap gap-1 sm:flex">
            {task.tags.map((t) => (
              <Tag key={t}>{t}</Tag>
            ))}
          </span>
        </span>
        <span className="hidden text-xs text-slate-500 md:inline dark:text-slate-400">
          {COMPANY_LABEL[task.source_company]}
        </span>
        <span className="w-14 text-right font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {p?.status === 'solved' ? p.score : '–'}/{LEVEL_POINTS[task.level]}
        </span>
        <LevelBadge level={task.level} />
      </Link>
    </li>
  );
}

export default function SqlListPage() {
  const [params, setParams] = useSearchParams();
  const progress = useProgressMap('sql');
  const level = params.get('level') ?? 'all';
  const status = (params.get('status') ?? 'all') as StatusFilter;
  const company = params.get('company') ?? 'all';
  const tags = params.getAll('tag');
  const q = (params.get('q') ?? '').trim().toLowerCase();

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null || value === 'all' || value === '') next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };
  const toggleTag = (tag: string) => {
    const next = new URLSearchParams(params);
    const cur = next.getAll('tag');
    next.delete('tag');
    for (const t of cur.includes(tag) ? cur.filter((x) => x !== tag) : [...cur, tag])
      next.append('tag', t);
    setParams(next, { replace: true });
  };

  const filtered = useMemo(
    () =>
      SQL_TASKS.filter((t) => {
        if (level !== 'all' && t.level !== level) return false;
        if (company !== 'all' && t.source_company !== company) return false;
        if (tags.length && !t.tags.some((x) => tags.includes(x))) return false;
        const solved = progress?.get(t.id)?.status === 'solved';
        if (status === 'solved' && !solved) return false;
        if (status === 'todo' && solved) return false;
        if (q && !`${t.id} ${t.title} ${t.tags.join(' ')}`.toLowerCase().includes(q)) return false;
        return true;
      }),
    [level, company, tags, status, q, progress],
  );

  const solvedCount = SQL_TASKS.filter((t) => progress?.get(t.id)?.status === 'solved').length;
  const points = [...(progress?.values() ?? [])].reduce(
    (s, p) => s + (p.status === 'solved' ? p.score : 0),
    0,
  );
  const maxPoints = SQL_TASKS.reduce((s, t) => s + LEVEL_POINTS[t.level], 0);

  const selectCls =
    'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900';

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">SQL-тренажёр</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {SQL_TASKS.length} задач на данных маркетплейса и подписочного приложения. Запросы
            выполняются в браузере (DuckDB).
          </p>
        </div>
        <Card className="w-full p-3 sm:w-64">
          <div className="flex justify-between text-sm">
            <span>
              Решено <b>{solvedCount}</b> из {SQL_TASKS.length}
            </span>
            <span className="text-slate-500">
              {points}/{maxPoints} б.
            </span>
          </div>
          <ProgressBar className="mt-2" value={solvedCount} max={SQL_TASKS.length} />
        </Card>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div
          className="inline-flex rounded-lg border border-slate-300 p-0.5 dark:border-slate-700"
          role="group"
          aria-label="Уровень"
        >
          {['all', ...LEVELS].map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => set('level', l)}
              aria-pressed={level === l}
              className={cx(
                'rounded-md px-3 py-1 text-sm',
                level === l
                  ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-800',
              )}
            >
              {l === 'all' ? 'Все' : l}
              <span className="ml-1 text-xs opacity-70">
                {l === 'all' ? SQL_TASKS.length : SQL_TASKS.filter((t) => t.level === l).length}
              </span>
            </button>
          ))}
        </div>
        <select
          className={selectCls}
          value={status}
          onChange={(e) => set('status', e.target.value)}
          aria-label="Статус"
        >
          <option value="all">Все статусы</option>
          <option value="todo">Нерешённые</option>
          <option value="solved">Решённые</option>
        </select>
        <select
          className={selectCls}
          value={company}
          onChange={(e) => set('company', e.target.value)}
          aria-label="Компания"
        >
          <option value="all">Все компании</option>
          {(Object.keys(COMPANY_LABEL) as Company[]).map((c) => (
            <option key={c} value={c}>
              {COMPANY_LABEL[c]}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={params.get('q') ?? ''}
          onChange={(e) => set('q', e.target.value)}
          placeholder="Поиск…"
          className={cx(selectCls, 'min-w-0 flex-1 sm:max-w-60')}
          aria-label="Поиск по задачам"
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Теги">
        {ALL_TAGS.map((t) => (
          <Tag key={t} active={tags.includes(t)} onClick={() => toggleTag(t)}>
            {t}
          </Tag>
        ))}
        {tags.length > 0 && (
          <button
            type="button"
            className="px-2 text-xs text-slate-500 underline"
            onClick={() => {
              const next = new URLSearchParams(params);
              next.delete('tag');
              setParams(next, { replace: true });
            }}
          >
            сбросить теги
          </button>
        )}
      </div>

      <ul className="mt-5 space-y-2">
        {filtered.map((t) => (
          <TaskRow key={t.id} task={t} p={progress?.get(t.id)} />
        ))}
      </ul>
      {filtered.length === 0 && (
        <p className="mt-8 text-center text-sm text-slate-500">
          Под фильтры не попала ни одна задача.
        </p>
      )}
    </div>
  );
}
