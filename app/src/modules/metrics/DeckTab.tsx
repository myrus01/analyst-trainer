import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconChevron } from '../../components/icons';
import { Card, Tag } from '../../components/ui';
import { cx } from '../../lib/cx';
import { localDay } from '../../lib/format';
import { useProgressMap } from '../../lib/progress/hooks';
import {
  cardStatus,
  daysBetween,
  formatInterval,
  type CardStatus,
  type SrsState,
} from '../../lib/srs';
import { CardBack } from './CardFace';
import { deckStats, NEW_PER_DAY, newCardsToday, srsStates } from './cards';
import { CARD_IDS, CARDS } from './content';
import { CARD_GROUPS, GROUP_LABEL, type CardGroup } from './types';

const STATUS_LABEL: Record<CardStatus, string> = {
  new: 'новая',
  learning: 'изучается',
  mature: 'выучена',
};

const STATUS_STYLE: Record<CardStatus, string> = {
  new: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  learning: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  mature: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
};

function dueText(s: SrsState | undefined, today: string): string {
  if (!s) return '';
  const d = daysBetween(today, s.due);
  if (d <= 0) return 'повторить сегодня';
  if (d === 1) return 'повтор завтра';
  return `повтор через ${formatInterval(d)}`;
}

function StatTile({ label, value, accent }: { label: string; value: number; accent?: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className={cx('text-lg font-semibold tabular-nums', accent)}>{value}</div>
    </div>
  );
}

export function DeckTab() {
  const progress = useProgressMap('cards');
  const today = localDay();
  const states = useMemo(() => srsStates(progress), [progress]);
  const [group, setGroup] = useState<CardGroup | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const stats = deckStats(CARD_IDS, states, today);
  const newLeft = Math.min(
    stats.byStatus.new,
    Math.max(0, NEW_PER_DAY - newCardsToday(progress, today)),
  );
  const sessionSize = stats.due + newLeft;
  const list = group ? CARDS.filter((c) => c.group === group) : CARDS;

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1 basis-80 text-sm text-slate-600 dark:text-slate-300">
            <p>
              {CARDS.length} карточек: аббревиатура → расшифровка, формула, что показывает,
              контр-метрика. Повторение по SM-2: оцени, насколько легко вспомнилось, — и карточка
              вернётся через день, неделю или месяц. В день добавляется до {NEW_PER_DAY} новых.
            </p>
            {progress && (
              <Link
                to="/metrics/review"
                className={cx(
                  'mt-3 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium',
                  sessionSize > 0
                    ? 'bg-indigo-600 text-white hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400'
                    : 'border border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800',
                )}
              >
                {sessionSize > 0
                  ? `Повторить: ${stats.due} по расписанию + ${newLeft} новых`
                  : 'На сегодня всё — открыть сессию'}
                <IconChevron size={14} />
              </Link>
            )}
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-4">
            <StatTile label="Новые" value={stats.byStatus.new} />
            <StatTile
              label="Изучаются"
              value={stats.byStatus.learning}
              accent="text-amber-700 dark:text-amber-300"
            />
            <StatTile
              label="Выучены"
              value={stats.byStatus.mature}
              accent="text-emerald-700 dark:text-emerald-300"
            />
            <StatTile
              label="К повтору"
              value={stats.due}
              accent="text-indigo-700 dark:text-indigo-300"
            />
          </div>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-1.5">
        <Tag active={group === null} onClick={() => setGroup(null)}>
          Все · {CARDS.length}
        </Tag>
        {CARD_GROUPS.map((g) => {
          const n = CARDS.filter((c) => c.group === g.id).length;
          return n > 0 ? (
            <Tag key={g.id} active={group === g.id} onClick={() => setGroup(g.id)}>
              {g.label} · {n}
            </Tag>
          ) : null;
        })}
        {group && (
          <Link
            to={`/metrics/review?group=${group}`}
            className="ml-auto text-sm text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Повторить только эту группу →
          </Link>
        )}
      </div>

      <ul className="space-y-2">
        {list.map((c) => {
          const s = states.get(c.id);
          const status = cardStatus(s);
          const isOpen = open === c.id;
          return (
            <li
              key={c.id}
              className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : c.id)}
                aria-expanded={isOpen}
                className="flex w-full items-center gap-3 px-4 py-3 text-left"
              >
                <span className="w-28 shrink-0 truncate font-semibold sm:w-40">{c.term}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-slate-600 dark:text-slate-300">
                  {c.ru}
                  <span className="ml-2 hidden text-xs text-slate-400 lg:inline">
                    {GROUP_LABEL[c.group]}
                  </span>
                </span>
                <span className="hidden text-xs text-slate-500 sm:inline dark:text-slate-400">
                  {dueText(s, today)}
                </span>
                <span className={cx('rounded-full px-2 py-0.5 text-xs', STATUS_STYLE[status])}>
                  {STATUS_LABEL[status]}
                </span>
                <IconChevron
                  size={16}
                  className={cx(
                    'shrink-0 text-slate-400 transition-transform',
                    isOpen && 'rotate-90',
                  )}
                />
              </button>
              {isOpen && (
                <div className="border-t border-slate-200 px-4 py-4 dark:border-slate-800">
                  <CardBack card={c} />
                  {s && (
                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                      Повторений: {s.reviews} · забыта раз: {s.lapses} · интервал{' '}
                      {formatInterval(s.interval)} · EF {s.ef.toFixed(2).replace('.', ',')}
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Свою карточку можно добавить файлом <code>src/content/metrics/cards/&lt;id&gt;.json</code> с
        теми же полями (term, name, ru, group, order, formula, meaning, counter) — после пересборки
        она появится в колоде. Проверка: <code>npm test</code>.
      </p>
    </div>
  );
}
