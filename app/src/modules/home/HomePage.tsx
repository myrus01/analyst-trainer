import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { IconCheck, IconChevron, IconDatabase, IconDice, IconGauge } from '../../components/icons';
import { NAV } from '../../components/nav';
import { Card, LevelBadge, ProgressBar, Tag } from '../../components/ui';
import { cx } from '../../lib/cx';
import { formatDuration, localDay, plural } from '../../lib/format';
import { isGradedAttempt, type TaskProgress } from '../../lib/progress/db';
import { streakDays, useAttempts, useProgressMap } from '../../lib/progress/hooks';
import { EXPERIMENTS } from '../abtest/experiments';
import { CASE_IDS } from '../cases/ids';
import { CARD_BY_ID, CARDS, METRIC_MAX_POINTS, METRIC_TASKS } from '../metrics/content';
import { PROB_MAX_POINTS, PROB_TEMPLATES, TEMPLATE_BY_ID } from '../probability/templates';
import { MODULE_LABEL, tagLabel } from '../progress/catalog';
import { topicStats, weakTopics } from '../progress/topics';
import { PROJECT_IDS } from '../projects/ids';
import { countByStatus, readState } from '../projects/state';
import { FREE_REVEAL_AFTER } from '../sql/scoring';
import { SQL_TASKS, TASK_BY_ID } from '../sql/tasks';
import { LEVEL_POINTS, LEVELS, type Level } from '../sql/types';
import { todayPlan } from './today';

const SQL_MAX_POINTS = SQL_TASKS.reduce((s, t) => s + LEVEL_POINTS[t.level], 0);

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-2.5 py-2.5 dark:bg-slate-800/60" title={hint}>
      <div className="truncate text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-0.5 text-base font-semibold whitespace-nowrap tabular-nums">{value}</div>
    </div>
  );
}

/** Одна строка плана для карточек метрик: открывает сессию повторения именно этих карточек. */
function CardsPlanRow({ ids, reviewed }: { ids: string[]; reviewed: Set<string> }) {
  const done = ids.filter((id) => reviewed.has(id)).length;
  const all = done === ids.length;
  return (
    <li>
      <Link
        to="/metrics/review?plan=today"
        className={cx(
          'flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors',
          all
            ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30'
            : 'border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-800 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30',
        )}
      >
        {all ? (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <IconCheck size={14} />
          </span>
        ) : (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            <IconGauge size={14} />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {ids.length} {plural(ids.length, 'карточка', 'карточки', 'карточек')} метрик
            <span className="ml-1.5 text-xs font-normal text-slate-500 tabular-nums dark:text-slate-400">
              {done}/{ids.length}
            </span>
          </span>
          <span className="mt-1 flex flex-wrap gap-1">
            {ids.map((id) => (
              <Tag key={id}>
                {reviewed.has(id) ? '✓ ' : ''}
                {CARD_BY_ID.get(id)?.term ?? id}
              </Tag>
            ))}
          </span>
        </span>
        <span className="hidden shrink-0 items-center gap-1 text-xs text-slate-500 md:flex dark:text-slate-400">
          <IconGauge size={14} />
          Метрики
        </span>
        <IconChevron size={16} className="shrink-0 text-slate-400" />
      </Link>
    </li>
  );
}

function PlanRow(props: {
  to: string;
  id: string;
  title: string;
  level: Level;
  tags: string[];
  done: boolean;
  module: string;
  icon: ReactNode;
}) {
  const { to, id, title, level, tags, done, module, icon } = props;
  return (
    <li>
      <Link
        to={to}
        className={cx(
          'flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors',
          done
            ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30'
            : 'border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-800 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30',
        )}
      >
        {done ? (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <IconCheck size={14} />
          </span>
        ) : (
          <LevelBadge level={level} />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            <span className="mr-1.5 font-mono text-xs text-slate-500">{id}</span>
            {title}
          </span>
          <span className="mt-1 hidden gap-1 overflow-hidden sm:flex">
            {tags.slice(0, 3).map((tag) => (
              <Tag key={tag}>{tag}</Tag>
            ))}
          </span>
        </span>
        <span
          className="hidden shrink-0 items-center gap-1 text-xs text-slate-500 md:flex dark:text-slate-400"
          title={module}
        >
          {icon}
          {module}
        </span>
        <IconChevron size={16} className="shrink-0 text-slate-400" />
      </Link>
    </li>
  );
}

interface ModuleStats {
  solved: number;
  total: number;
  points: number;
  byLevel: { level: Level; solved: number; total: number }[];
}

function moduleStats<T extends { id: string; level: Level }>(
  items: T[],
  progress: Map<string, TaskProgress> | undefined,
): ModuleStats {
  const isSolved = (t: T) => progress?.get(t.id)?.status === 'solved';
  return {
    solved: items.filter(isSolved).length,
    total: items.length,
    points: items.reduce((s, t) => s + (progress?.get(t.id)?.score ?? 0), 0),
    byLevel: LEVELS.map((level) => ({
      level,
      total: items.filter((t) => t.level === level).length,
      solved: items.filter((t) => t.level === level && isSolved(t)).length,
    })),
  };
}

function ModuleProgress(props: { to: string; title: string; maxPoints: number; s: ModuleStats }) {
  const { to, title, maxPoints, s } = props;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <Link to={to} className="font-medium hover:underline">
          {title}
        </Link>
        <span className="text-slate-500 tabular-nums dark:text-slate-400">
          <b className="text-slate-900 dark:text-slate-100">{s.solved}</b> из {s.total} · {s.points}
          /{maxPoints} б.
        </span>
      </div>
      <ProgressBar className="mt-1.5" value={s.solved} max={s.total} />
      <div className="mt-2 grid grid-cols-3 gap-1">
        {s.byLevel.map((l) => (
          <Link
            key={l.level}
            to={`${to}${to.includes('?') ? '&' : '?'}level=${l.level}`}
            className="flex items-center gap-2 rounded-md px-1 py-0.5 text-xs text-slate-500 tabular-nums hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/60"
            title={`Уровень ${l.level}: решено ${l.solved} из ${l.total}`}
          >
            <LevelBadge level={l.level} />
            {l.solved}/{l.total}
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function HomePage() {
  const sqlProgress = useProgressMap('sql');
  const probProgress = useProgressMap('probability');
  const abProgress = useProgressMap('abtest');
  const cardProgress = useProgressMap('cards');
  const metricProgress = useProgressMap('metrics');
  const caseProgress = useProgressMap('cases');
  const projectProgress = useProgressMap('projects');
  const interviewProgress = useProgressMap('interview');
  const attempts = useAttempts();
  const day = localDay();

  const plan = useMemo(
    () =>
      sqlProgress && probProgress && cardProgress
        ? todayPlan(sqlProgress, probProgress, cardProgress)
        : undefined,
    [sqlProgress, probProgress, cardProgress],
  );
  const reviewedToday = useMemo(
    () =>
      new Set(
        [...(cardProgress?.values() ?? [])].filter((p) => p.srs?.last === day).map((p) => p.taskId),
      ),
    [cardProgress, day],
  );

  const stats = useMemo(() => {
    const all = attempts ?? [];
    // оценки карточек и отправка кейса — не проверка ответа: в точность не входят
    const checked = all.filter(isGradedAttempt);
    const correct = checked.filter((a) => a.correct).length;
    const times = [
      ...SQL_TASKS.map((t) => sqlProgress?.get(t.id)),
      ...PROB_TEMPLATES.map((t) => probProgress?.get(t.id)),
      ...METRIC_TASKS.map((t) => metricProgress?.get(t.id)),
    ]
      .filter((p) => p?.status === 'solved' && p.timeSpentMs > 0)
      .map((p) => p!.timeSpentMs);
    const casesDone = CASE_IDS.map((id) => caseProgress?.get(id)).filter(
      (p): p is TaskProgress => p?.status === 'solved',
    );
    return {
      sql: moduleStats(SQL_TASKS, sqlProgress),
      prob: moduleStats(PROB_TEMPLATES, probProgress),
      ab: EXPERIMENTS.filter((e) => abProgress?.get(e.id)?.status === 'solved').length,
      metrics: moduleStats(METRIC_TASKS, metricProgress),
      cardsSeen: CARDS.filter((c) => cardProgress?.get(c.id)?.srs).length,
      cardsMature: CARDS.filter((c) => cardProgress?.get(c.id)?.status === 'solved').length,
      cases: casesDone.length,
      casesAvg: casesDone.length
        ? Math.round(casesDone.reduce((s, p) => s + p.score, 0) / casesDone.length)
        : null,
      accuracy: checked.length ? Math.round((100 * correct) / checked.length) : null,
      checks: checked.length,
      streak: streakDays(all),
      avgTime: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null,
      weak: weakTopics(topicStats(all)),
      projects: countByStatus(PROJECT_IDS.map((id) => readState(projectProgress?.get(id)))),
    };
  }, [
    sqlProgress,
    probProgress,
    abProgress,
    metricProgress,
    cardProgress,
    caseProgress,
    projectProgress,
    attempts,
  ]);
  const projectsDone = stats.projects.done + stats.projects.published;
  // завершённые пробные собеседования: статус solved, балл — сумма по блокам
  const mocks = [...(interviewProgress?.values() ?? [])].filter((p) => p.status === 'solved');

  const today = new Date().toLocaleDateString('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const counts: Record<string, string> = {
    '/sql': `${stats.sql.solved}/${stats.sql.total}`,
    '/probability': `${stats.prob.solved}/${stats.prob.total}`,
    '/ab': `${stats.ab}/${EXPERIMENTS.length}`,
    '/metrics': `${stats.metrics.solved}/${stats.metrics.total} · ${stats.cardsMature}/${CARDS.length}`,
    '/cases': `${stats.cases}/${CASE_IDS.length}`,
    '/projects': `${projectsDone}/${PROJECT_IDS.length}`,
    '/interview': mocks.length
      ? `${mocks.length} · лучший ${Math.max(...mocks.map((p) => p.score))}/100`
      : '',
  };
  const planTotal = plan ? plan.sql.length + plan.prob.length + plan.cards.length : 0;
  const planDone = plan
    ? plan.sql.filter((id) => sqlProgress?.get(id)?.status === 'solved').length +
      plan.prob.filter((id) => probProgress?.get(id)?.status === 'solved').length +
      plan.cards.filter((id) => reviewedToday.has(id)).length
    : 0;

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-semibold">Главная</h1>
      <p className="mt-1 text-sm text-slate-500 first-letter:uppercase dark:text-slate-400">
        {today}
      </p>

      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">Что решать сегодня</h2>
            {planTotal > 0 && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                сделано {planDone} из {planTotal}
              </span>
            )}
          </div>
          <ul className="mt-3 space-y-2">
            {plan?.sql.map((id) => {
              const t = TASK_BY_ID.get(id);
              if (!t) return null;
              return (
                <PlanRow
                  key={id}
                  to={`/sql/${id}`}
                  id={id}
                  title={t.title}
                  level={t.level}
                  tags={t.tags}
                  done={sqlProgress?.get(id)?.status === 'solved'}
                  module="SQL"
                  icon={<IconDatabase size={14} />}
                />
              );
            })}
            {plan && plan.sql.length === 0 && (
              <li className="rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                Все SQL-задачи решены. Перерешай задачи уровня C с таймером — как на собеседовании.
              </li>
            )}
            {plan?.prob.map((id) => {
              const t = TEMPLATE_BY_ID.get(id);
              if (!t) return null;
              return (
                <PlanRow
                  key={id}
                  to={`/probability/${id}`}
                  id={id}
                  title={t.title}
                  level={t.level}
                  tags={t.tags}
                  done={probProgress?.get(id)?.status === 'solved'}
                  module="Вероятность"
                  icon={<IconDice size={14} />}
                />
              );
            })}
            {plan && plan.prob.length === 0 && (
              <li className="rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                Все задачи на вероятность решены. Открывай шаблоны уровня C — числа каждый раз
                новые.
              </li>
            )}
            {!plan && (
              <li className="h-32 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            )}
            {plan && plan.cards.length > 0 && (
              <CardsPlanRow ids={plan.cards} reviewed={reviewedToday} />
            )}
            {plan && plan.cards.length === 0 && (
              <li className="rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                Карточек к повторению на сегодня нет — все новые уже в работе. Загляни в{' '}
                <Link to="/metrics?tab=tasks" className="underline">
                  задачи на расчёт метрик
                </Link>
                .
              </li>
            )}
          </ul>
          {planTotal > 0 && planDone === planTotal && (
            <p className="mt-3 text-sm text-emerald-700 dark:text-emerald-300">
              План на сегодня выполнен. Можно взять ещё задачу из{' '}
              <Link to="/sql?status=todo" className="underline">
                SQL
              </Link>{' '}
              или{' '}
              <Link to="/probability?status=todo" className="underline">
                вероятности
              </Link>{' '}
              или разобрать{' '}
              <Link to="/cases" className="underline">
                кейс
              </Link>
              .
            </p>
          )}
        </Card>

        <Card>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">Прогресс</h2>
            <Link
              to="/progress"
              className="text-sm text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Подробнее →
            </Link>
          </div>
          <div className="mt-3 space-y-4">
            <ModuleProgress to="/sql" title="SQL" maxPoints={SQL_MAX_POINTS} s={stats.sql} />
            <ModuleProgress
              to="/probability"
              title="Вероятность"
              maxPoints={PROB_MAX_POINTS}
              s={stats.prob}
            />
            <div>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <Link to="/ab?tab=exp" className="font-medium hover:underline">
                  A/B-эксперименты
                </Link>
                <span className="text-slate-500 tabular-nums dark:text-slate-400">
                  разобрано <b className="text-slate-900 dark:text-slate-100">{stats.ab}</b> из{' '}
                  {EXPERIMENTS.length}
                </span>
              </div>
              <ProgressBar className="mt-1.5" value={stats.ab} max={EXPERIMENTS.length} />
            </div>
            <ModuleProgress
              to="/metrics?tab=tasks"
              title="Метрики: задачи на расчёт"
              maxPoints={METRIC_MAX_POINTS}
              s={stats.metrics}
            />
            <div>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <Link to="/metrics" className="font-medium hover:underline">
                  Карточки метрик
                </Link>
                <span className="text-slate-500 tabular-nums dark:text-slate-400">
                  выучено <b className="text-slate-900 dark:text-slate-100">{stats.cardsMature}</b>{' '}
                  из {CARDS.length} · в работе {stats.cardsSeen - stats.cardsMature}
                </span>
              </div>
              <ProgressBar className="mt-1.5" value={stats.cardsMature} max={CARDS.length} />
            </div>
            <div>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <Link to="/cases" className="font-medium hover:underline">
                  Кейсы
                </Link>
                <span className="text-slate-500 tabular-nums dark:text-slate-400">
                  разобрано <b className="text-slate-900 dark:text-slate-100">{stats.cases}</b> из{' '}
                  {CASE_IDS.length}
                  {stats.casesAvg !== null && ` · в среднем ${stats.casesAvg}/100`}
                </span>
              </div>
              <ProgressBar className="mt-1.5" value={stats.cases} max={CASE_IDS.length} />
            </div>
            <div>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <Link to="/projects" className="font-medium hover:underline">
                  Портфолио-проекты
                </Link>
                <span className="text-slate-500 tabular-nums dark:text-slate-400">
                  готово <b className="text-slate-900 dark:text-slate-100">{projectsDone}</b> из{' '}
                  {PROJECT_IDS.length}
                  {stats.projects.published > 0 && ` · на GitHub ${stats.projects.published}`}
                </span>
              </div>
              <ProgressBar className="mt-1.5" value={projectsDone} max={PROJECT_IDS.length} />
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <Stat
              label="Точность"
              value={stats.accuracy === null ? '—' : `${stats.accuracy}%`}
              hint={`Верных проверок из всех: ${stats.checks}`}
            />
            <Stat
              label="Серия"
              value={`${stats.streak} ${plural(stats.streak, 'день', 'дня', 'дней')}`}
            />
            <Stat
              label="Ср. время"
              value={stats.avgTime === null ? '—' : formatDuration(stats.avgTime)}
              hint="Среднее время до решения задачи"
            />
          </div>
          {stats.weak.length > 0 && (
            <Link
              to="/progress#weak"
              className="mt-3 block rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2.5 text-sm text-rose-900 transition-colors hover:border-rose-300 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-200"
            >
              <span className="font-medium">Слабые темы:</span>{' '}
              {stats.weak
                .slice(0, 3)
                .map((w) => `${MODULE_LABEL[w.module]} · ${tagLabel(w.module, w.tag)}`)
                .join(', ')}
              {stats.weak.length > 3 && ` и ещё ${stats.weak.length - 3}`}
              <span className="mt-0.5 block text-xs text-rose-700 dark:text-rose-300">
                Тренировать слабые темы — подборка из 10 задач →
              </span>
            </Link>
          )}
        </Card>
      </div>

      <h2 className="mt-8 font-semibold">Разделы</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {NAV.filter((n) => n.description).map(({ to, label, icon: Icon, phase, description }) => (
          <Link
            key={to}
            to={to}
            className="group flex flex-col rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700"
          >
            <div className="flex items-center gap-2">
              <Icon size={18} className="text-indigo-600 dark:text-indigo-400" />
              <span className="font-medium">{label}</span>
              <span className="ml-auto text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {phase ? `фаза ${phase}` : (counts[to] ?? '')}
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{description}</p>
          </Link>
        ))}
      </div>

      <p className="mt-8 text-xs text-slate-500 dark:text-slate-400">
        Тренажёр, а не решебник: эталоны SQL и задач на расчёт метрик открываются после{' '}
        {FREE_REVEAL_AFTER} неудачных проверок или по кнопке «сдаюсь» (без баллов), разбор задачи на
        вероятность — только после первой попытки, разбор кейса — после отправки ответа. Прогресс
        хранится только в этом браузере — резервная копия в{' '}
        <Link to="/settings" className="underline">
          настройках
        </Link>
        .
      </p>
    </div>
  );
}
