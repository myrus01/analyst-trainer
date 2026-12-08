import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { IconArrowLeft, IconCheck } from '../../components/icons';
import { Button, Card, ProgressBar, Spinner } from '../../components/ui';
import { cx } from '../../lib/cx';
import { localDay, plural } from '../../lib/format';
import { useProgressMap } from '../../lib/progress/hooks';
import {
  afterGrade,
  daysBetween,
  formatInterval,
  GRADE_BUTTONS,
  review,
  sessionQueue,
  type Grade,
  type SessionItem,
} from '../../lib/srs';
import { todayCards } from '../home/today';
import { CardBack, CardFront } from './CardFace';
import { gradeCard, NEW_PER_DAY, sessionCards, srsStates } from './cards';
import { CARD_BY_ID, CARDS } from './content';
import { CARD_GROUPS, GROUP_LABEL, type CardGroup } from './types';

const GRADE_STYLE: Record<number, string> = {
  1: 'border-rose-300 text-rose-800 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-200 dark:hover:bg-rose-950/50',
  3: 'border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-200 dark:hover:bg-amber-950/50',
  4: 'border-emerald-300 text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-200 dark:hover:bg-emerald-950/50',
  5: 'border-sky-300 text-sky-800 hover:bg-sky-50 dark:border-sky-800 dark:text-sky-200 dark:hover:bg-sky-950/50',
};

type Mode = { kind: 'plan' } | { kind: 'regular'; group?: CardGroup; extraNew: number };

function parseMode(params: URLSearchParams): Mode {
  if (params.get('plan') === 'today') return { kind: 'plan' };
  const g = params.get('group');
  const group = CARD_GROUPS.some((x) => x.id === g) ? (g as CardGroup) : undefined;
  const extraNew = Math.min(20, Math.max(0, Number(params.get('more')) || 0));
  return { kind: 'regular', group, extraNew };
}

export default function ReviewPage() {
  const loc = useLocation();
  // каждый переход (в том числе на тот же адрес) — новая сессия со свежей очередью
  return <Session key={loc.key} />;
}

interface LogItem {
  id: string;
  q: Grade;
  drill: boolean;
}

function Session() {
  const [params] = useSearchParams();
  const mode = useMemo(() => parseMode(params), [params]);
  const navigate = useNavigate();
  const progress = useProgressMap('cards');
  const today = useMemo(() => localDay(), []);
  const [queue, setQueue] = useState<SessionItem[] | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [log, setLog] = useState<LogItem[]>([]);
  const shownAt = useRef(0);
  const busy = useRef(false);

  // очередь собирается один раз, когда прочитан прогресс
  useEffect(() => {
    if (!progress || queue) return;
    const ids =
      mode.kind === 'plan'
        ? todayCards(progress).filter((id) => progress.get(id)?.srs?.last !== today)
        : sessionCards(progress, today, { group: mode.group, extraNew: mode.extraNew });
    setQueue(sessionQueue(ids));
    shownAt.current = Date.now();
  }, [progress, queue, mode, today]);

  const current = queue?.[0];
  const card = current ? CARD_BY_ID.get(current.id) : undefined;
  const state = current ? progress?.get(current.id)?.srs : undefined;

  const grade = useCallback(
    async (q: Grade) => {
      if (!current || busy.current) return;
      busy.current = true;
      try {
        if (!current.drill) await gradeCard(current.id, q, Date.now() - shownAt.current);
        setLog((l) => [...l, { id: current.id, q, drill: current.drill }]);
        setQueue((qq) => (qq ? afterGrade(qq, q) : qq));
        setFlipped(false);
        shownAt.current = Date.now();
      } finally {
        busy.current = false;
      }
    },
    [current],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !current) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (!flipped && (e.key === ' ' || e.key === 'Enter')) {
        if (el?.closest('button, a')) return; // своя активация у кнопки/ссылки
        e.preventDefault();
        setFlipped(true);
      } else if (flipped) {
        const i = ['1', '2', '3', '4'].indexOf(e.key);
        if (i >= 0) {
          e.preventDefault();
          void grade(GRADE_BUTTONS[i].q);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, flipped, grade]);

  const title =
    mode.kind === 'plan'
      ? 'Карточки на сегодня'
      : mode.group
        ? `Повторение: ${GROUP_LABEL[mode.group]}`
        : 'Повторение карточек';
  const done = log.length;
  const left = queue?.length ?? 0;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to="/metrics"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <IconArrowLeft size={16} /> Колода
        </Link>
        <h1 className="text-lg font-semibold">{title}</h1>
        {queue && left > 0 && (
          <span className="ml-auto text-sm text-slate-500 tabular-nums dark:text-slate-400">
            осталось {left}
          </span>
        )}
      </div>
      {queue && (left > 0 || done > 0) && (
        <ProgressBar className="mt-3" value={done} max={done + left} />
      )}

      {!queue && (
        <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
          <Spinner /> Загрузка…
        </div>
      )}

      {queue && card && current && (
        <>
          <Card className="mt-4 px-5 py-6 sm:px-8">
            <CardFront card={card} />
            {current.drill && (
              <p className="mt-2 text-center text-xs text-amber-700 dark:text-amber-300">
                Повтор в конце сессии — расписание не меняется
              </p>
            )}
            {flipped ? (
              <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
                <CardBack card={card} />
              </div>
            ) : (
              <p className="mt-5 text-center text-sm text-slate-500 dark:text-slate-400">
                Вспомни расшифровку, формулу, что показывает метрика и какую контр-метрику держать
                рядом.
              </p>
            )}
          </Card>

          {flipped ? (
            <div className="sticky bottom-0 z-10 -mx-2 mt-2 grid grid-cols-2 gap-2 bg-slate-50/90 px-2 py-2 backdrop-blur sm:grid-cols-4 dark:bg-slate-950/90">
              {GRADE_BUTTONS.map((b, i) => {
                const preview = current.drill
                  ? b.q < 4
                    ? 'ещё раз'
                    : 'хватит'
                  : formatInterval(review(state, b.q, today).interval);
                return (
                  <button
                    key={b.q}
                    type="button"
                    onClick={() => void grade(b.q)}
                    title={b.hint}
                    className={cx(
                      'flex flex-col items-center rounded-xl border bg-white px-2 py-2.5 transition-colors dark:bg-slate-900',
                      GRADE_STYLE[b.q],
                    )}
                  >
                    <span className="text-sm font-semibold">{b.label}</span>
                    <span className="mt-0.5 text-xs opacity-80">
                      {preview} · <kbd className="font-mono">{i + 1}</kbd>
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="mt-4 flex flex-col items-center gap-1.5">
              <Button
                variant="primary"
                className="w-full sm:w-auto"
                onClick={() => setFlipped(true)}
              >
                Показать ответ
              </Button>
              <span className="text-xs text-slate-400">Пробел или Enter</span>
            </div>
          )}
          <p className="mt-4 text-center text-xs text-slate-400">
            Оценивай честно: «Не помню» и «С трудом» вернут карточку в конец сессии, а интервал до
            следующего повторения подстроится под тебя (алгоритм SM-2).
          </p>
        </>
      )}

      {queue && !current && (
        <Summary
          log={log}
          planMode={mode.kind === 'plan'}
          progress={progress}
          today={today}
          onMore={() => navigate('/metrics/review?more=5')}
        />
      )}
    </div>
  );
}

function Summary({
  log,
  planMode,
  progress,
  today,
  onMore,
}: {
  log: LogItem[];
  planMode: boolean;
  progress: ReturnType<typeof useProgressMap>;
  today: string;
  onMore: () => void;
}) {
  const graded = log.filter((x) => !x.drill);
  const states = srsStates(progress);
  const upcoming = [...states.values()]
    .map((s) => s.due)
    .filter((d) => d > today)
    .sort();
  const next = upcoming[0];
  const nextCount = upcoming.filter((d) => d === next).length;
  const newLeft = CARDS.filter((c) => !states.has(c.id)).length;
  const counts = GRADE_BUTTONS.map((b) => ({ ...b, n: graded.filter((x) => x.q === b.q).length }));

  return (
    <Card className="mt-4 px-5 py-6 text-center sm:px-8">
      {graded.length > 0 ? (
        <>
          <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <IconCheck size={20} />
          </span>
          <h2 className="mt-3 text-xl font-semibold">
            Готово: {graded.length} {plural(graded.length, 'карточка', 'карточки', 'карточек')}
          </h2>
          <div className="mt-4 flex flex-wrap justify-center gap-2 text-sm">
            {counts.map((c) => (
              <span
                key={c.q}
                className="rounded-full bg-slate-100 px-2.5 py-1 tabular-nums dark:bg-slate-800"
              >
                {c.label}: <b>{c.n}</b>
              </span>
            ))}
          </div>
          {log.length > graded.length && (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              Повторов в конце сессии: {log.length - graded.length}
            </p>
          )}
        </>
      ) : (
        <h2 className="text-xl font-semibold">
          {planMode ? 'Карточки из плана на сегодня уже повторены' : 'Сейчас повторять нечего'}
        </h2>
      )}
      {next && (
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          Следующее повторение —{' '}
          {daysBetween(today, next) === 1
            ? 'завтра'
            : `через ${formatInterval(daysBetween(today, next))}`}
          : {nextCount} {plural(nextCount, 'карточка', 'карточки', 'карточек')}.
        </p>
      )}
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link
          to="/metrics"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          К колоде
        </Link>
        {planMode ? (
          <Link
            to="/"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            На главную
          </Link>
        ) : (
          newLeft > 0 && (
            <Button onClick={onMore} title={`Сверх дневной нормы в ${NEW_PER_DAY} новых`}>
              Ещё 5 новых
            </Button>
          )
        )}
      </div>
    </Card>
  );
}
