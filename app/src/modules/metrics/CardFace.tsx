import type { ReactNode } from 'react';
import { Tag } from '../../components/ui';
import { CARD_BY_ID } from './content';
import { GROUP_LABEL, type MetricCard } from './types';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
        {title}
      </div>
      <div className="mt-1 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
        {children}
      </div>
    </div>
  );
}

/** Лицевая сторона: только термин. */
export function CardFront({ card }: { card: MetricCard }) {
  return (
    <div className="text-center">
      <div className="text-xs text-slate-500 dark:text-slate-400">{GROUP_LABEL[card.group]}</div>
      <div className="mt-3 text-4xl font-semibold tracking-tight break-words sm:text-5xl">
        {card.term}
      </div>
    </div>
  );
}

/** Оборотная сторона: расшифровка, формула, смысл, контр-метрики. */
export function CardBack({ card }: { card: MetricCard }) {
  return (
    <div className="space-y-4">
      <div>
        <div className="text-lg font-semibold">{card.ru}</div>
        <div className="text-sm text-slate-500 dark:text-slate-400">{card.name}</div>
      </div>
      <Section title="Формула">
        <div className="rounded-lg bg-indigo-50 px-3 py-2 font-medium text-indigo-950 dark:bg-indigo-950/50 dark:text-indigo-100">
          {card.formula}
        </div>
      </Section>
      <Section title="Что показывает">{card.meaning}</Section>
      <Section title="Контр-метрики">{card.counter}</Section>
      {card.note && <Section title="На заметку">{card.note}</Section>}
      {card.related && card.related.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          Связаны:
          {card.related.map((id) => (
            <Tag key={id}>{CARD_BY_ID.get(id)?.term ?? id}</Tag>
          ))}
        </div>
      )}
    </div>
  );
}
