import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconDownload, IconMonitor, IconMoon, IconSun, IconUpload } from '../../components/icons';
import { Button, Card, Modal, Spinner } from '../../components/ui';
import { cx } from '../../lib/cx';
import { engine, useEngineState } from '../../lib/engine/browserEngine';
import { formatBytes, localDay } from '../../lib/format';
import {
  exportProgress,
  importProgress,
  parseExport,
  resetProgress,
  type ProgressExport,
} from '../../lib/progress/db';
import { checkClaudeKey } from '../../lib/claude/caseGrade';
import {
  CLAUDE_MODELS,
  checkKeyFormat,
  forgetClaudeKey,
  maskKey,
  modelInfo,
  saveClaudeKey,
  setClaudeModel,
  useClaudeConfig,
} from '../../lib/claude/config';
import { applyUpdate, installApp, usePwaStatus } from '../../lib/pwa';
import {
  getSettings,
  updateSettings,
  useSettings,
  type Settings,
  type ThemeChoice,
} from '../../lib/settings';

const THEMES: { value: ThemeChoice; label: string; icon: typeof IconSun }[] = [
  { value: 'system', label: 'Как в системе', icon: IconMonitor },
  { value: 'light', label: 'Светлая', icon: IconSun },
  { value: 'dark', label: 'Тёмная', icon: IconMoon },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="font-semibold">{title}</h2>
      <div className="mt-4 space-y-4">{children}</div>
    </Card>
  );
}

function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div className="text-sm font-medium">{label}</div>
        {hint && <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hint}</div>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

/** Из импортированного файла берём только известные поля настроек. */
function pickSettings(raw: unknown): Partial<Settings> {
  if (!raw || typeof raw !== 'object') return {};
  const s = raw as Record<string, unknown>;
  const out: Partial<Settings> = {};
  if (s.theme === 'system' || s.theme === 'light' || s.theme === 'dark') out.theme = s.theme;
  if (typeof s.timerMinutes === 'number' && s.timerMinutes >= 1 && s.timerMinutes <= 120) {
    out.timerMinutes = Math.round(s.timerMinutes);
  }
  if (typeof s.interviewMode === 'boolean') out.interviewMode = s.interviewMode;
  return out;
}

/** Цена за миллион токенов: «$4», «$0.10». */
const usd = (x: number) => '$' + (x < 1 ? x.toFixed(2) : String(x));

const inputCls =
  'rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900';

/** Ключ и модель Claude API для оценки кейсов. Ключ живёт отдельно от настроек и экспорта. */
function ClaudeSection() {
  const cfg = useClaudeConfig();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<{ busy: boolean; ok?: boolean; text?: string }>({
    busy: false,
  });
  const model = modelInfo(cfg.model);

  const save = () => {
    const err = checkKeyFormat(draft);
    setError(err);
    if (err) return;
    saveClaudeKey(draft);
    setDraft('');
    setCheck({ busy: false });
  };

  const verify = async () => {
    setCheck({ busy: true });
    try {
      const name = await checkClaudeKey({ apiKey: cfg.apiKey, model: cfg.model });
      setCheck({ busy: false, ok: true, text: `Ключ работает, модель ${name} доступна.` });
    } catch (e) {
      setCheck({ busy: false, ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <Section title="Claude API — по желанию">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Оценка письменных ответов на кейсы по рубрике: Claude отмечает, какие пункты раскрыты, и
        подсказывает, что усилить. Запрос уходит из браузера напрямую на api.anthropic.com с твоим
        ключом и оплачивается с твоего аккаунта Anthropic. Без ключа всё остальное работает как
        обычно.
      </p>
      <Row
        label="Ключ"
        hint={
          cfg.apiKey
            ? `Сохранён в этом браузере: ${maskKey(cfg.apiKey)}`
            : 'Создай ключ в Claude Console: platform.claude.com → API Keys.'
        }
      >
        {cfg.apiKey ? (
          <>
            <Button onClick={() => void verify()} disabled={check.busy}>
              {check.busy && <Spinner />}
              Проверить
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                forgetClaudeKey();
                setCheck({ busy: false });
              }}
            >
              Удалить ключ
            </Button>
          </>
        ) : (
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input
              type="password"
              name="claude-api-key"
              autoComplete="off"
              spellCheck={false}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setError(null);
              }}
              placeholder="sk-ant-api03-…"
              aria-label="Ключ Claude API"
              aria-invalid={error !== null}
              className={cx(inputCls, 'w-64 font-mono')}
            />
            <Button type="submit" variant="primary" disabled={!draft.trim()}>
              Сохранить
            </Button>
          </form>
        )}
      </Row>
      {error && (
        <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}
      {check.text && (
        <p
          role="status"
          className={cx(
            'text-sm',
            check.ok
              ? 'text-emerald-700 dark:text-emerald-300'
              : 'text-rose-700 dark:text-rose-300',
          )}
        >
          {check.text}
        </p>
      )}
      <Row label="Модель" hint={model?.note}>
        <select
          value={cfg.model}
          onChange={(e) => {
            setClaudeModel(e.target.value);
            setCheck({ busy: false });
          }}
          aria-label="Модель Claude"
          className={inputCls}
        >
          {CLAUDE_MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label} — {usd(m.price[0])} / {usd(m.price[1])} за 1M токенов
            </option>
          ))}
        </select>
      </Row>
      <ul className="list-disc space-y-1 pl-5 text-xs text-slate-500 dark:text-slate-400">
        <li>
          Ключ хранится только в этом браузере (localStorage), не попадает в файл экспорта и
          отправляется только на api.anthropic.com.
        </li>
        <li>
          При оценке в Anthropic уходят условие кейса, рубрика, эталонный разбор и текст ответа —
          больше ничего. Запрос отправляется только по кнопке «Оценить».
        </li>
        <li>
          Ключ в браузере может прочитать любой скрипт этой страницы. Заведи для тренажёра отдельный
          ключ и поставь лимит расходов в Claude Console.
        </li>
        <li>
          Если фильтр безопасности отклонит запрос, Opus и Sonnet сами повторят его на резервной
          модели Anthropic. У Haiku такого повтора нет.
        </li>
      </ul>
    </Section>
  );
}

function useStorageInfo() {
  const [info, setInfo] = useState<{ usage?: number; persisted?: boolean }>({});
  const refresh = () => {
    if (!navigator.storage) return;
    void Promise.all([
      navigator.storage.estimate?.().catch(() => undefined),
      navigator.storage.persisted?.().catch(() => undefined),
    ]).then(([est, persisted]) => setInfo({ usage: est?.usage, persisted }));
  };
  useEffect(refresh, []);
  return { info, refresh };
}

export default function SettingsPage() {
  const settings = useSettings();
  const pwa = usePwaStatus();
  const engineState = useEngineState();
  const { info: storage, refresh: refreshStorage } = useStorageInfo();
  const fileInput = useRef<HTMLInputElement>(null);
  const [pendingImport, setPendingImport] = useState<ProgressExport | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [minutes, setMinutes] = useState(String(settings.timerMinutes));

  const commitMinutes = () => {
    const n = Math.round(Number(minutes));
    const v = Number.isFinite(n) ? Math.min(120, Math.max(1, n)) : settings.timerMinutes;
    setMinutes(String(v));
    updateSettings({ timerMinutes: v });
  };

  const doExport = async () => {
    const data = await exportProgress(getSettings());
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `analyst-trainer-progress-${localDay()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage({
      ok: true,
      text: `Сохранено: ${data.progress.length} записей прогресса, ${data.attempts.length} проверок.`,
    });
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPendingImport(parseExport(JSON.parse(await file.text())));
      setMessage(null);
    } catch (e) {
      setMessage({
        ok: false,
        text:
          e instanceof SyntaxError ? 'Файл не похож на JSON' : String((e as Error).message ?? e),
      });
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const doImport = async () => {
    if (!pendingImport) return;
    await importProgress(pendingImport);
    const s = pickSettings(pendingImport.settings);
    if (Object.keys(s).length) {
      updateSettings(s);
      if (s.timerMinutes) setMinutes(String(s.timerMinutes));
    }
    setMessage({
      ok: true,
      text: `Прогресс восстановлен из файла от ${new Date(pendingImport.exportedAt).toLocaleString('ru-RU')}.`,
    });
    setPendingImport(null);
    refreshStorage();
  };

  const doReset = async () => {
    await resetProgress();
    setConfirmReset(false);
    setMessage({ ok: true, text: 'Прогресс удалён.' });
    refreshStorage();
  };

  const engineText =
    engineState.kind === 'idle'
      ? 'не запущен — стартует при открытии SQL-задачи'
      : engineState.kind === 'loading'
        ? engineState.step
        : engineState.kind === 'ready'
          ? `работает, DuckDB ${engineState.version}, запуск за ${(engineState.loadMs / 1000).toFixed(1)} с`
          : `ошибка: ${engineState.message}`;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-2xl font-semibold">Настройки</h1>

      {message && (
        <div
          role="status"
          className={cx(
            'rounded-lg border px-3 py-2 text-sm',
            message.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200',
          )}
        >
          {message.text}
        </div>
      )}

      <Section title="Оформление">
        <Row label="Тема">
          <div
            className="inline-flex rounded-lg border border-slate-300 p-0.5 dark:border-slate-700"
            role="group"
            aria-label="Тема"
          >
            {THEMES.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                aria-pressed={settings.theme === value}
                onClick={() => updateSettings({ theme: value })}
                className={cx(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm',
                  settings.theme === value
                    ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800',
                )}
              >
                <Icon size={15} /> {label}
              </button>
            ))}
          </div>
        </Row>
      </Section>

      <Section title="SQL-тренажёр">
        <Row label="Время на задачу" hint="Лимит таймера, минут (1–120).">
          <input
            type="number"
            min={1}
            max={120}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            onBlur={commitMinutes}
            onKeyDown={(e) => e.key === 'Enter' && commitMinutes()}
            className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
            aria-label="Минут на задачу"
          />
        </Row>
        <Row
          label="Режим собеседования"
          hint="Таймер включается автоматически при открытии задачи."
        >
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={settings.interviewMode}
              onChange={(e) => updateSettings({ interviewMode: e.target.checked })}
              className="h-4 w-4 accent-indigo-600"
            />
            {settings.interviewMode ? 'Включён' : 'Выключен'}
          </label>
        </Row>
        <Row label="Движок SQL" hint={engineText}>
          <Button
            onClick={() =>
              void (engineState.kind === 'idle' ? engine.ensure() : engine.restart()).catch(
                () => undefined,
              )
            }
            disabled={engineState.kind === 'loading'}
          >
            {engineState.kind === 'loading' && <Spinner />}
            {engineState.kind === 'idle' ? 'Запустить' : 'Перезапустить'}
          </Button>
        </Row>
      </Section>

      <Section title="Прогресс">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Прогресс хранится только в этом браузере (IndexedDB). Сохраняй резервную копию: при
          очистке данных сайта он пропадёт.
        </p>
        <Row
          label="Резервная копия"
          hint="JSON-файл с прогрессом, историей проверок и настройками (без ключа Claude API)."
        >
          <Button onClick={() => void doExport()}>
            <IconDownload size={16} /> Экспорт
          </Button>
          <Button onClick={() => fileInput.current?.click()}>
            <IconUpload size={16} /> Импорт
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </Row>
        <Row
          label="Хранилище"
          hint={
            storage.usage === undefined
              ? 'Браузер не сообщает объём.'
              : `Занято ${formatBytes(storage.usage)} (кэш приложения и данных + прогресс). ${
                  storage.persisted
                    ? 'Защищено от автоочистки.'
                    : 'Браузер может очистить его при нехватке места.'
                }`
          }
        >
          {storage.persisted === false && (
            <Button
              variant="ghost"
              onClick={() => void navigator.storage.persist().then(refreshStorage)}
              title="Попросить браузер не удалять данные автоматически"
            >
              Защитить
            </Button>
          )}
        </Row>
        <Row label="Сбросить прогресс" hint="Удаляет решения, черновики и историю проверок.">
          <Button variant="danger" onClick={() => setConfirmReset(true)}>
            Сбросить…
          </Button>
        </Row>
      </Section>

      <Section title="Офлайн-режим">
        <Row
          label="Статус"
          hint={
            import.meta.env.DEV
              ? 'В режиме разработки (npm run dev) офлайн-кэш выключен. Проверить офлайн: npm run build && npm run preview.'
              : pwa.offlineReady
                ? 'Приложение, DuckDB и данные сохранены — работает без интернета.'
                : pwa.registered
                  ? 'Сохраняю приложение и данные (~60 МБ) для работы офлайн…'
                  : 'Офлайн-кэш недоступен в этом браузере.'
          }
        >
          {pwa.needRefresh && (
            <Button variant="primary" onClick={applyUpdate}>
              Обновить приложение
            </Button>
          )}
        </Row>
        <Row
          label="Установка"
          hint={
            pwa.installed
              ? 'Открыто как установленное приложение.'
              : pwa.canInstall
                ? 'Своё окно и значок, запуск без браузера. Работает офлайн, прогресс общий с этой вкладкой.'
                : 'Установить можно из меню браузера: «Установить приложение» или «На экран „Домой“».'
          }
        >
          {pwa.canInstall && !pwa.installed && (
            <Button variant="primary" onClick={() => void installApp()}>
              <IconDownload size={16} /> Установить
            </Button>
          )}
        </Row>
      </Section>

      <ClaudeSection />

      <Section title="О приложении">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Analyst Trainer {__APP_VERSION__}. Работает полностью в браузере: запросы выполняет
          DuckDB-WASM, данные синтетические. Трекеров нет, внешних серверов тоже — кроме Claude API
          для оценки кейсов, и то только если добавить свой ключ.
        </p>
      </Section>

      <Modal
        open={pendingImport !== null}
        title="Загрузить прогресс из файла?"
        onClose={() => setPendingImport(null)}
        actions={
          <>
            <Button onClick={() => setPendingImport(null)}>Отмена</Button>
            <Button variant="primary" onClick={() => void doImport()}>
              Заменить прогресс
            </Button>
          </>
        }
      >
        {pendingImport && (
          <>
            Файл от {new Date(pendingImport.exportedAt).toLocaleString('ru-RU')}:{' '}
            {pendingImport.progress.length} записей прогресса, {pendingImport.attempts.length}{' '}
            проверок. Текущий прогресс в этом браузере будет заменён.
          </>
        )}
      </Modal>

      <Modal
        open={confirmReset}
        title="Сбросить весь прогресс?"
        onClose={() => setConfirmReset(false)}
        actions={
          <>
            <Button onClick={() => setConfirmReset(false)}>Отмена</Button>
            <Button variant="danger" onClick={() => void doReset()}>
              Удалить прогресс
            </Button>
          </>
        }
      >
        Решения, баллы, черновики и история проверок будут удалены без возможности восстановления.
        Если нужна копия — сначала нажми «Экспорт».
      </Modal>
    </div>
  );
}
