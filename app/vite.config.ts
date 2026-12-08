import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

const SHORTCUT_ICON = { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' };

export default defineConfig({
  // относительные пути: сборку можно открыть из любой папки или GitHub Pages
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // новая версия ставится по кнопке «Обновить», чтобы не перезагружать страницу посреди решения
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'Analyst Trainer — тренажёр аналитика',
        short_name: 'Analyst Trainer',
        description:
          'Офлайн-тренажёр Data Analyst: SQL на DuckDB, теорвер, A/B-тесты, метрики, кейсы.',
        lang: 'ru',
        dir: 'ltr',
        id: './',
        start_url: './',
        scope: './',
        display: 'standalone',
        categories: ['education', 'productivity'],
        background_color: '#020617',
        theme_color: '#4f46e5',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        // быстрые переходы из меню значка приложения (HashRouter — адреса через #)
        shortcuts: [
          { name: 'SQL-задачи', url: './#/sql', icons: [SHORTCUT_ICON] },
          { name: 'Пробное собеседование', url: './#/interview', icons: [SHORTCUT_ICON] },
          { name: 'Кейсы', url: './#/cases', icons: [SHORTCUT_ICON] },
        ],
      },
      workbox: {
        // всё для офлайна: оболочка, DuckDB (wasm + воркер) и parquet-данные (~60 МБ)
        globPatterns: ['**/*.{js,css,html,svg,png,ico,wasm,parquet,webmanifest}'],
        maximumFileSizeToCacheInBytes: 64 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // SDK Claude остаётся ленивым чанком (только по кнопке «Оценить»); даём ему понятное имя
        chunkFileNames: (chunk) =>
          chunk.moduleIds.some((id) => id.includes('/node_modules/@anthropic-ai/sdk/'))
            ? 'assets/anthropic-sdk-[hash].js'
            : 'assets/[name]-[hash].js',
      },
    },
  },
});
