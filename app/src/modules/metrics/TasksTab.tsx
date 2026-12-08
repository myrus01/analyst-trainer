import { Link, useSearchParams } from 'react-router-dom';
import { IconChevron } from '../../components/icons';
import { StatusDot } from '../../components/StatusDot';
import { Card, LevelBadge, ProgressBar, Tag } from '../../components/ui';
import { useProgressMap } from '../../lib/progress/hooks';
import { COMPANY_LABEL, LEVEL_POINTS, LEVELS, type Level } from '../sql/types';
import { CARD_BY_ID, METRIC_MAX_POINTS, METRIC_TASKS } from './content';

export function TasksTab() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('level');
  const level = LEVELS.includes(raw as Level) ? (raw as Level) : null;
  const progress = useProgressMap('metrics');
  const solved = METRIC_TASKS.filter((t) => progress?.get(t.id)?.status === 'solved').length;
  const points = METRIC_TASKS.reduce((s, t) => s + (progress?.get(t.id)?.score ?? 0), 0);
  const list = level ? METRIC_TASKS.filter((t) => t.level === level) : METRIC_TASKS;
  const setLevel = (l: Level | null) =>
    setParams(l ? { tab: 'tasks', level: l } : { tab: 'tasks' }, { replace: true });
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1 basis-80 text-sm text-slate-600 dark:text-slate-300">
          Посчитай метрику по датасету: в условии — точное определение, рядом — SQL-консоль. Ответ —
          число; проверка с допуском (обычно ±0,05 п.п. или ±0,1%). Как и в SQL-тренажёре: подсказки
          снижают баллы, эталон без «сдаюсь» открывается после трёх неудачных проверок.
        </div>
        <div className="w-full sm:w-56">
          <div className="flex justify-between text-sm">
            <span>
              Решено <b>{solved}</b> из {METRIC_TASKS.length}
            </span>
            <span className="text-slate-500 tabular-nums">
              {points}/{METRIC_MAX_POINTS} б.
            </span>
          </div>
          <ProgressBar className="mt-2" value={solved} max={METRIC_TASKS.length} />
        </div>
      </Card>
      <div className="flex flex-wrap items-center gap-1.5">
        <Tag active={level === null} onClick={() => setLevel(null)}>
          Все уровни
        </Tag>
        {LEVELS.map((l) => (
          <Tag key={l} active={level === l} onClick={() => setLevel(l)}>
            {l} · {METRIC_TASKS.filter((t) => t.level === l).length}
          </Tag>
        ))}
      </div>
      <ul className="space-y-2">
        {list.map((t) => {
          const p = progress?.get(t.id);
          return (
            <li key={t.id}>
              <Link
                to={`/metrics/task/${t.id}`}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30"
              >
                <StatusDot p={p} />
                <LevelBadge level={t.level} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    <span className="mr-2 font-mono text-xs text-slate-500">{t.id}</span>
                    {t.title}
                  </span>
                  <span className="mt-1 block truncate text-xs text-slate-500 dark:text-slate-400">
                    {COMPANY_LABEL[t.source_company]} · {t.tables.join(', ')}
                  </span>
                </span>
                <span className="hidden gap-1 lg:flex">
                  {t.cards.map((c) => (
                    <Tag key={c}>{CARD_BY_ID.get(c)?.term ?? c}</Tag>
                  ))}
                </span>
                <span className="w-14 text-right font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {p?.status === 'solved' ? p.score : '–'}/{LEVEL_POINTS[t.level]}
                </span>
                <IconChevron size={16} className="shrink-0 text-slate-400" />
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Своя задача: <code>src/content/metrics/tasks/&lt;ID&gt;.json</code> с открытым{' '}
        <code>solution.sql</code>, затем <code>npm run seal:metrics</code> — скрипт посчитает
        эталонные ответы на данных и зашифрует их.
      </p>
    </div>
  );
}
