import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { IconCheck, IconChevron, IconRefresh } from '../../components/icons';
import { Button, Card, LevelBadge, ProgressBar, Tag } from '../../components/ui';
import { cx } from '../../lib/cx';
import { formatDuration, plural } from '../../lib/format';
import type { TaskProgress } from '../../lib/progress/db';
import { streakDays, useAttempts, useProgressMap } from '../../lib/progress/hooks';
import { EXPERIMENTS } from '../abtest/experiments';
import { CASE_IDS } from '../cases/ids';
import { CARDS, METRIC_TASKS } from '../metrics/content';
import { PROB_TEMPLATES } from '../probability/templates';
import { PROJECT_IDS } from '../projects/ids';
import { countByStatus, readState } from '../projects/state';
import { SQL_TASKS } from '../sql/tasks';
import { LEVELS, type Level } from '../sql/types';
import { CATALOG, MODULE_LABEL, tagLabel, taskExists, taskInfo, topicHref } from './catalog';
import { accuracy, activity, avgSolveTime, bestStreak, type Accuracy } from './stats';
import {
  buildTrainingSet,
  isWeak,
  TOPIC_WINDOW,
  topicStats,
  trainingDone,
  WEAK_MIN_ATTEMPTS,
  WEAK_THRESHOLD,
  weakTopics,
  type TopicModule,
} from './topics';
import { loadTraining, saveTraining, type TrainingSet } from './training';

const WEEKS = 18;
const pct = (x: number) => `${Math.round(100 * x)}%`;
const dateRu = (ts: number) =>
  new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

function splitKey(key: string): { module: TopicModule; tag: string } {
  const i = key.indexOf(':');
  return { module: key.slice(0, i) as TopicModule, tag: key.slice(i + 1) };
}

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div
      className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-3 dark:border-slate-800 dark:bg-slate-900"
      title={hint}
    >
      <div className="truncate text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-1 text-lg font-semibold whitespace-nowrap tabular-nums">{value}</div>
    </div>
  );
}

interface ModuleRow {
  to: string;
  label: string;
  solved: number;
  total: number;
  /** подпись к «решено»: «выучено», «готово» */
  verb?: string;
  byLevel?: { level: Level; solved: number; total: number }[];
  acc?: Accuracy;
  time?: number | null;
  extra?: string;
}

function levelsOf<T extends { id: string; level: Level }>(
  items: T[],
  solved: (id: string) => boolean,
) {
  return LEVELS.map((level) => {
    const xs = items.filter((t) => t.level === level);
    return { level, total: xs.length, solved: xs.filter((t) => solved(t.id)).length };
  });
}

const isSolved = (p?: TaskProgress) => p?.status === 'solved';

function heatColor(n: number) {
  if (n === 0) return 'bg-slate-100 dark:bg-slate-800';
  if (n <= 2) return 'bg-indigo-200 dark:bg-indigo-950';
  if (n <= 5) return 'bg-indigo-300 dark:bg-indigo-800';
  if (n <= 10) return 'bg-indigo-500 dark:bg-indigo-600';
  return 'bg-indigo-700 dark:bg-indigo-400';
}

export default function ProgressPage() {
  const sql = useProgressMap('sql');
  const prob = useProgressMap('probability');
  const metrics = useProgressMap('metrics');
  const ab = useProgressMap('abtest');
  const cards = useProgressMap('cards');
  const cases = useProgressMap('cases');
  const projects = useProgressMap('projects');
  const interview = useProgressMap('interview');
  const attempts = useAttempts();
  const [training, setTraining] = useState<TrainingSet | undefined>(() => loadTraining(taskExists));
  const [allTopics, setAllTopics] = useState(false);

  const all = useMemo(() => attempts ?? [], [attempts]);
  const stats = useMemo(() => topicStats(all), [all]);
  const weak = useMemo(() => weakTopics(stats), [stats]);
  const done = useMemo(
    () => (training ? trainingDone(training.createdAt, all) : new Set<string>()),
    [training, all],
  );

  const maps: Record<TopicModule, Map<string, TaskProgress> | undefined> = {
    sql,
    probability: prob,
    metrics,
    abtest: ab,
  };

  const casesDone = CASE_IDS.map((id) => cases?.get(id)).filter(isSolved) as TaskProgress[];
  const mocks = [...(interview?.values() ?? [])].filter(isSolved);
  const projectCounts = countByStatus(PROJECT_IDS.map((id) => readState(projects?.get(id))));
  const rows: ModuleRow[] = [
    {
      to: '/sql',
      label: 'SQL',
      solved: SQL_TASKS.filter((t) => isSolved(sql?.get(t.id))).length,
      total: SQL_TASKS.length,
      byLevel: levelsOf(SQL_TASKS, (id) => isSolved(sql?.get(id))),
      acc: accuracy(all, 'sql'),
      time: avgSolveTime(SQL_TASKS.map((t) => sql?.get(t.id))),
    },
    {
      to: '/probability',
      label: 'Вероятность',
      solved: PROB_TEMPLATES.filter((t) => isSolved(prob?.get(t.id))).length,
      total: PROB_TEMPLATES.length,
      byLevel: levelsOf(PROB_TEMPLATES, (id) => isSolved(prob?.get(id))),
      acc: accuracy(all, 'probability'),
      time: avgSolveTime(PROB_TEMPLATES.map((t) => prob?.get(t.id))),
    },
    {
      to: '/metrics?tab=tasks',
      label: 'Метрики: задачи',
      solved: METRIC_TASKS.filter((t) => isSolved(metrics?.get(t.id))).length,
      total: METRIC_TASKS.length,
      byLevel: levelsOf(METRIC_TASKS, (id) => isSolved(metrics?.get(id))),
      acc: accuracy(all, 'metrics'),
      time: avgSolveTime(METRIC_TASKS.map((t) => metrics?.get(t.id))),
    },
    {
      to: '/ab?tab=exp',
      label: 'A/B-эксперименты',
      solved: EXPERIMENTS.filter((e) => isSolved(ab?.get(e.id))).length,
      total: EXPERIMENTS.length,
      acc: accuracy(all, 'abtest'),
      time: avgSolveTime(EXPERIMENTS.map((e) => ab?.get(e.id))),
    },
    {
      to: '/cases',
      label: 'Кейсы',
      verb: 'разобрано',
      solved: casesDone.length,
      total: CASE_IDS.length,
      acc: accuracy(all, 'cases'),
      time: avgSolveTime(casesDone),
      extra: casesDone.length
        ? `ср. балл ${Math.round(casesDone.reduce((s, p) => s + p.score, 0) / casesDone.length)}/100`
        : undefined,
    },
    {
      to: '/metrics',
      label: 'Карточки метрик',
      verb: 'выучено',
      solved: CARDS.filter((c) => isSolved(cards?.get(c.id))).length,
      total: CARDS.length,
      extra: `в работе ${CARDS.filter((c) => cards?.get(c.id)?.srs && !isSolved(cards.get(c.id))).length}`,
    },
    {
      to: '/projects',
      label: 'Портфолио-проекты',
      verb: 'готово',
      solved: projectCounts.done + projectCounts.published,
      total: PROJECT_IDS.length,
      extra: `на GitHub ${projectCounts.published} · в работе ${projectCounts.active}`,
    },
  ];

  const taskRows = rows.slice(0, 5);
  const solvedTotal = taskRows.reduce((s, r) => s + r.solved, 0);
  const tasksTotal = taskRows.reduce((s, r) => s + r.total, 0);
  const overall = accuracy(all);
  const avgTime = avgSolveTime([
    ...SQL_TASKS.map((t) => sql?.get(t.id)),
    ...PROB_TEMPLATES.map((t) => prob?.get(t.id)),
    ...METRIC_TASKS.map((t) => metrics?.get(t.id)),
  ]);
  const streak = streakDays(all);
  const best = bestStreak(all);

  // календарь активности: полные недели с понедельника, последняя — текущая
  const now = Date.now();
  const weekday = (new Date(now).getDay() + 6) % 7;
  const days = activity(all, 7 * (WEEKS - 1) + weekday + 1, now);
  const active30 = activity(all, 30, now).filter((d) => d.count > 0).length;

  const loading = !attempts || !sql || !prob || !metrics || !ab;

  // HashRouter: якорь #weak живёт внутри хэша маршрута — прокрутка вручную, когда данные загружены
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#weak' && !loading) document.getElementById('weak')?.scrollIntoView();
  }, [hash, loading]);

  const startTraining = () => {
    const items = buildTrainingSet(weak, CATALOG, (m, id) => maps[m]?.get(id));
    const set: TrainingSet = { createdAt: Date.now(), topics: weak.map((w) => w.key), items };
    saveTraining(set);
    setTraining(set);
  };
  const clearTraining = () => {
    saveTraining(undefined);
    setTraining(undefined);
  };

  const shownTopics = allTopics ? stats : stats.slice(0, 10);
  const trainingSolved = training
    ? training.items.filter((p) => done.has(`${p.module}:${p.id}`)).length
    : 0;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">Прогресс</h1>
        <Link
          to="/interview"
          className="text-sm text-indigo-600 hover:underline dark:text-indigo-400"
        >
          {mocks.length
            ? `Пробные собеседования: ${mocks.length} · лучший итог ${Math.max(...mocks.map((p) => p.score))}/100 →`
            : 'Пробное собеседование на 45 минут →'}
        </Link>
      </div>
      <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
        Решённые задачи по модулям и уровням, точность, время, активность по дням и слабые темы. Всё
        считается по истории проверок в этом браузере.
      </p>

      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Stat
          label="Решено задач"
          value={`${solvedTotal} из ${tasksTotal}`}
          hint="SQL, вероятность, задачи по метрикам, A/B-эксперименты и кейсы"
        />
        <Stat
          label="Точность"
          value={overall.pct === null ? '—' : `${overall.pct}%`}
          hint={`Верных проверок ${overall.correct} из ${overall.checks}; оценки карточек и отправка кейса не входят`}
        />
        <Stat
          label="Ср. время на задачу"
          value={avgTime === null ? '—' : formatDuration(avgTime)}
          hint="От открытия до решения: SQL, вероятность, метрики"
        />
        <Stat
          label="Серия"
          value={`${streak} ${plural(streak, 'день', 'дня', 'дней')}`}
          hint="Дней подряд с хотя бы одной проверкой (до сегодня или вчера)"
        />
        <Stat label="Лучшая серия" value={`${best} ${plural(best, 'день', 'дня', 'дней')}`} />
        <Stat label="Дней с практикой" value={`${active30} из 30`} hint="За последние 30 дней" />
      </div>

      <Card className="mt-5 overflow-x-auto">
        <h2 className="font-semibold">По модулям и уровням</h2>
        <table className="mt-3 w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500 dark:text-slate-400">
              <th className="py-1.5 pr-3 font-medium">Раздел</th>
              <th className="py-1.5 pr-3 font-medium">Решено</th>
              {LEVELS.map((l) => (
                <th key={l} className="w-14 py-1.5 pr-3 font-medium">
                  <LevelBadge level={l} />
                </th>
              ))}
              <th className="py-1.5 pr-3 text-right font-medium">Точность</th>
              <th className="py-1.5 text-right font-medium">Ср. время</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((r) => (
              <tr key={r.to}>
                <td className="py-2 pr-3">
                  <Link to={r.to} className="font-medium hover:underline">
                    {r.label}
                  </Link>
                  {r.extra && (
                    <div className="text-xs text-slate-500 dark:text-slate-400">{r.extra}</div>
                  )}
                </td>
                <td className="py-2 pr-3">
                  <div className="flex items-center gap-2">
                    <span className="w-24 shrink-0 tabular-nums">
                      {r.verb && (
                        <span className="text-slate-500 dark:text-slate-400">{r.verb} </span>
                      )}
                      <b>{r.solved}</b>/{r.total}
                    </span>
                    <ProgressBar className="w-full min-w-16" value={r.solved} max={r.total} />
                  </div>
                </td>
                {LEVELS.map((l) => {
                  const x = r.byLevel?.find((b) => b.level === l);
                  return (
                    <td
                      key={l}
                      className="py-2 pr-3 text-xs text-slate-600 tabular-nums dark:text-slate-300"
                    >
                      {x ? `${x.solved}/${x.total}` : '—'}
                    </td>
                  );
                })}
                <td
                  className="py-2 pr-3 text-right tabular-nums"
                  title={r.acc ? `верных ${r.acc.correct} из ${r.acc.checks}` : undefined}
                >
                  {r.acc && r.acc.pct !== null ? `${r.acc.pct}%` : '—'}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {r.time ? formatDuration(r.time) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Активность</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {WEEKS} недель · {dateRu(new Date(`${days[0].day}T12:00`).getTime())} — сегодня
          </span>
        </div>
        <div className="mt-3 overflow-x-auto pb-1">
          <div className="grid w-max grid-flow-col grid-rows-7 gap-[3px]">
            {days.map((d) => (
              <span
                key={d.day}
                className={cx('h-3.5 w-3.5 rounded-[3px]', heatColor(d.count))}
                title={`${new Date(d.day + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}: ${d.count} ${plural(d.count, 'действие', 'действия', 'действий')}`}
              />
            ))}
          </div>
        </div>
        <div className="mt-2 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          меньше
          {[0, 1, 3, 6, 11].map((n) => (
            <span key={n} className={cx('h-3 w-3 rounded-[3px]', heatColor(n))} />
          ))}
          больше · считаются проверки, оценки карточек и отправленные кейсы
        </div>
      </Card>

      <section id="weak" className="scroll-mt-20">
        <Card className="mt-5">
          <h2 className="font-semibold">Слабые темы</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Тема — тег задачи: конструкция SQL, раздел теорвера, метрика, тип метрики в A/B-тесте.
            Точность считается по последним {TOPIC_WINDOW} проверкам темы. Слабая тема — точность
            ниже {pct(WEAK_THRESHOLD)} при {WEAK_MIN_ATTEMPTS} и более проверках.
          </p>

          {loading ? (
            <div className="mt-3 h-16 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
          ) : weak.length > 0 ? (
            <>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {weak.map((w) => (
                  <Link
                    key={w.key}
                    to={topicHref(w.module, w.tag)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs text-rose-800 hover:border-rose-300 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
                    title={`верных ${w.correct} из ${w.attempts}`}
                  >
                    <span className="text-rose-500 dark:text-rose-400">
                      {MODULE_LABEL[w.module]}
                    </span>
                    {tagLabel(w.module, w.tag)}
                    <b className="tabular-nums">{pct(w.accuracy)}</b>
                  </Link>
                ))}
              </div>
              <Button className="mt-3" variant="primary" onClick={startTraining}>
                {training ? (
                  <>
                    <IconRefresh size={16} /> Собрать новую подборку
                  </>
                ) : (
                  'Тренировать слабые темы'
                )}
              </Button>
            </>
          ) : (
            <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              {stats.length === 0
                ? 'Проверок пока нет — темы появятся после первых решённых задач.'
                : `Слабых тем нет: по всем темам с ${WEAK_MIN_ATTEMPTS}+ проверками точность не ниже ${pct(WEAK_THRESHOLD)}.`}
            </p>
          )}

          {training && (
            <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold">Подборка от {dateRu(training.createdAt)}</h3>
                <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  решено {trainingSolved} из {training.items.length}
                </span>
              </div>
              <ProgressBar className="mt-2" value={trainingSolved} max={training.items.length} />
              <ul className="mt-3 space-y-2">
                {training.items.map((p) => {
                  const info = taskInfo(p.module, p.id);
                  if (!info) return null;
                  const ok = done.has(`${p.module}:${p.id}`);
                  const topic = p.topic ? splitKey(p.topic) : undefined;
                  return (
                    <li key={`${p.module}:${p.id}`}>
                      <Link
                        to={info.href}
                        className={cx(
                          'flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors',
                          ok
                            ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30'
                            : 'border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-800 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30',
                        )}
                      >
                        {ok ? (
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                            <IconCheck size={14} />
                          </span>
                        ) : info.level ? (
                          <LevelBadge level={info.level} />
                        ) : (
                          <span className="h-6 w-6 shrink-0 rounded-full border-2 border-slate-300 dark:border-slate-700" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            <span className="mr-1.5 font-mono text-xs text-slate-500">{p.id}</span>
                            {info.title}
                          </span>
                          <span className="mt-1 flex flex-wrap gap-1">
                            <Tag>{MODULE_LABEL[p.module]}</Tag>
                            {topic ? (
                              <Tag>{tagLabel(topic.module, topic.tag)}</Tag>
                            ) : (
                              <Tag>добор по модулю</Tag>
                            )}
                          </span>
                        </span>
                        <IconChevron size={16} className="shrink-0 text-slate-400" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {trainingSolved === training.items.length && (
                  <span className="text-sm text-emerald-700 dark:text-emerald-300">
                    Подборка пройдена — точность по темам обновилась.
                  </span>
                )}
                <Button variant="ghost" className="ml-auto" onClick={clearTraining}>
                  Убрать подборку
                </Button>
              </div>
            </div>
          )}
        </Card>
      </section>

      {stats.length > 0 && (
        <Card className="mt-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">Точность по темам</h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {stats.length} {plural(stats.length, 'тема', 'темы', 'тем')}, сначала слабые
            </span>
          </div>
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {shownTopics.map((s) => (
              <li key={s.key} className="flex items-center gap-3 py-2 text-sm">
                <span className="w-24 shrink-0 text-xs text-slate-500 dark:text-slate-400">
                  {MODULE_LABEL[s.module]}
                </span>
                <Link
                  to={topicHref(s.module, s.tag)}
                  className="min-w-0 flex-1 truncate hover:underline"
                >
                  {tagLabel(s.module, s.tag)}
                </Link>
                <span className="hidden w-24 text-right text-xs text-slate-500 tabular-nums sm:block dark:text-slate-400">
                  {s.correct}/{s.attempts} {plural(s.attempts, 'проверка', 'проверки', 'проверок')}
                </span>
                <span className="w-28 shrink-0">
                  <span className="block h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <span
                      className={cx(
                        'block h-full rounded-full',
                        isWeak(s)
                          ? 'bg-rose-500'
                          : s.attempts < WEAK_MIN_ATTEMPTS
                            ? 'bg-slate-400'
                            : 'bg-emerald-500',
                      )}
                      style={{ width: pct(s.accuracy) }}
                    />
                  </span>
                </span>
                <span className="w-10 shrink-0 text-right font-medium tabular-nums">
                  {pct(s.accuracy)}
                </span>
              </li>
            ))}
          </ul>
          {stats.length > 10 && (
            <Button variant="ghost" className="mt-2" onClick={() => setAllTopics((v) => !v)}>
              {allTopics ? 'Свернуть' : `Показать все (${stats.length})`}
            </Button>
          )}
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Серым — темы, где проверок пока меньше {WEAK_MIN_ATTEMPTS}: по ним рано делать выводы.
          </p>
        </Card>
      )}

      <p className="mt-8 text-xs text-slate-500 dark:text-slate-400">
        Прогресс хранится только в этом браузере — экспорт и импорт JSON в{' '}
        <Link to="/settings" className="underline">
          настройках
        </Link>
        .
      </p>
    </div>
  );
}
