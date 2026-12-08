import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { StatusDot } from '../../components/StatusDot';
import { Card, LevelBadge, ProgressBar, Tag } from '../../components/ui';
import { cx } from '../../lib/cx';
import type { TaskProgress } from '../../lib/progress/db';
import { useProgressMap } from '../../lib/progress/hooks';
import { COMPANY_LABEL, LEVELS } from '../sql/types';
import { PROB_MAX_POINTS, PROB_TEMPLATES } from './templates';
import { PROB_POINTS, PROB_TOPICS, type ProbTemplate, type ProbTopic } from './types';

type StatusFilter = 'all' | 'todo' | 'solved';

function TemplateRow({ tpl, p }: { tpl: ProbTemplate; p?: TaskProgress }) {
  return (
    <li>
      <Link
        to={`/probability/${tpl.id}`}
        className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30"
      >
        <StatusDot p={p} />
        <span className="w-9 font-mono text-xs text-slate-500">{tpl.id}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{tpl.title}</span>
          <span className="mt-1 hidden flex-wrap gap-1 sm:flex">
            {tpl.kind === 'choice' && <Tag>выбор вариантов</Tag>}
            {tpl.tags.map((t) => (
              <Tag key={t}>{t}</Tag>
            ))}
          </span>
        </span>
        <span className="hidden text-xs text-slate-500 md:inline dark:text-slate-400">
          {COMPANY_LABEL[tpl.source_company]}
        </span>
        <span className="w-14 text-right font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {p && p.score > 0 ? p.score : '–'}/{PROB_POINTS[tpl.level]}
        </span>
        <LevelBadge level={tpl.level} />
      </Link>
    </li>
  );
}

export default function ProbabilityPage() {
  const [params, setParams] = useSearchParams();
  const progress = useProgressMap('probability');
  const level = params.get('level') ?? 'all';
  const status = (params.get('status') ?? 'all') as StatusFilter;
  const topic = (params.get('topic') ?? 'all') as ProbTopic | 'all';

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value === 'all') next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const filtered = useMemo(
    () =>
      PROB_TEMPLATES.filter((t) => {
        if (level !== 'all' && t.level !== level) return false;
        if (topic !== 'all' && t.topic !== topic) return false;
        const solved = progress?.get(t.id)?.status === 'solved';
        if (status === 'solved' && !solved) return false;
        if (status === 'todo' && solved) return false;
        return true;
      }),
    [level, topic, status, progress],
  );

  const solvedCount = PROB_TEMPLATES.filter((t) => progress?.get(t.id)?.status === 'solved').length;
  const points = PROB_TEMPLATES.reduce((s, t) => s + (progress?.get(t.id)?.score ?? 0), 0);

  const selectCls =
    'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900';

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold">Теорвер и статистика</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {PROB_TEMPLATES.length} шаблонов задач: числа меняются при каждом открытии, поэтому
            ответ не выучить. Разбор по шагам открывается только после попытки.
          </p>
        </div>
        <Card className="w-full p-3 sm:w-64">
          <div className="flex justify-between text-sm">
            <span>
              Решено <b>{solvedCount}</b> из {PROB_TEMPLATES.length}
            </span>
            <span className="text-slate-500">
              {points}/{PROB_MAX_POINTS} б.
            </span>
          </div>
          <ProgressBar className="mt-2" value={solvedCount} max={PROB_TEMPLATES.length} />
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
                {l === 'all'
                  ? PROB_TEMPLATES.length
                  : PROB_TEMPLATES.filter((t) => t.level === l).length}
              </span>
            </button>
          ))}
        </div>
        <select
          className={selectCls}
          value={topic}
          onChange={(e) => set('topic', e.target.value)}
          aria-label="Тема"
        >
          <option value="all">Все темы</option>
          {PROB_TOPICS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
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
      </div>

      <div className="mt-6 space-y-7">
        {PROB_TOPICS.map((tp) => {
          const items = filtered.filter((t) => t.topic === tp.id);
          if (items.length === 0) return null;
          const all = PROB_TEMPLATES.filter((t) => t.topic === tp.id);
          const done = all.filter((t) => progress?.get(t.id)?.status === 'solved').length;
          return (
            <section key={tp.id}>
              <div className="flex items-center gap-3">
                <h2 className="font-semibold">{tp.label}</h2>
                <ProgressBar className="max-w-32 flex-1" value={done} max={all.length} />
                <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {done}/{all.length}
                </span>
              </div>
              <ul className="mt-3 space-y-2">
                {items.map((t) => (
                  <TemplateRow key={t.id} tpl={t} p={progress?.get(t.id)} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {filtered.length === 0 && (
        <p className="mt-8 text-center text-sm text-slate-500">
          Под фильтры не попала ни одна задача.
        </p>
      )}

      <p className="mt-8 text-xs text-slate-500 dark:text-slate-400">
        Баллы за вариант: A — 10, B — 20, C — 30; подсказка −20%, каждая неверная попытка −25% (не
        ниже половины), после просмотра разбора вариант не оценивается — возьми новые числа и реши
        самостоятельно. В зачёт идёт лучший вариант.
      </p>
    </div>
  );
}
