import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { applyUpdate, useOnline, usePwaStatus } from '../lib/pwa';
import { updateSettings, useSettings, type ThemeChoice } from '../lib/settings';
import { IconMenu, IconMonitor, IconMoon, IconSun, IconX } from './icons';
import { NAV } from './nav';
import { Button } from './ui';
import { cx } from '../lib/cx';

const THEME_NEXT: Record<ThemeChoice, ThemeChoice> = {
  system: 'light',
  light: 'dark',
  dark: 'system',
};
const THEME_LABEL: Record<ThemeChoice, string> = {
  system: 'Системная тема',
  light: 'Светлая тема',
  dark: 'Тёмная тема',
};

function ThemeButton() {
  const { theme } = useSettings();
  const Icon = theme === 'dark' ? IconMoon : theme === 'light' ? IconSun : IconMonitor;
  return (
    <button
      type="button"
      onClick={() => updateSettings({ theme: THEME_NEXT[theme] })}
      className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
      title="Сменить тему"
    >
      <Icon size={16} />
      {THEME_LABEL[theme]}
    </button>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-0.5" aria-label="Разделы">
      {NAV.map(({ to, label, icon: Icon, phase }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          onClick={onNavigate}
          className={({ isActive }) =>
            cx(
              'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200'
                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70',
            )
          }
        >
          <Icon size={18} />
          <span className="flex-1">{label}</span>
          {phase && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-normal text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              скоро
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

function UpdateBanner() {
  const { needRefresh } = usePwaStatus();
  if (!needRefresh) return null;
  return (
    <div className="mx-auto mb-5 flex max-w-5xl flex-wrap items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200">
      <span className="flex-1">Доступна новая версия приложения. Прогресс сохранится.</span>
      <Button variant="primary" onClick={applyUpdate}>
        Обновить
      </Button>
    </div>
  );
}

/** Пометка «Офлайн»: всё, кроме оценки через Claude, работает и без сети. */
function OfflineBadge({ className }: { className?: string }) {
  const online = useOnline();
  if (online) return null;
  return (
    <span
      role="status"
      title="Нет сети. Тренажёр работает из кэша; оценка кейсов через Claude недоступна."
      className={cx(
        className,
        'inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
      Офлайн
    </span>
  );
}

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} />
      <div className="leading-tight">
        <div className="text-sm font-semibold">Analyst Trainer</div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">тренажёр аналитика</div>
      </div>
    </div>
  );
}

export function Layout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-slate-200 bg-white px-3 py-4 md:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="px-2 pb-5">
          <Logo />
        </div>
        <NavList />
        <div className="mt-auto space-y-2 pt-4">
          <OfflineBadge className="ml-2" />
          <ThemeButton />
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur md:hidden dark:border-slate-800 dark:bg-slate-900/90">
        <Logo />
        <div className="flex items-center gap-2">
          <OfflineBadge />
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Открыть меню"
          >
            <IconMenu size={22} />
          </button>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-slate-950/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col bg-white px-3 py-4 shadow-xl dark:bg-slate-900">
            <div className="flex items-center justify-between px-2 pb-4">
              <Logo />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Закрыть меню"
              >
                <IconX size={20} />
              </button>
            </div>
            <NavList onNavigate={() => setOpen(false)} />
            <div className="mt-auto pt-4">
              <ThemeButton />
            </div>
          </div>
        </div>
      )}

      <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
        <UpdateBanner />
        <Outlet />
      </main>
    </div>
  );
}
