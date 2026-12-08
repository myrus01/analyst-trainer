import { Link, useSearchParams } from 'react-router-dom';
import { IconChevron, IconClock } from '../../components/icons';
import { StatusDot } from '../../components/StatusDot';
import { Card, ProgressBar, Tag } from '../../components/ui';
import { useProgressMap } from '../../lib/progress/hooks';
import { COMPANY_LABEL } from '../sql/types';
import { CASES } from './content';
import { CASE_MAX_SCORE } from './grading';
import { KIND_LABEL, type CaseKind } from './types';

type Filter = 'kaspi' | 'zimran' | CaseKind;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'kaspi', label: COMPANY_LABEL.kaspi },
  { id: 'zimran', label: COMPANY_LABEL.zimran },
  { id: 'data', label: 'На данных' },
  { id: 'open', label: 'Разбор' },
];

export default function CasesPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('filter');
  const filter = FILTERS.some((f) => f.id === raw) ? (raw as Filter) : null;
  const progress = useProgressMap('cases');
  const done = CASES.filter((c) => progress?.get(c.id)?.status === 'solved');
  const avg = done.length
    ? Math.round(done.reduce((s, c) => s + (progress?.get(c.id)?.score ?? 0), 0) / done.length)
    : null;
  const list = filter
    ? CASES.filter((c) => c.source_company === filter || c.kind === filter)
    : CASES;
  const count = (f: Filter) => CASES.filter((c) => c.source_company === f || c.kind === f).length;

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-semibold">Продуктовые кейсы</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
        Ситуация, данные и таймер — как на собеседовании. Ответ пишется по семи разделам; после
        отправки открываются рубрика самопроверки и эталонный разбор.
      </p>

      <Card className="mt-5 flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1 basis-80 text-sm text-slate-600 dark:text-slate-300">
          Балл за кейс — из 100: доля пунктов рубрики, которые есть в ответе. В кейсах на данных ещё
          автопроверка сегмента и дат: до 30 баллов (−10 за каждую неудачную проверку, минимум 10) +
          70 × доля рубрики. Засчитывается первое прохождение, повторные — тренировка.
        </div>
        <div className="w-full sm:w-56">
          <div className="flex justify-between text-sm">
            <span>
              Разобрано <b>{done.length}</b> из {CASES.length}
            </span>
            <span className="text-slate-500 tabular-nums">
              {avg === null ? '' : `в среднем ${avg}/${CASE_MAX_SCORE}`}
            </span>
          </div>
          <ProgressBar className="mt-2" value={done.length} max={CASES.length} />
        </div>
      </Card>

      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <Tag active={filter === null} onClick={() => setParams({}, { replace: true })}>
          Все · {CASES.length}
        </Tag>
        {FILTERS.map((f) => (
          <Tag
            key={f.id}
            active={filter === f.id}
            onClick={() => setParams({ filter: f.id }, { replace: true })}
          >
            {f.label} · {count(f.id)}
          </Tag>
        ))}
      </div>

      <ul className="mt-4 space-y-2">
        {list.map((c) => {
          const p = progress?.get(c.id);
          return (
            <li key={c.id}>
              <Link
                to={`/cases/${c.id}`}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30"
              >
                <StatusDot p={p} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    <span className="mr-2 font-mono text-xs text-slate-500">{c.id}</span>
                    {c.title}
                  </span>
                  <span className="mt-1 block truncate text-xs text-slate-500 dark:text-slate-400">
                    {c.summary}
                  </span>
                </span>
                <span className="hidden items-center gap-1 md:flex">
                  <Tag>{COMPANY_LABEL[c.source_company]}</Tag>
                  <Tag>{KIND_LABEL[c.kind]}</Tag>
                </span>
                <span className="hidden w-16 items-center justify-end gap-1 text-xs text-slate-500 tabular-nums sm:flex dark:text-slate-400">
                  <IconClock size={13} /> {c.minutes} мин
                </span>
                <span className="w-14 text-right font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {p?.status === 'solved' ? p.score : '–'}/{CASE_MAX_SCORE}
                </span>
                <IconChevron size={16} className="shrink-0 text-slate-400" />
              </Link>
            </li>
          );
        })}
      </ul>

      <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
        Свой кейс: <code>src/content/cases/&lt;ID&gt;.json</code> с открытым <code>solution</code>{' '}
        (рубрика, разбор, для кейса на данных — ответы и эталонный SQL), затем{' '}
        <code>npm run seal:cases</code> — скрипт сверит SQL с ответами и зашифрует разбор.
      </p>
    </div>
  );
}
