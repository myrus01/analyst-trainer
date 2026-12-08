import { Link, useSearchParams } from 'react-router-dom';
import { IconFolder } from '../../components/icons';
import { Card, LevelBadge, ProgressBar, Tag } from '../../components/ui';
import { useProgressMap } from '../../lib/progress/hooks';
import { COMPANY_LABEL, LEVELS } from '../sql/types';
import { PROJECTS } from './content';
import { countByStatus, isGithubUrl, readState, stagesDone } from './state';
import { STATUS_LABEL, STATUSES, type ProjectStatus } from './types';
import { StatusChip } from './ui';

const LEVEL_TITLE = {
  A: 'Уровень A — первые проекты: SQL-витрина, EDA, воронка',
  B: 'Уровень B — когорты, A/B-тесты, юнит-экономика, сегментация',
  C: 'Уровень C — ML, расследование метрики, продвинутые эксперименты',
} as const;

export default function ProjectsPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('status');
  const filter = STATUSES.includes(raw as ProjectStatus) ? (raw as ProjectStatus) : null;
  const progress = useProgressMap('projects');
  const states = new Map(PROJECTS.map((p) => [p.id, readState(progress?.get(p.id), p)]));
  const counts = countByStatus([...states.values()]);
  const finished = counts.done + counts.published;
  const list = filter ? PROJECTS.filter((p) => states.get(p.id)?.status === filter) : PROJECTS;

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-semibold">Портфолио-проекты</h1>
      <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
        Десять каркасов в папке <code>projects/</code>: README-шаблон, данные, ноутбуки с вопросами,
        функции-заглушки и тесты к ним. Код анализа, выводы, рекомендации и строка для резюме
        пишутся самостоятельно — каркас задаёт рамку, но не решение.
      </p>

      <Card className="mt-5 flex flex-wrap items-center gap-4">
        <div className="flex min-w-0 flex-1 basis-80 flex-wrap gap-1.5">
          <Tag active={filter === null} onClick={() => setParams({}, { replace: true })}>
            Все · {PROJECTS.length}
          </Tag>
          {STATUSES.map((s) => (
            <Tag
              key={s}
              active={filter === s}
              onClick={() => setParams({ status: s }, { replace: true })}
            >
              {STATUS_LABEL[s]} · {counts[s]}
            </Tag>
          ))}
        </div>
        <div className="w-full sm:w-56">
          <div className="flex justify-between text-sm">
            <span>
              Готово <b>{finished}</b> из {PROJECTS.length}
            </span>
            <span className="text-slate-500 tabular-nums dark:text-slate-400">
              на GitHub: {counts.published}
            </span>
          </div>
          <ProgressBar className="mt-2" value={finished} max={PROJECTS.length} />
        </div>
      </Card>

      {list.length === 0 && (
        <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">
          Проектов со статусом «{filter ? STATUS_LABEL[filter] : ''}» пока нет.
        </p>
      )}

      {LEVELS.map((level) => {
        const items = list.filter((p) => p.level === level);
        if (items.length === 0) return null;
        return (
          <section key={level} className="mt-6">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <LevelBadge level={level} />
              {LEVEL_TITLE[level]}
            </h2>
            <ul className="mt-3 grid gap-3 md:grid-cols-2">
              {items.map((p) => {
                const s = states.get(p.id)!;
                const done = stagesDone(s, p);
                return (
                  <li key={p.id}>
                    <Link
                      to={`/projects/${p.id}`}
                      className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30"
                    >
                      <span className="flex items-start gap-2">
                        <span className="min-w-0 flex-1 font-medium">
                          <span className="mr-2 font-mono text-xs text-slate-500">{p.id}</span>
                          {p.title}
                        </span>
                        <StatusChip status={s.status} className="shrink-0" />
                      </span>
                      <span className="mt-1.5 line-clamp-2 text-sm text-slate-600 dark:text-slate-400">
                        {p.summary}
                      </span>
                      <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-3 text-xs text-slate-500 dark:text-slate-400">
                        {p.companies.map((c) => (
                          <Tag key={c}>{COMPANY_LABEL[c]}</Tag>
                        ))}
                        <span className="truncate">{p.vacancies}</span>
                        <span className="ml-auto flex items-center gap-2 tabular-nums">
                          {isGithubUrl(s.github) && (
                            <span title="Ссылка на GitHub добавлена">GitHub ✓</span>
                          )}
                          <span title="Отмечено этапов">
                            этапы {done}/{p.stages.length}
                          </span>
                        </span>
                      </span>
                      <ProgressBar className="mt-2 h-1.5" value={done} max={p.stages.length} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <Card className="mt-8 text-sm text-slate-600 dark:text-slate-300">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
          <IconFolder size={16} className="text-indigo-600 dark:text-indigo-400" /> Как начать
        </h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>
            Открыть папку проекта <code>projects/&lt;папка&gt;</code> и поставить зависимости:{' '}
            <code>pip install -r requirements.txt</code>.
          </li>
          <li>
            <code>python data/get_data.py</code> — таблицы в <code>data/raw/</code>.
          </li>
          <li>
            <code>pytest</code> — пока функции в <code>src/</code> не написаны, тесты красные; когда
            код верен — зелёные.
          </li>
          <li>
            Ноутбуки в <code>notebooks/</code> — вопросы по разделам; код, графики и выводы — свои.
          </li>
        </ol>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Как вынести проект в отдельный репозиторий — в <code>projects/README.md</code>. Статус,
          этапы, ссылка и строка для резюме хранятся в прогрессе тренажёра и попадают в экспорт
          JSON.
        </p>
      </Card>
    </div>
  );
}
