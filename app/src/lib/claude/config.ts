/**
 * Ключ и модель Claude API. Хранятся только в localStorage этого браузера, отдельно от
 * настроек приложения: в экспорт прогресса не попадают и при импорте не меняются.
 */
import { useSyncExternalStore } from 'react';

export interface ClaudeModelInfo {
  id: string;
  label: string;
  /** Цена за миллион токенов, $: вход и выход. */
  price: readonly [number, number];
  /** Сервер повторяет отклонённый фильтром запрос на другой модели (refusal fallback). */
  fallback: boolean;
  /** Пояснение в настройках. */
  note: string;
}

export const CLAUDE_MODELS: readonly ClaudeModelInfo[] = [
  {
    id: 'claude-opus-5-5',
    label: 'Claude Opus 5.5',
    price: [4, 20],
    fallback: true,
    note: 'точнее всего; примерно $0.05–0.10 за оценку',
  },
  {
    id: 'claude-sonnet-5-5',
    label: 'Claude Sonnet 5.5',
    price: [2, 10],
    fallback: true,
    note: 'примерно вдвое дешевле Opus',
  },
  {
    id: 'claude-haiku-5-5',
    label: 'Claude Haiku 5.5',
    price: [0.1, 0.5],
    fallback: false,
    note: 'быстро и дёшево (меньше цента), но оценка грубее',
  },
];

export const DEFAULT_CLAUDE_MODEL = CLAUDE_MODELS[0].id;

export const modelInfo = (id: string): ClaudeModelInfo | undefined =>
  CLAUDE_MODELS.find((m) => m.id === id);

export interface ClaudeConfig {
  apiKey: string;
  model: string;
}

export const CLAUDE_STORAGE_KEY = 'at.claude';
const DEFAULTS: ClaudeConfig = { apiKey: '', model: DEFAULT_CLAUDE_MODEL };
const listeners = new Set<() => void>();
let current: ClaudeConfig | null = null;

function read(): ClaudeConfig {
  try {
    const raw =
      typeof localStorage === 'undefined' ? null : localStorage.getItem(CLAUDE_STORAGE_KEY);
    const x = raw ? (JSON.parse(raw) as Partial<ClaudeConfig>) : {};
    return {
      apiKey: typeof x.apiKey === 'string' ? x.apiKey : '',
      model: typeof x.model === 'string' && modelInfo(x.model) ? x.model : DEFAULT_CLAUDE_MODEL,
    };
  } catch {
    return DEFAULTS;
  }
}

export function getClaudeConfig(): ClaudeConfig {
  return (current ??= read());
}

function write(next: ClaudeConfig): void {
  current = next;
  try {
    if (next.apiKey || next.model !== DEFAULT_CLAUDE_MODEL) {
      localStorage.setItem(CLAUDE_STORAGE_KEY, JSON.stringify(next));
    } else {
      localStorage.removeItem(CLAUDE_STORAGE_KEY);
    }
  } catch {
    /* приватный режим — ключ живёт до перезагрузки */
  }
  listeners.forEach((l) => l());
}

/** null — ключ подходит, иначе текст ошибки. */
export function checkKeyFormat(raw: string): string | null {
  const k = raw.trim();
  if (!k) return 'Вставь ключ.';
  if (/\s/.test(k)) return 'В ключе не должно быть пробелов и переносов строк.';
  if (k.startsWith('sk-ant-admin')) {
    return 'Это admin-ключ. Для оценки нужен обычный API-ключ (sk-ant-api…).';
  }
  if (!k.startsWith('sk-ant-')) return 'Ключ Claude API начинается с «sk-ant-».';
  if (k.length < 30) return 'Ключ слишком короткий — скопируй его целиком.';
  return null;
}

export function saveClaudeKey(apiKey: string): void {
  write({ ...getClaudeConfig(), apiKey: apiKey.trim() });
}

export function forgetClaudeKey(): void {
  write({ ...getClaudeConfig(), apiKey: '' });
}

export function setClaudeModel(model: string): void {
  if (modelInfo(model)) write({ ...getClaudeConfig(), model });
}

export function useClaudeConfig(): ClaudeConfig {
  return useSyncExternalStore((cb) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }, getClaudeConfig);
}

/** «sk-ant-api03-…x7Qa» — показываем только начало и последние 4 символа. */
export function maskKey(k: string): string {
  if (k.length <= 16) return '•'.repeat(k.length);
  return `${k.slice(0, 13)}…${k.slice(-4)}`;
}
