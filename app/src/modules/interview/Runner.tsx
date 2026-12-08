import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IconCheck } from '../../components/icons';
import { Button, Modal, Spinner } from '../../components/ui';
import { cx } from '../../lib/cx';
import { formatDuration } from '../../lib/format';
import { CASE_BY_ID } from '../cases/content';
import { TEMPLATE_BY_ID } from '../probability/templates';
import { TASK_BY_ID } from '../sql/tasks';
import { Timer } from '../sql/Timer';
import { makeAbQuestion } from './ab';
import { AbBlockView, CaseBlockView, ProbBlockView, SqlBlockView } from './blocks';
import { gradeSession } from './grading';
import { caseAnswered, closeSession, isBlankSql, spentIn, switchBlock, timeLeft } from './session';
import { recordAttempts, saveSession } from './store';
import { BLOCKS, type MockBlock, type MockSession } from './types';

const SAVE_DELAY = 400;

function answered(b: MockBlock): boolean {
  switch (b.kind) {
    case 'sql':
      return !isBlankSql(b.sql);
    case 'prob':
      return b.selected.length > 0 || Object.values(b.inputs).some((v) => v.trim() !== '');
    case 'ab':
      return b.choice !== null || Object.values(b.inputs).some((v) => v.trim() !== '');
    case 'case':
      return caseAnswered(b);
  }
}

function mmss(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Идущее собеседование: общий таймер, блоки, автосохранение и проверка при завершении. */
export function Runner({ initial }: { initial: MockSession }) {
  const ref = useRef(initial);
  const [session, setSession] = useState(initial);
  const [now, setNow] = useState(() => Date.now());
  const [confirm, setConfirm] = useState(false);
  const [grading, setGrading] = useState<string | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const finishing = useRef(false);

  const flush = useCallback(() => {
    if (saveTimer.current === undefined) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    void saveSession(ref.current, { silent: true });
  }, []);

  const update = useCallback((fn: (s: MockSession) => MockSession, immediate = false) => {
    const next = fn(ref.current);
    if (next === ref.current) return;
    ref.current = next;
    setSession(next);
    window.clearTimeout(saveTimer.current);
    if (immediate) {
      saveTimer.current = undefined;
      void saveSession(next, { silent: true });
    } else {
      saveTimer.current = window.setTimeout(() => {
        saveTimer.current = undefined;
        void saveSession(ref.current, { silent: true });
      }, SAVE_DELAY);
    }
  }, []);

  // таймер и сохранение при уходе со страницы или закрытии вкладки
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    const onHide = () => flush();
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, [flush]);

  const finish = useCallback(async (endedBy: 'time' | 'user') => {
    if (finishing.current) return;
    finishing.current = true;
    setConfirm(false);
    setGrading('Сохраняю ответы…');
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    const closed = closeSession(ref.current, Date.now(), endedBy);
    ref.current = closed;
    // сначала — закрытая сессия: если проверка прервётся, её можно повторить из отчёта
    await saveSession(closed, { silent: true });
    setGrading('Проверяю ответы: SQL-запросы выполняются в DuckDB…');
    let graded: Awaited<ReturnType<typeof gradeSession>>;
    try {
      graded = await gradeSession(closed);
    } catch (e) {
      console.error(e);
      await saveSession(closed); // отчёт предложит проверить ещё раз
      return;
    }
    // сохранение итога сменит экран на отчёт; попытки допишутся следом
    await saveSession(graded.session);
    await recordAttempts(closed.finishedAt!, graded.attempts);
  }, []);

  const left = timeLeft(session, now);
  const timeUp = left <= 0;
  useEffect(() => {
    if (timeUp) void finish('time');
  }, [timeUp, finish]);

  const go = (i: number) => {
    update((s) => switchBlock(s, i, Date.now()), true);
    window.scrollTo({ top: 0 });
  };

  const setBlock = (i: number, b: MockBlock) =>
    update((s) => ({ ...s, blocks: s.blocks.map((x, j) => (j === i ? b : x)) }));

  const abQuestion = useMemo(() => {
    const b = session.blocks.find((x) => x.kind === 'ab');
    return b?.kind === 'ab' ? makeAbQuestion(b.type, b.seed) : undefined;
    // вопрос зависит только от типа и зерна — они не меняются за сессию
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id]);

  if (grading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-sm text-slate-600 dark:text-slate-300">
        <Spinner className="h-6 w-6" />
        {grading}
      </div>
    );
  }

  const active = session.active;
  const spec = BLOCKS[active];
  const answeredCount = session.blocks.filter(answered).length;

  return (
    <div className="mx-auto max-w-[1440px]">
      <div className="sticky top-14 z-20 -mx-4 border-b border-slate-200 bg-slate-50/95 px-4 py-2 backdrop-blur md:top-0 md:-mx-8 md:px-8 dark:border-slate-800 dark:bg-slate-950/95">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-base font-semibold md:text-lg">Пробное собеседование</h1>
          <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            ответы: {answeredCount} из {BLOCKS.length}
          </span>
          <Timer startedAt={session.startedAt} limitMs={session.limitMs} />
          <Button variant="primary" onClick={() => setConfirm(true)}>
            Завершить
          </Button>
        </div>
        <nav className="mt-2 flex gap-1 overflow-x-auto pb-1" aria-label="Блоки собеседования">
          {BLOCKS.map((b, i) => {
            const done = answered(session.blocks[i]);
            return (
              <button
                key={i}
                type="button"
                onClick={() => go(i)}
                aria-current={i === active ? 'step' : undefined}
                className={cx(
                  'flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors',
                  i === active
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:border-indigo-400 dark:bg-indigo-950 dark:text-indigo-200'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300',
                )}
              >
                <span
                  className={cx(
                    'flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-semibold',
                    done
                      ? 'bg-emerald-500 text-white'
                      : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-200',
                  )}
                >
                  {done ? <IconCheck size={10} /> : i + 1}
                </span>
                <span className="whitespace-nowrap">{b.title}</span>
                <span className="text-slate-400 tabular-nums">
                  {mmss(spentIn(session, i, now))} / {b.minutes}:00
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-lg font-semibold">
          {active + 1}. {spec.title}
        </h2>
        <span className="text-sm text-slate-500 dark:text-slate-400">
          ориентир {spec.minutes} мин · {spec.points} баллов
        </span>
      </div>

      <div className="mt-3">
        {session.blocks.map((b, i) => {
          // все блоки смонтированы: результат SQL-запроса и курсор не теряются при переключении
          let view = null;
          if (b.kind === 'sql') {
            const task = TASK_BY_ID.get(b.taskId);
            view = task && (
              <SqlBlockView
                task={task}
                initial={b.sql}
                onChange={(sql) => setBlock(i, { ...b, sql })}
              />
            );
          } else if (b.kind === 'prob') {
            const tpl = TEMPLATE_BY_ID.get(b.templateId);
            view = tpl && <ProbBlockView tpl={tpl} block={b} onChange={(x) => setBlock(i, x)} />;
          } else if (b.kind === 'ab') {
            view = abQuestion && (
              <AbBlockView q={abQuestion} block={b} onChange={(x) => setBlock(i, x)} />
            );
          } else {
            const c = CASE_BY_ID.get(b.caseId);
            view = c && <CaseBlockView c={c} block={b} onChange={(x) => setBlock(i, x)} />;
          }
          return (
            <section key={i} hidden={i !== active} aria-label={BLOCKS[i].title}>
              {view ?? (
                <p className="text-sm text-rose-700 dark:text-rose-300">
                  Задача блока не найдена — её убрали из тренажёра. Можно перейти к следующему
                  блоку.
                </p>
              )}
            </section>
          );
        })}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
        {active > 0 && (
          <Button variant="ghost" onClick={() => go(active - 1)}>
            ← {BLOCKS[active - 1].title}
          </Button>
        )}
        <span className="ml-auto" />
        {active < BLOCKS.length - 1 ? (
          <Button variant="primary" onClick={() => go(active + 1)}>
            {BLOCKS[active + 1].title} →
          </Button>
        ) : (
          <Button variant="primary" onClick={() => setConfirm(true)}>
            Завершить собеседование
          </Button>
        )}
      </div>

      <Modal
        open={confirm}
        title="Завершить собеседование?"
        onClose={() => setConfirm(false)}
        actions={
          <>
            <Button onClick={() => setConfirm(false)}>Продолжить</Button>
            <Button variant="primary" onClick={() => void finish('user')}>
              Завершить и проверить
            </Button>
          </>
        }
      >
        Осталось {formatDuration(Math.max(0, left))}, ответы есть в {answeredCount} из{' '}
        {BLOCKS.length} блоков. После завершения ответы не меняются: SQL проверится в DuckDB, задачи
        на вероятность и A/B — по эталону, кейс — самопроверкой по рубрике в отчёте.
      </Modal>
    </div>
  );
}
