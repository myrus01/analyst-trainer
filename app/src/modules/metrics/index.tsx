import { useSearchParams } from 'react-router-dom';
import { cx } from '../../lib/cx';
import { useProgressMap } from '../../lib/progress/hooks';
import { CARDS, METRIC_TASKS } from './content';
import { DeckTab } from './DeckTab';
import { TasksTab } from './TasksTab';
import { TreeTab } from './TreeTab';

type Tab = 'cards' | 'tasks' | 'tree';

const TABS: { id: Tab; label: string }[] = [
  { id: 'cards', label: 'Карточки' },
  { id: 'tasks', label: 'Задачи на расчёт' },
  { id: 'tree', label: 'Дерево метрик' },
];

export default function MetricsPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: Tab = raw === 'tasks' || raw === 'tree' ? raw : 'cards';
  const cards = useProgressMap('cards');
  const tasks = useProgressMap('metrics');
  const counters: Record<Tab, string | null> = {
    cards: `${[...(cards?.values() ?? [])].filter((p) => p.status === 'solved').length}/${CARDS.length}`,
    tasks: `${METRIC_TASKS.filter((t) => tasks?.get(t.id)?.status === 'solved').length}/${METRIC_TASKS.length}`,
    tree: null,
  };

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-2xl font-semibold">Метрики</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
        Словарь продуктовых и маркетинговых метрик с интервальным повторением, расчёт метрик по
        датасетам и дерево, на котором видно, как один множитель двигает итог.
      </p>

      <div
        className="mt-5 flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800"
        role="tablist"
        aria-label="Разделы модуля «Метрики»"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setParams(t.id === 'cards' ? {} : { tab: t.id }, { replace: true })}
            className={cx(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors',
              tab === t.id
                ? 'border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-indigo-300'
                : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
            )}
          >
            {t.label}
            {counters[t.id] && (
              <span className="ml-1.5 text-xs text-slate-400 tabular-nums">{counters[t.id]}</span>
            )}
          </button>
        ))}
      </div>

      <div className="mt-5" role="tabpanel">
        {tab === 'cards' && <DeckTab />}
        {tab === 'tasks' && <TasksTab />}
        {tab === 'tree' && <TreeTab />}
      </div>
    </div>
  );
}
