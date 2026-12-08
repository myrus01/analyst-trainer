import type { ComponentType } from 'react';
import {
  IconBriefcase,
  IconDatabase,
  IconDice,
  IconFlask,
  IconFolder,
  IconGauge,
  IconHome,
  IconMic,
  IconSettings,
} from './icons';

export interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ size?: number; className?: string }>;
  /** Фаза, в которой раздел появится; нет — уже работает. */
  phase?: number;
  description?: string;
}

export const NAV: NavItem[] = [
  { to: '/', label: 'Главная', icon: IconHome },
  {
    to: '/sql',
    label: 'SQL',
    icon: IconDatabase,
    description: '40 задач уровней A/B/C на DuckDB прямо в браузере, автопроверка по результату.',
  },
  {
    to: '/probability',
    label: 'Вероятность',
    icon: IconDice,
    description:
      '42 шаблона: комбинаторика, Байес, распределения, ЦПТ, p-value. Числа меняются при каждом открытии.',
  },
  {
    to: '/ab',
    label: 'A/B-лаборатория',
    icon: IconFlask,
    description:
      'Калькулятор размера выборки, симулятор с «подглядыванием» и разбор 4 экспериментов из данных.',
  },
  {
    to: '/metrics',
    label: 'Метрики',
    icon: IconGauge,
    description:
      '48 карточек метрик с повторением по SM-2, 12 задач на расчёт по датасетам и дерево метрик.',
  },
  {
    to: '/cases',
    label: 'Кейсы',
    icon: IconBriefcase,
    description:
      '12 кейсов Kaspi-like и Zimran-like с таймером: ответ по семи разделам, рубрика самопроверки и эталонный разбор.',
  },
  {
    to: '/projects',
    label: 'Проекты',
    icon: IconFolder,
    description:
      '10 каркасов портфолио-проектов: README-шаблон, данные, вопросы, заглушки с тестами. Статус, этапы, GitHub и строка для резюме.',
  },
  {
    to: '/interview',
    label: 'Собеседование',
    icon: IconMic,
    description:
      'Пробное собеседование на 45 минут: 2 SQL-задачи, 2 задачи на вероятность, вопрос по A/B и кейс — с отчётом по блокам.',
  },
  { to: '/settings', label: 'Настройки', icon: IconSettings },
];
