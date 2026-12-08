import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ClaudeGradePanel, VerdictNote } from '../../components/ClaudeGrade';
import { IconArrowLeft, IconCheck, IconX } from '../../components/icons';
import { Markdown } from '../../components/Markdown';
import { Button, Card, LevelBadge, ProgressBar, Spinner } from '../../components/ui';
import { parseStoredGrade, type CaseAiGrade } from '../../lib/claude/caseGrade';
import { cx } from '../../lib/cx';
import { formatDuration } from '../../lib/format';
import { caseGradeInput } from '../cases/aiInput';
import { CASE_BY_ID, loadCaseSolution } from '../cases/content';
import { CASE_SECTIONS, type Case } from '../cases/types';
import { formatValue, generateVariant, renderText, solveVariant } from '../probability/engine';
import { TEMPLATE_BY_ID } from '../probability/templates';
import { TOPIC_LABEL, type AnswerField, type ProbTemplate } from '../probability/types';
import { sqlTagLabel } from '../sql/tags';
import { TASK_BY_ID } from '../sql/tasks';
import type { SqlTask } from '../sql/types';
import { gradeAb, makeAbQuestion, type AbQuestion } from './ab';
import { gradeSession } from './grading';
import { caseAnswered, caseResult, gradeProb, totalPoints } from './session';
import { recordAttempts, saveCaseAi, saveSession } from './store';
import {
  BLOCKS,
  MAX_POINTS,
  type AbBlock,
  type BlockResult,
  type CaseBlock,
  type MockSession,
  type ProbBlock,
  type ResultStatus,
  type SqlBlock,
} from './types';
import { useProbSolution } from './useProbSolution';

const STATUS: Record<ResultStatus, { label: string; cls: string }> = {
  ok: {
    label: 'верно',
    cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  },
  partial: {
    label: 'частично',
    cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  },
  wrong: { label: 'неверно', cls: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300' },
  empty: {
    label: 'нет ответа',
    cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  },
  pending: {
    label: 'самопроверка',
    cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300',
  },
};

function StatusChip({ status }: { status: ResultStatus }) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        STATUS[status].cls,
      )}
    >
      {STATUS[status].label}
    </span>
  );
}

const Mark = ({ ok }: { ok: boolean }) =>
  ok ? (
    <IconCheck size={16} className="text-emerald-600 dark:text-emerald-400" aria-label="верно" />
  ) : (
    <IconX size={16} className="text-rose-600 dark:text-rose-400" aria-label="неверно" />
  );

const when = (ts: number) =>
  new Date(ts).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

function probValue(f: AnswerField, x: number): string {
  if (f.kind === 'int') return formatValue(x, 'int');
  if (f.kind === 'prob' || f.kind === 'share') return `${formatValue(x)} (${formatValue(x, '%')})`;
  return formatValue(x);
}

function abValue(f: AnswerField, x: number): string {
  if (f.key === 'p') return x < 0.001 ? formatValue(x, 's2') : formatValue(x, '4');
  if (f.kind === 'int') return formatValue(x, 'int');
  return formatValue(x, '3');
}

function BlockCard({
  index,
  result,
  aside,
  children,
}: {
  index: number;
  result?: BlockResult;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const spec = BLOCKS[index];
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">
          {index + 1}. {spec.title}
        </h3>
        {result && <StatusChip status={result.status} />}
        {result && (
          <span className="text-sm text-slate-500 tabular-nums dark:text-slate-400">
            {result.points}/{result.max} б. · {result.note}
          </span>
        )}
        <span className="ml-auto">{aside}</span>
      </div>
      <div className="mt-3 space-y-3">{children}</div>
    </Card>
  );
}

function SqlReport({
  i,
  task,
  block,
  result,
}: {
  i: number;
  task?: SqlTask;
  block: SqlBlock;
  result?: BlockResult;
}) {
  return (
    <BlockCard
      index={i}
      result={result}
      aside={
        task && (
          <Link
            to={`/sql/${task.id}`}
            className="text-sm text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Задача в модуле SQL →
          </Link>
        )
      }
    >
      {task && (
        <p className="flex items-center gap-2 text-sm">
          <LevelBadge level={task.level} />
          <span className="font-mono text-xs text-slate-500">{task.id}</span>
          {task.title}
        </p>
      )}
      <pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-xs leading-relaxed text-slate-100">
        {block.sql.trim() || '—'}
      </pre>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Эталон здесь не показывается: в модуле SQL задача решается с подсказками, а эталон
        открывается по правилам модуля.
      </p>
    </BlockCard>
  );
}

function ProbReport({
  i,
  tpl,
  block,
  result,
}: {
  i: number;
  tpl?: ProbTemplate;
  block: ProbBlock;
  result?: BlockResult;
}) {
  const { sol, error } = useProbSolution(tpl);
  const view = useMemo(() => {
    if (!tpl || !sol) return null;
    const variant = generateVariant(tpl, block.seed, sol);
    return { variant, env: solveVariant(sol, variant.params), grade: gradeProb(tpl, sol, block) };
  }, [tpl, sol, block]);
  return (
    <BlockCard
      index={i}
      result={result}
      aside={
        tpl && (
          <Link
            to={`/probability?topic=${tpl.topic}`}
            className="text-sm text-indigo-600 hover:underline dark:text-indigo-400"
          >
            {TOPIC_LABEL[tpl.topic]} →
          </Link>
        )
      }
    >
      {error && <p className="text-sm text-rose-700">Не удалось загрузить разбор: {error}</p>}
      {!view && !error && <Spinner className="text-slate-400" />}
      {tpl && sol && view && (
        <>
          <p className="flex items-center gap-2 text-sm">
            <LevelBadge level={tpl.level} />
            <span className="font-mono text-xs text-slate-500">{tpl.id}</span>
            {tpl.title}
          </p>
          <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
            <Markdown>{renderText(tpl.question, view.env)}</Markdown>
          </div>
          {tpl.kind === 'numeric' ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-1 pr-3 font-medium">Поле</th>
                  <th className="py-1 pr-3 font-medium">Ответ</th>
                  <th className="py-1 pr-3 font-medium">Верно</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {tpl.answers.map((f, k) => (
                  <tr key={f.key} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-1.5 pr-3">{f.label}</td>
                    <td className="py-1.5 pr-3 font-mono">{block.inputs[f.key]?.trim() || '—'}</td>
                    <td className="py-1.5 pr-3 font-mono">{probValue(f, view.env[f.key])}</td>
                    <td className="py-1.5">
                      <Mark ok={Boolean(view.grade.fields?.[k]?.ok)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <ul className="space-y-1.5">
              {(view.variant.options ?? []).map((k) => {
                const o = sol.options![k];
                const picked = block.selected.includes(k);
                return (
                  <li
                    key={k}
                    className={cx(
                      'rounded-lg border px-3 py-2 text-sm',
                      o.correct
                        ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-slate-800',
                    )}
                  >
                    <span className="flex items-start gap-2">
                      <span className="mt-0.5 w-4 shrink-0">
                        {picked && <Mark ok={o.correct} />}
                      </span>
                      <span>
                        {renderText(o.text, view.env)}
                        <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">
                          <b>{o.correct ? 'Отметить. ' : 'Не отмечать. '}</b>
                          {renderText(o.why, view.env)}
                        </span>
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <details className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <summary className="cursor-pointer text-sm font-medium">Разбор по шагам</summary>
            <div className="mt-2">
              <Markdown>{renderText(sol.steps, view.env)}</Markdown>
            </div>
          </details>
        </>
      )}
    </BlockCard>
  );
}

function AbReport({
  i,
  q,
  block,
  result,
}: {
  i: number;
  q: AbQuestion;
  block: AbBlock;
  result?: BlockResult;
}) {
  const g = gradeAb(q, block.inputs, block.choice);
  return (
    <BlockCard
      index={i}
      result={result}
      aside={
        <Link to="/ab" className="text-sm text-indigo-600 hover:underline dark:text-indigo-400">
          A/B-лаборатория →
        </Link>
      }
    >
      <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
        <Markdown>{q.text}</Markdown>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500 dark:text-slate-400">
            <th className="py-1 pr-3 font-medium">Поле</th>
            <th className="py-1 pr-3 font-medium">Ответ</th>
            <th className="py-1 pr-3 font-medium">Верно</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {q.fields.map((f, k) => (
            <tr key={f.key} className="border-t border-slate-100 dark:border-slate-800">
              <td className="py-1.5 pr-3">{f.label}</td>
              <td className="py-1.5 pr-3 font-mono">{block.inputs[f.key]?.trim() || '—'}</td>
              <td className="py-1.5 pr-3 font-mono">
                {(q.accept?.[f.key] ?? [q.expected[f.key]]).map((x) => abValue(f, x)).join(' или ')}
              </td>
              <td className="py-1.5">
                <Mark ok={g.fields[k].ok} />
              </td>
            </tr>
          ))}
          {q.choice && (
            <tr className="border-t border-slate-100 dark:border-slate-800">
              <td className="py-1.5 pr-3">{q.choice.label}</td>
              <td className="py-1.5 pr-3">
                {q.choice.options.find((o) => o.key === block.choice)?.text ?? '—'}
              </td>
              <td className="py-1.5 pr-3">
                {q.choice.options.find((o) => o.key === q.choice!.answer)?.text}
              </td>
              <td className="py-1.5">
                <Mark ok={Boolean(g.choiceOk)} />
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <details className="rounded-lg border border-slate-200 p-3 dark:border-slate-800" open>
        <summary className="cursor-pointer text-sm font-medium">Решение</summary>
        <div className="mt-2">
          <Markdown>{q.explanation}</Markdown>
        </div>
      </details>
    </BlockCard>
  );
}

function CaseReport({
  i,
  sessionId,
  c,
  block,
  result,
  ticked,
  grade,
  onRate,
}: {
  i: number;
  sessionId: string;
  c?: Case;
  block: CaseBlock;
  result?: BlockResult;
  ticked?: number[];
  grade?: CaseAiGrade;
  onRate: (ticked: number[], rubricSize: number) => Promise<void>;
}) {
  const [rubric, setRubric] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [marks, setMarks] = useState<number[]>(ticked ?? []);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!c) return;
    let alive = true;
    loadCaseSolution(c).then(
      (s) => alive && setRubric(s.rubric),
      (e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      alive = false;
    };
  }, [c]);
  const answered = caseAnswered(block);
  const dirty = JSON.stringify([...marks].sort()) !== JSON.stringify([...(ticked ?? [])].sort());

  return (
    <BlockCard
      index={i}
      result={result}
      aside={
        c && (
          <Link
            to={`/cases/${c.id}`}
            className="text-sm text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Кейс в модуле →
          </Link>
        )
      }
    >
      {c && (
        <p className="text-sm">
          <span className="mr-2 font-mono text-xs text-slate-500">{c.id}</span>
          {c.title}
        </p>
      )}
      {answered ? (
        <div className="space-y-2">
          {CASE_SECTIONS.filter((s) => block.sections[s.key]?.trim()).map((s) => (
            <div
              key={s.key}
              className="rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800/60"
            >
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {s.title}
              </div>
              <p className="mt-0.5 whitespace-pre-wrap">{block.sections[s.key]}</p>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">Ответа на кейс нет.</p>
      )}
      {answered && (
        <div
          id="case-rubric"
          className="scroll-mt-20 rounded-lg border border-slate-200 p-3 dark:border-slate-800"
        >
          <h4 className="text-sm font-semibold">Самопроверка по рубрике</h4>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Отметь пункты, которые действительно есть в ответе выше. Балл за кейс — доля отмеченных
            пунктов от {BLOCKS[i].points}.
          </p>
          {error && (
            <p className="mt-2 text-sm text-rose-700">Не удалось загрузить рубрику: {error}</p>
          )}
          {!rubric && !error && <Spinner className="mt-2 text-slate-400" />}
          {rubric && (
            <>
              <ul className="mt-2 space-y-1">
                {rubric.map((item, k) => (
                  <li key={k}>
                    <label className="flex cursor-pointer gap-2.5 rounded-md px-1.5 py-1 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <input
                        type="checkbox"
                        className="mt-0.5 accent-indigo-600"
                        checked={marks.includes(k)}
                        onChange={() =>
                          setMarks((m) => (m.includes(k) ? m.filter((x) => x !== k) : [...m, k]))
                        }
                      />
                      <span className="min-w-0 flex-1">
                        {item}
                        <VerdictNote grade={grade} index={k} />
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  disabled={saving || (!dirty && ticked !== undefined)}
                  onClick={() => {
                    setSaving(true);
                    void onRate(marks, rubric.length).finally(() => setSaving(false));
                  }}
                >
                  {ticked === undefined ? 'Сохранить самопроверку' : 'Обновить оценку'}
                </Button>
                <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  отмечено {marks.length} из {rubric.length}
                </span>
              </div>
              {c && (
                <ClaudeGradePanel
                  jobKey={`interview:${sessionId}`}
                  grade={grade}
                  ticked={ticked ?? []}
                  build={async () => caseGradeInput(c, block.sections, await loadCaseSolution(c))}
                  persist={(g) => saveCaseAi(sessionId, g)}
                  onAccept={(items) => {
                    setMarks(items);
                    setSaving(true);
                    void onRate(items, rubric.length).finally(() => setSaving(false));
                  }}
                />
              )}
            </>
          )}
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Полный эталонный разбор — в разделе «Кейсы»: он откроется после ответа там.
          </p>
        </div>
      )}
    </BlockCard>
  );
}

/** Отчёт по завершённому собеседованию: итог, блоки, что подтянуть. */
export function Report({ session }: { session: MockSession }) {
  const [regrading, setRegrading] = useState(false);
  const [regradeError, setRegradeError] = useState<string | null>(null);
  const results = session.results;
  const total = results ? totalPoints(results) : 0;
  const duration = (session.finishedAt ?? session.startedAt) - session.startedAt;
  const casePending = results?.some((r) => r.status === 'pending');

  const regrade = async () => {
    setRegrading(true);
    setRegradeError(null);
    try {
      const { session: graded, attempts } = await gradeSession(session);
      await saveSession(graded);
      await recordAttempts(session.finishedAt ?? Date.now(), attempts);
    } catch (e) {
      console.error(e);
      setRegradeError(e instanceof Error ? e.message : String(e));
    } finally {
      setRegrading(false);
    }
  };

  const rate = async (ticked: number[], rubricSize: number) => {
    if (!results) return;
    const idx = session.blocks.findIndex((b) => b.kind === 'case');
    const b = session.blocks[idx];
    if (b?.kind !== 'case') return;
    const r = caseResult(BLOCKS[idx].points, caseAnswered(b), ticked, rubricSize);
    await saveSession({
      ...session,
      caseTicked: ticked,
      results: results.map((x, k) => (k === idx ? r : x)),
    });
  };

  const improve: { to: string; text: string }[] = [];
  session.blocks.forEach((b, k) => {
    const r = results?.[k];
    if (!r || r.status === 'ok' || r.status === 'pending') return;
    if (b.kind === 'sql') {
      const t = TASK_BY_ID.get(b.taskId);
      if (!t) return;
      improve.push({ to: `/sql/${t.id}`, text: `SQL ${t.level}: ${t.title}` });
      for (const tag of t.tags.slice(0, 2)) {
        improve.push({
          to: `/sql?tag=${encodeURIComponent(tag)}`,
          text: `SQL-задачи по теме «${sqlTagLabel(tag)}»`,
        });
      }
    } else if (b.kind === 'prob') {
      const t = TEMPLATE_BY_ID.get(b.templateId);
      if (t)
        improve.push({
          to: `/probability?topic=${t.topic}`,
          text: `Вероятность: ${TOPIC_LABEL[t.topic]}`,
        });
    } else if (b.kind === 'ab') {
      improve.push({
        to: '/ab',
        text: 'A/B-лаборатория: калькулятор, симулятор и разборы экспериментов',
      });
    } else {
      const c = CASE_BY_ID.get(b.caseId);
      if (c)
        improve.push({ to: `/cases/${c.id}`, text: `Кейс «${c.title}» — с эталонным разбором` });
    }
  });
  const uniqueImprove = improve.filter((x, k) => improve.findIndex((y) => y.to === x.to) === k);

  return (
    <div className="mx-auto max-w-5xl">
      <Link
        to="/interview"
        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <IconArrowLeft size={16} /> Собеседование
      </Link>
      <h1 className="mt-3 text-2xl font-semibold">Отчёт о собеседовании</h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        {when(session.startedAt)} · заняло {formatDuration(duration)} из{' '}
        {Math.round(session.limitMs / 60_000)} мин ·{' '}
        {session.endedBy === 'time' ? 'завершено по таймеру' : 'завершено досрочно'}
      </p>

      {!results ? (
        <Card className="mt-5">
          <p className="text-sm">Ответы ещё не проверены — проверка прервалась.</p>
          <Button
            className="mt-3"
            variant="primary"
            disabled={regrading}
            onClick={() => void regrade()}
          >
            {regrading && <Spinner />} Проверить ответы
          </Button>
          {regradeError && (
            <p className="mt-2 text-sm text-rose-700 dark:text-rose-300">
              Проверка не удалась: {regradeError}
            </p>
          )}
        </Card>
      ) : (
        <>
          <Card className="mt-5">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Итог</div>
                <div className="text-3xl font-semibold tabular-nums">
                  {total}
                  <span className="text-lg text-slate-400">/{MAX_POINTS}</span>
                </div>
              </div>
              <div className="min-w-48 flex-1">
                <ProgressBar
                  value={total}
                  max={MAX_POINTS}
                  label={`Итог: ${total} из ${MAX_POINTS} баллов`}
                />
                {casePending && (
                  <p className="mt-2 text-xs text-indigo-700 dark:text-indigo-300">
                    Кейс ждёт самопроверки —{' '}
                    <a
                      href="#case-rubric"
                      onClick={(e) => {
                        e.preventDefault();
                        document
                          .getElementById('case-rubric')
                          ?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="underline"
                    >
                      отметь пункты рубрики
                    </a>
                    , и баллы за него добавятся.
                  </p>
                )}
              </div>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-1.5 pr-3 font-medium">Блок</th>
                    <th className="py-1.5 pr-3 font-medium">Время</th>
                    <th className="py-1.5 pr-3 font-medium">Результат</th>
                    <th className="py-1.5 text-right font-medium">Баллы</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {BLOCKS.map((b, k) => {
                    const spent = session.spentMs[k] ?? 0;
                    const over = spent > b.minutes * 60_000 * 1.25;
                    return (
                      <tr key={k}>
                        <td className="py-2 pr-3">
                          {k + 1}. {b.title}
                        </td>
                        <td
                          className={cx(
                            'py-2 pr-3 tabular-nums',
                            over
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-600 dark:text-slate-300',
                          )}
                          title={`ориентир ${b.minutes} мин`}
                        >
                          {spent > 0 ? formatDuration(spent) : '—'} / {b.minutes} мин
                        </td>
                        <td className="py-2 pr-3">
                          <StatusChip status={results[k].status} />
                        </td>
                        <td className="py-2 text-right tabular-nums">
                          {results[k].points}/{results[k].max}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="mt-4">
            <h2 className="font-semibold">Что подтянуть</h2>
            {uniqueImprove.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                {casePending
                  ? 'Ошибок в проверяемых блоках нет. Осталась самопроверка кейса.'
                  : 'Все блоки — верно. Следующее собеседование стоит пройти через несколько дней: задачи подберутся из новых.'}
              </p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {uniqueImprove.map((x) => (
                  <li key={x.to}>
                    <Link
                      to={x.to}
                      className="text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      {x.text}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              Баллы модулей собеседование не меняет. Проверки SQL и задач на вероятность учтены в
              точности и{' '}
              <Link to="/progress#weak" className="underline">
                слабых темах
              </Link>
              .
            </p>
          </Card>
        </>
      )}

      <div className="mt-4 space-y-4">
        {session.blocks.map((b, k) => {
          const r = results?.[k];
          if (b.kind === 'sql')
            return <SqlReport key={k} i={k} task={TASK_BY_ID.get(b.taskId)} block={b} result={r} />;
          if (b.kind === 'prob')
            return (
              <ProbReport
                key={k}
                i={k}
                tpl={TEMPLATE_BY_ID.get(b.templateId)}
                block={b}
                result={r}
              />
            );
          if (b.kind === 'ab')
            return (
              <AbReport key={k} i={k} q={makeAbQuestion(b.type, b.seed)} block={b} result={r} />
            );
          return (
            <CaseReport
              key={k}
              i={k}
              c={CASE_BY_ID.get(b.caseId)}
              block={b}
              result={r}
              ticked={session.caseTicked}
              grade={parseStoredGrade(session.caseAi)}
              sessionId={session.id}
              onRate={rate}
            />
          );
        })}
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        <Link
          to="/interview"
          className="inline-flex items-center rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400"
        >
          К собеседованиям
        </Link>
        <Link
          to="/progress"
          className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          Прогресс
        </Link>
      </div>
    </div>
  );
}
