import { useSyncExternalStore } from 'react';

export type ThemeChoice = 'system' | 'light' | 'dark';

export interface Settings {
  theme: ThemeChoice;
  /** Лимит времени на SQL-задачу, минут. */
  timerMinutes: number;
  /** Включать таймер «как на собеседовании» при открытии задачи. */
  interviewMode: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  timerMinutes: 15,
  interviewMode: true,
};

const KEY = 'at.settings';
const THEME_KEY = 'at.theme';
const listeners = new Set<() => void>();

function read(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw
      ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) }
      : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let current: Settings = typeof localStorage === 'undefined' ? DEFAULT_SETTINGS : read();

export function getSettings(): Settings {
  return current;
}

export function updateSettings(patch: Partial<Settings>): void {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
    localStorage.setItem(THEME_KEY, current.theme);
  } catch {
    /* приватный режим — настройки живут до перезагрузки */
  }
  applyTheme();
  listeners.forEach((l) => l());
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

export function isDark(): boolean {
  return current.theme === 'dark' || (current.theme === 'system' && darkQuery().matches);
}

export function applyTheme(): void {
  document.documentElement.classList.toggle('dark', isDark());
}

/** Следим за системной темой, если выбрана «Системная». */
export function watchSystemTheme(): void {
  darkQuery().addEventListener('change', () => {
    applyTheme();
    listeners.forEach((l) => l());
  });
}

export function useIsDark(): boolean {
  useSettings();
  return useSyncExternalStore((cb) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }, isDark);
}
