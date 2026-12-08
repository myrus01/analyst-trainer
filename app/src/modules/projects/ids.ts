/** Id проектов по именам файлов — без загрузки самих каркасов (главной нужен только счётчик). */
export const PROJECT_IDS: string[] = Object.keys(import.meta.glob('../../content/projects/*.json'))
  .map((p) => /([A-C]\d)\.json$/.exec(p)?.[1])
  .filter((id): id is string => Boolean(id))
  .sort((a, b) => a.localeCompare(b));
