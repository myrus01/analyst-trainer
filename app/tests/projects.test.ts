/**
 * Портфолио-проекты: карточки в src/content/projects и папки в projects/ репозитория.
 * Проверяется только структура — то, что остаётся верным, пока в проектах идёт работа
 * (содержимое ноутбуков, src/ и README пользователь заполняет самостоятельно).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { genderedWords } from '../src/modules/cases/grading';
import { PROJECTS } from '../src/modules/projects/content';
import { PROJECT_IDS } from '../src/modules/projects/ids';

const ROOT = path.resolve(__dirname, '../../projects');
const README_SECTIONS = [
  'Бизнес-вопрос',
  'Данные',
  'Метод',
  'Результаты',
  'Рекомендации для бизнеса',
  'Ограничения',
  'Как запустить',
];

describe('карточки проектов', () => {
  it('10 проектов A1–C4 в порядке таблицы из ТЗ', () => {
    expect(PROJECTS.map((p) => p.id)).toEqual([
      'A1',
      'A2',
      'B1',
      'B2',
      'B3',
      'B4',
      'C1',
      'C2',
      'C3',
      'C4',
    ]);
    expect(PROJECT_IDS).toEqual(PROJECTS.map((p) => p.id));
    expect(new Set(PROJECTS.map((p) => p.order)).size).toBe(10);
  });

  it('поля заполнены, уровень совпадает с кодом, этапы уникальны', () => {
    for (const p of PROJECTS) {
      expect(p.level, p.id).toBe(p.id[0]);
      expect(p.folder, p.id).toMatch(new RegExp(`^${p.id}_[a-z0-9_]+$`));
      for (const f of ['title', 'summary', 'vacancies', 'shows', 'data', 'question'] as const) {
        expect(p[f].trim().length, `${p.id}.${f}`).toBeGreaterThan(0);
      }
      expect(p.companies.length, p.id).toBeGreaterThan(0);
      for (const c of p.companies) expect(['kaspi', 'zimran'], p.id).toContain(c);
      expect(p.skills.length, p.id).toBeGreaterThan(0);
      expect(p.stages.length, p.id).toBeGreaterThanOrEqual(4);
      expect(new Set(p.stages.map((s) => s.id)).size, p.id).toBe(p.stages.length);
      for (const s of p.stages) {
        expect(s.id, p.id).toMatch(/^[a-z0-9_]+$/);
        expect(s.title.trim() && s.hint.trim(), `${p.id}.${s.id}`).toBeTruthy();
      }
      expect(p.done_criteria.length, p.id).toBeGreaterThanOrEqual(3);
    }
    expect(new Set(PROJECTS.map((p) => p.folder)).size).toBe(10);
  });

  it('тексты обращаются к пользователю нейтрально', () => {
    for (const p of PROJECTS) expect(genderedWords(JSON.stringify(p)), p.id).toEqual([]);
  });
});

describe('папки projects/', () => {
  it('индекс projects/README.md ссылается на все папки', () => {
    const index = readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    for (const p of PROJECTS) expect(index, p.id).toContain(`(${p.folder}/)`);
  });

  // проект можно вынести в свой репозиторий — тогда его папки здесь нет, и проверка пропускается
  for (const p of PROJECTS) {
    const dir = path.join(ROOT, p.folder);
    it.skipIf(!existsSync(dir))(`${p.id}: каркас на месте`, () => {
      const readme = readFileSync(path.join(dir, 'README.md'), 'utf8');
      const headings = [...readme.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
      const idx = README_SECTIONS.map((h) => headings.indexOf(h));
      expect(
        idx.every((i) => i >= 0),
        `${p.id}: ${headings.join(' | ')}`,
      ).toBe(true);
      expect(
        [...idx].sort((a, b) => a - b),
        `${p.id}: порядок разделов`,
      ).toEqual(idx);

      for (const f of ['requirements.txt', 'pytest.ini', '.gitignore', 'data/get_data.py']) {
        expect(existsSync(path.join(dir, f)), `${p.id}/${f}`).toBe(true);
      }
      expect(readFileSync(path.join(dir, '.gitignore'), 'utf8'), p.id).toContain('data/raw/');
      for (const d of ['src', 'tests']) {
        const py = readdirSync(path.join(dir, d)).filter((f) => f.endsWith('.py'));
        expect(py.length, `${p.id}/${d}`).toBeGreaterThan(0);
      }

      const notebooks = readdirSync(path.join(dir, 'notebooks')).filter((f) =>
        f.endsWith('.ipynb'),
      );
      expect(notebooks.length, p.id).toBeGreaterThan(0);
      for (const nb of notebooks) {
        const doc = JSON.parse(readFileSync(path.join(dir, 'notebooks', nb), 'utf8')) as {
          nbformat: number;
          cells: unknown[];
        };
        expect(doc.nbformat, `${p.id}/${nb}`).toBe(4);
        expect(Array.isArray(doc.cells) && doc.cells.length > 0, `${p.id}/${nb}`).toBe(true);
      }
    });
  }
});
