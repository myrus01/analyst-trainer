import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  acceptedItems,
  ClaudeError,
  gradeCaseWithClaude,
  type CaseAiGrade,
  type CaseGradeInput,
  type Verdict,
} from '../lib/claude/caseGrade';
import { modelInfo, useClaudeConfig } from '../lib/claude/config';
import { gradeJob, runGradeJob, type GradeJob } from '../lib/claude/jobs';
import { cx } from '../lib/cx';
import { useOnline } from '../lib/pwa';
import { IconCheck } from './icons';
import { Button, Spinner } from './ui';

const VERDICTS: Record<Verdict, { label: string; cls: string }> = {
  yes: {
    label: 'раскрыт',
    cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  partial: {
    label: 'частично',
    cls: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
  },
  no: { label: 'нет', cls: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300' },
};

/** Отметка Claude под пунктом рубрики (внутри label — только строчные элементы). */
export function VerdictNote({ grade, index }: { grade?: CaseAiGrade; index: number }) {
  if (!grade || index >= grade.verdicts.length) return null;
  const v = grade.verdicts[index];
  return (
    <span className="mt-1 block text-xs leading-relaxed text-slate-600 dark:text-slate-300">
      <span
        className={cx(
          'mr-1.5 inline-block rounded px-1.5 py-px font-medium',
          v ? VERDICTS[v].cls : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
        )}
      >
        Claude: {v ? VERDICTS[v].label : 'без оценки'}
      </span>
      {grade.comments[index]}
    </span>
  );
}

const money = (x: number) => `$${x < 0.01 ? x.toFixed(4) : x.toFixed(2)}`;
const int = (n: number) => n.toLocaleString('ru-RU');

interface PanelProps {
  /** Что оцениваем: кейс и прохождение. При смене ключа панель нужно пересоздать (key). */
  jobKey: string;
  grade?: CaseAiGrade;
  /** Текущие отметки самопроверки. */
  ticked: number[];
  /** Собирает условие, рубрику и ответ — в момент нажатия «Оценить». */
  build: () => Promise<CaseGradeInput>;
  /** Сохраняет оценку в прогресс; срабатывает, даже если страницу уже закрыли. */
  persist: (g: CaseAiGrade) => Promise<void>;
  /** Оценка пришла, пока панель открыта. */
  onResult?: (g: CaseAiGrade) => void;
  /** «Принять отметки Claude» — индексы пунктов с вердиктом «раскрыт». */
  onAccept: (items: number[]) => void;
}

/** Оценка ответа на кейс через Claude API: запуск по кнопке, отмена, итог и принятие отметок. */
export function ClaudeGradePanel({
  jobKey,
  grade,
  ticked,
  build,
  persist,
  onResult,
  onAccept,
}: PanelProps) {
  const cfg = useClaudeConfig();
  const online = useOnline();
  const [job, setJob] = useState<GradeJob | undefined>(() => gradeJob(jobKey));
  const [error, setError] = useState<{ text: string; quiet: boolean } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const onResultRef = useRef(onResult);
  useEffect(() => {
    onResultRef.current = onResult;
  });

  useEffect(() => {
    if (!job) return;
    let alive = true;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    job.promise.then(
      (g) => {
        if (!alive) return;
        onResultRef.current?.(g);
        setJob(undefined);
      },
      (e: unknown) => {
        if (!alive) return;
        setError({
          text: e instanceof Error ? e.message : String(e),
          quiet: e instanceof ClaudeError && e.kind === 'aborted',
        });
        setJob(undefined);
      },
    );
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [job]);

  const start = () => {
    const { apiKey, model } = cfg;
    setError(null);
    setNow(Date.now());
    setJob(
      runGradeJob(
        jobKey,
        async (signal) => gradeCaseWithClaude(await build(), { apiKey, model, signal }),
        persist,
      ),
    );
  };

  const model = modelInfo(cfg.model);
  const accepted = grade ? acceptedItems(grade) : [];
  const same = accepted.length === ticked.length && accepted.every((i) => ticked.includes(i));
  const count = (v: Verdict) => grade?.verdicts.filter((x) => x === v).length ?? 0;

  return (
    <div className="mt-4 rounded-lg border border-indigo-200 bg-indigo-50/60 p-3 dark:border-indigo-900 dark:bg-indigo-950/20">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Оценка Claude</h3>
        {grade && (
          <span className="text-xs text-slate-600 tabular-nums dark:text-slate-300">
            раскрыто {count('yes')} из {grade.verdicts.length}
            {count('partial') > 0 && `, частично ${count('partial')}`}
          </span>
        )}
      </div>

      {!cfg.apiKey && !grade && !job && (
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Claude может проверить ответ по этой рубрике и подсказать, что усилить. Нужен собственный
          ключ Claude API —{' '}
          <Link to="/settings" className="text-indigo-700 underline dark:text-indigo-300">
            добавь его в настройках
          </Link>
          .
        </p>
      )}

      {grade && (
        <div className="mt-2 space-y-2 text-sm">
          {grade.summary && <p className="leading-relaxed">{grade.summary}</p>}
          {grade.nextSteps.length > 0 && (
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Что усилить
              </div>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 leading-relaxed">
                {grade.nextSteps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Отметки Claude — у пунктов рубрики. Это мнение модели, а не вердикт: решение по каждому
            пункту за тобой. «Принять отметки» отметит пункты со статусом «раскрыт», «частично» — на
            твоё усмотрение.
          </p>
          <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {modelInfo(grade.model)?.label ?? grade.model}
            {grade.fallback && ' (резервная модель: выбранная отклонила запрос)'} ·{' '}
            {int(grade.inputTokens)} + {int(grade.outputTokens)} токенов
            {grade.costUsd !== undefined && ` · ≈ ${money(grade.costUsd)}`} ·{' '}
            {new Date(grade.at).toLocaleString('ru-RU', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
        </div>
      )}

      {job ? (
        <div role="status" className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <Spinner className="text-indigo-500" />
          <span className="tabular-nums">
            Claude читает ответ… {Math.max(0, Math.round((now - job.startedAt) / 1000))} с
          </span>
          <Button variant="ghost" onClick={() => job.ctrl.abort()}>
            Отменить
          </Button>
        </div>
      ) : (
        (grade || cfg.apiKey) && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {grade && (
              <Button variant="primary" disabled={same} onClick={() => onAccept(accepted)}>
                <IconCheck size={16} /> Принять отметки
              </Button>
            )}
            {cfg.apiKey && (
              <Button variant={grade ? 'ghost' : 'primary'} onClick={start} disabled={!online}>
                {grade ? 'Оценить заново' : 'Оценить через Claude'}
              </Button>
            )}
            {cfg.apiKey && !online && (
              <span className="text-xs text-amber-800 dark:text-amber-300">
                Нет сети — оценка через Claude недоступна.
              </span>
            )}
            {cfg.apiKey && online && !grade && model && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {model.label}: {model.note}
              </span>
            )}
          </div>
        )
      )}

      {error && (
        <p
          role="alert"
          className={cx(
            'mt-2 text-sm',
            error.quiet ? 'text-slate-500 dark:text-slate-400' : 'text-rose-700 dark:text-rose-300',
          )}
        >
          {error.text}
        </p>
      )}
    </div>
  );
}
