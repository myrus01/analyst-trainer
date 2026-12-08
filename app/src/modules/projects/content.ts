import type { Project } from './types';

// Каркасы проектов грузятся только в ленивом чанке раздела «Проекты»; главной хватает ids.ts.
const modules = import.meta.glob<Project>('../../content/projects/*.json', {
  eager: true,
  import: 'default',
});

export const PROJECTS: Project[] = Object.values(modules).sort(
  (a, b) => a.order - b.order || a.id.localeCompare(b.id),
);
export const PROJECT_BY_ID = new Map(PROJECTS.map((p) => [p.id, p]));
