import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

interface PwaState {
  offlineReady: boolean;
  needRefresh: boolean;
  registered: boolean;
  /** Браузер готов установить приложение по кнопке (Chrome, Edge, Android). */
  canInstall: boolean;
  /** Открыто как установленное приложение. */
  installed: boolean;
}

/** Событие установки PWA — есть в Chromium, в стандартных типах DOM его нет. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let state: PwaState = {
  offlineReady: false,
  needRefresh: false,
  registered: false,
  canInstall: false,
  installed: false,
};
const listeners = new Set<() => void>();
const set = (patch: Partial<PwaState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

let update: ((reload?: boolean) => Promise<void>) | undefined;
let installEvent: BeforeInstallPromptEvent | null = null;

export function initPwa(): void {
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) set({ installed: true });
  window.addEventListener('beforeinstallprompt', (e) => {
    // своя кнопка в настройках вместо всплывающей плашки браузера
    e.preventDefault();
    installEvent = e as BeforeInstallPromptEvent;
    set({ canInstall: true });
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    set({ canInstall: false, installed: true });
  });

  if (!('serviceWorker' in navigator)) return;
  update = registerSW({
    immediate: true,
    onRegisteredSW: () => set({ registered: true }),
    onOfflineReady: () => set({ offlineReady: true }),
    onNeedRefresh: () => set({ needRefresh: true }),
  });
  // уже активный service worker с прошлых визитов — значит, кэш собран
  void navigator.serviceWorker.getRegistration().then((r) => {
    if (r?.active) set({ registered: true, offlineReady: true });
  });
}

export function applyUpdate(): void {
  void update?.(true);
}

/** Показывает системный диалог установки. true — пользователь согласился. */
export async function installApp(): Promise<boolean> {
  const e = installEvent;
  if (!e) return false;
  installEvent = null;
  set({ canInstall: false });
  await e.prompt();
  return (await e.userChoice).outcome === 'accepted';
}

export function usePwaStatus(): PwaState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

/** Есть ли сеть — для пометки «Офлайн» и оценки через Claude. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('online', cb);
      window.addEventListener('offline', cb);
      return () => {
        window.removeEventListener('online', cb);
        window.removeEventListener('offline', cb);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}
