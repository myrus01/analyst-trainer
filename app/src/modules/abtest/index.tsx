import { lazy, Suspense } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { IconChevron } from '../../components/icons';
import { StatusDot } from '../../components/StatusDot';
import { Card, ProgressBar, Spinner, Tag } from '../../components/ui';
import { cx } from '../../lib/cx';
import { useProgressMap } from '../../lib/progress/hooks';
import { AB_MAX_SCORE, EXPERIMENTS } from './experiments';

// графики (Recharts) — отдельным чанком, только для калькулятора и симулятора
const Calculator = lazy(() => import('./Calculator'));
const Simulator = lazy(() => import('./Simulator'));

type Tab = 'calc' | 'sim' | 'exp';

const TABS: { id: Tab; label: string }[] = [
  { id: 'calc', label: 'Калькулятор' },
  { id: 'sim', label: 'Симулятор' },
  { id: 'exp', label: 'Эксперименты' },
];

function ExperimentsList() {
  const progress = useProgressMap('abtest');
  const solved = EXPERIMENTS.filter((e) => progress?.get(e.id)?.status === 'solved').length;
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1 text-sm text-slate-600 dark:text-slate-300">
          Четыре эксперимента из сгенерированных данных. Для каждого — бриф с точными определениями
          метрик, SQL-консоль, калькуляторы статистики и чек-лист: SRM, выбор теста, эффект с ДИ,
          контрметрика, решение. Числа сверяются с запечатанным эталоном, разбор открывается после
          первой проверки.
        </div>
        <div className="w-full sm:w-56">
          <div className="flex justify-between text-sm">
            <span>
              Разобрано <b>{solved}</b> из {EXPERIMENTS.length}
            </span>
          </div>
          <ProgressBar className="mt-2" value={solved} max={EXPERIMENTS.length} />
        </div>
      </Card>
      <ul className="space-y-2">
        {EXPERIMENTS.map((e) => {
          const p = progress?.get(e.id);
          return (
            <li key={e.id}>
              <Link
                to={`/ab/${e.id}`}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30"
              >
                <StatusDot p={p} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    <span className="mr-2 font-mono text-xs text-slate-500">{e.id}</span>
                    {e.title}
                  </span>
                  <span className="mt-1 block truncate text-xs text-slate-500 dark:text-slate-400">
                    {e.summary}
                  </span>
                </span>
                <span className="hidden gap-1 xl:flex">
                  {e.tables.map((t) => (
                    <Tag key={t}>{t}</Tag>
                  ))}
                </span>
                <span className="w-16 text-right font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {p && p.checks > 0 ? p.score : '–'}/{AB_MAX_SCORE}
                </span>
                <IconChevron size={16} className="shrink-0 text-slate-400" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function AbTestPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: Tab = raw === 'sim' || raw === 'exp' ? raw : 'calc';
  const progress = useProgressMap('abtest');
  const solved = EXPERIMENTS.filter((e) => progress?.get(e.id)?.status === 'solved').length;

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-2xl font-semibold">A/B-лаборатория</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
        Дизайн эксперимента, интуиция про мощность и «подглядывание», разбор реальных (почти)
        тестов. Вся статистика считается в браузере собственной реализацией, сверенной со
        scipy/statsmodels.
      </p>

      <div
        className="mt-5 flex gap-1 border-b border-slate-200 dark:border-slate-800"
        role="tablist"
        aria-label="Разделы лаборатории"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setParams(t.id === 'calc' ? {} : { tab: t.id }, { replace: true })}
            className={cx(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors',
              tab === t.id
                ? 'border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-indigo-300'
                : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
            )}
          >
            {t.label}
            {t.id === 'exp' && (
              <span className="ml-1.5 text-xs text-slate-400 tabular-nums">
                {solved}/{EXPERIMENTS.length}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="mt-5" role="tabpanel">
        <Suspense
          fallback={
            <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
              <Spinner /> Загрузка…
            </div>
          }
        >
          {tab === 'calc' && <Calculator />}
          {tab === 'sim' && <Simulator />}
          {tab === 'exp' && <ExperimentsList />}
        </Suspense>
      </div>
    </div>
  );
}
