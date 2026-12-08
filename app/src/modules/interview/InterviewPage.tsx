import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { IconChevron, IconClock, IconPlay } from '../../components/icons';
import { Button, Card, Spinner } from '../../components/ui';
import { formatDuration } from '../../lib/format';
import { useProgressMap } from '../../lib/progress/hooks';
import { mulberry32, randomSeed } from '../../lib/stats/random';
import { useIsMobile } from '../../lib/useIsMobile';
import { CASES } from '../cases/content';
import { PROB_TEMPLATES } from '../probability/templates';
import { SQL_TASKS, TASK_BY_ID } from '../sql/tasks';
import { planSession, usedInSessions } from './plan';
import { Report } from './Report';
import { Runner } from './Runner';
import { newSession, totalPoints } from './session';
import { saveSession, sessionsOf } from './store';
import { BLOCKS, MAX_POINTS, MOCK_MINUTES, type MockSession } from './types';

const when = (ts: number) =>
  new Date(ts).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });

export default function InterviewPage() {
  const { id } = useParams();
  const records = useProgressMap('interview');
  const sql = useProgressMap('sql');
  const prob = useProgressMap('probability');
  const cases = useProgressMap('cases');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!records) {
    return (
      <div className="flex justify-center py-24">
        <Spinner className="text-slate-400" />
      </div>
    );
  }
  const sessions = sessionsOf(records.values());
  const active = sessions.find((s) => s.finishedAt === undefined);

  if (id) {
    const s = sessions.find((x) => x.id === id);
    if (!s) {
      return (
        <div className="mx-auto max-w-xl text-center">
          <p className="text-lg">Отчёт не найден.</p>
          <Link
            to="/interview"
            className="mt-3 inline-block text-indigo-600 underline dark:text-indigo-400"
          >
            К собеседованиям
          </Link>
        </div>
      );
    }
    // идущее собеседование живёт по своему адресу; когда проверка сохранит итог,
    // на том же месте откроется отчёт
    if (s.finishedAt === undefined) return <Runner key={s.id} initial={s} />;
    return <Report key={s.id} session={s} />;
  }

  if (active) return <Navigate to={`/interview/${active.id}`} replace />;

  const start = async () => {
    if (!sql || !prob || !cases || starting) return;
    setStarting(true);
    setError(null);
    try {
      const rng = mulberry32(randomSeed());
      const lastAb = sessions[0]?.blocks.find((b) => b.kind === 'ab');
      const plan = planSession(
        {
          sql: SQL_TASKS,
          prob: PROB_TEMPLATES,
          cases: CASES,
          solved: (m, x) =>
            (m === 'sql' ? sql : m === 'probability' ? prob : cases).get(x)?.status === 'solved',
          used: usedInSessions(sessions),
          lastAbType: lastAb?.kind === 'ab' ? lastAb.type : undefined,
        },
        rng,
      );
      const s = newSession(plan, Date.now(), rng, {
        sqlB: TASK_BY_ID.get(plan.sqlB)?.title ?? '',
        sqlC: TASK_BY_ID.get(plan.sqlC)?.title ?? '',
      });
      await saveSession(s);
      window.scrollTo({ top: 0 });
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStarting(false);
    }
  };

  return (
    <Intro
      sessions={sessions}
      starting={starting}
      ready={Boolean(sql && prob && cases)}
      error={error}
      onStart={() => void start()}
    />
  );
}

function Intro({
  sessions,
  starting,
  ready,
  error,
  onStart,
}: {
  sessions: MockSession[];
  starting: boolean;
  ready: boolean;
  error: string | null;
  onStart: () => void;
}) {
  const mobile = useIsMobile();
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold">Пробное собеседование</h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        {MOCK_MINUTES} минут и шесть блоков — как на техническом интервью аналитика. Подсказок и
        эталонов нет, проверка — в отчёте после завершения.
      </p>

      <Card className="mt-5">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500 dark:text-slate-400">
              <th className="py-1.5 pr-3 font-medium">Блок</th>
              <th className="py-1.5 pr-3 font-medium">Ориентир</th>
              <th className="py-1.5 text-right font-medium">Баллы</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {BLOCKS.map((b, i) => (
              <tr key={i}>
                <td className="py-2 pr-3">
                  {i + 1}. {b.title}
                </td>
                <td className="py-2 pr-3 text-slate-600 tabular-nums dark:text-slate-300">
                  {b.minutes} мин
                </td>
                <td className="py-2 text-right tabular-nums">{b.points}</td>
              </tr>
            ))}
            <tr className="font-medium">
              <td className="py-2 pr-3">Итого</td>
              <td className="py-2 pr-3 tabular-nums">{MOCK_MINUTES} мин</td>
              <td className="py-2 text-right tabular-nums">{MAX_POINTS}</td>
            </tr>
          </tbody>
        </table>

        <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm text-slate-600 dark:text-slate-300">
          <li>
            Таймер общий. Время по блокам — ориентир: переключаться можно в любой момент, порядок
            свободный.
          </li>
          <li>
            SQL-запросы можно запускать и смотреть результат; засчитывается текст в редакторе на
            момент завершения.
          </li>
          <li>
            Задачи на вероятность и вопрос по A/B проверяются с теми же допусками, что в модулях;
            кейс оценивается самостоятельно по рубрике в отчёте.
          </li>
          <li>Задачи подбираются из нерешённых и не встречавшихся на прошлых собеседованиях.</li>
          <li>
            Если закрыть вкладку, таймер не останавливается — как на настоящем собеседовании. Ответы
            сохраняются автоматически.
          </li>
          <li>
            Баллы модулей не меняются; проверки SQL и задач на вероятность идут в точность и слабые
            темы.
          </li>
        </ul>

        {mobile && (
          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
            На телефоне SQL-редактор только для чтения — собеседование лучше проходить с компьютера.
          </p>
        )}

        <Button className="mt-5" variant="primary" disabled={!ready || starting} onClick={onStart}>
          {starting ? <Spinner /> : <IconPlay size={16} />} Начать — {MOCK_MINUTES} минут
        </Button>
        {error && (
          <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">
            Не удалось начать собеседование: {error}
          </p>
        )}
      </Card>

      <h2 className="mt-8 font-semibold">Прошлые собеседования</h2>
      {sessions.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Пока ни одного. Отчёт каждого собеседования сохранится здесь.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {sessions.map((s) => {
            const pending = s.results?.some((r) => r.status === 'pending');
            return (
              <li key={s.id}>
                <Link
                  to={`/interview/${s.id}`}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium first-letter:uppercase">
                      {when(s.startedAt)}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                      <IconClock size={12} />
                      {formatDuration((s.finishedAt ?? s.startedAt) - s.startedAt)}
                      {pending && ' · кейс ждёт самопроверки'}
                    </span>
                  </span>
                  <span className="font-mono text-sm tabular-nums">
                    {s.results ? `${totalPoints(s.results)}/${MAX_POINTS}` : 'не проверено'}
                  </span>
                  <IconChevron size={16} className="shrink-0 text-slate-400" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
