import { useEffect, useState } from 'react';
import { IconClock } from '../../components/icons';
import { cx } from '../../lib/cx';

const mmss = (ms: number) => {
  const s = Math.floor(Math.abs(ms) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/** Обратный отсчёт «как на собеседовании». После нуля показывает перерасход. */
export function Timer({
  startedAt,
  limitMs,
  stoppedAt,
  doneLabel = 'решено за',
}: {
  startedAt: number;
  limitMs: number;
  stoppedAt?: number;
  /** Подпись после остановки: «решено за 07:12». */
  doneLabel?: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (stoppedAt) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [stoppedAt]);
  const elapsed = (stoppedAt ?? now) - startedAt;
  const left = limitMs - elapsed;
  const over = left < 0;
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono text-sm tabular-nums',
        stoppedAt
          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
          : over
            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
            : left < 60_000
              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
      )}
      title={stoppedAt ? 'Остановлено' : over ? 'Время вышло' : 'Осталось времени'}
      role="timer"
    >
      <IconClock size={15} />
      {stoppedAt ? `${doneLabel} ${mmss(elapsed)}` : over ? `+${mmss(left)} сверх` : mmss(left)}
    </span>
  );
}
