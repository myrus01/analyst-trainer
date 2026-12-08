import { useId, type ReactNode } from 'react';
import { cx } from '../../lib/cx';
import type { Parsed } from './lib';

export function NumField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  parsed?: Parsed;
  suffix?: ReactNode;
  hint?: ReactNode;
  className?: string;
  width?: string;
}) {
  const { label, value, onChange, parsed, suffix, hint, className, width = 'w-28' } = props;
  const id = useId();
  const error = parsed && !parsed.ok ? parsed.error : null;
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700 dark:text-slate-200">
        {label}
      </label>
      <div className="mt-1 flex items-center gap-2">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          className={cx(
            width,
            'rounded-lg border bg-white px-3 py-1.5 font-mono text-sm tabular-nums outline-none focus:ring-2 focus:ring-indigo-500/40 dark:bg-slate-900',
            error
              ? 'border-rose-400 dark:border-rose-700'
              : 'border-slate-300 dark:border-slate-700',
          )}
        />
        {suffix}
      </div>
      {error ? (
        <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{error}</p>
      ) : (
        hint && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      )}
    </div>
  );
}

export function Segmented<T extends string>(props: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
}) {
  const { value, options, onChange, ariaLabel, size = 'md' } = props;
  return (
    <div
      className="inline-flex rounded-lg border border-slate-300 p-0.5 dark:border-slate-700"
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={cx(
            'rounded-md',
            size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-sm',
            value === o.value
              ? 'bg-indigo-600 text-white dark:bg-indigo-500'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function BigStat(props: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'default' | 'good' | 'bad' | 'warn';
}) {
  const { label, value, sub, tone = 'default' } = props;
  return (
    <div
      className={cx(
        'rounded-lg px-3 py-2.5',
        tone === 'good' && 'bg-emerald-50 dark:bg-emerald-950/40',
        tone === 'bad' && 'bg-rose-50 dark:bg-rose-950/40',
        tone === 'warn' && 'bg-amber-50 dark:bg-amber-950/40',
        tone === 'default' && 'bg-slate-50 dark:bg-slate-800/60',
      )}
    >
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-0.5 text-xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{sub}</div>}
    </div>
  );
}

export function ChartTooltipBox({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md dark:border-slate-700 dark:bg-slate-900">
      {children}
    </div>
  );
}
