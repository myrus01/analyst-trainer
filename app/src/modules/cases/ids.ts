/**
 * Id кейсов по именам файлов — без загрузки самих кейсов: главной странице нужен только счётчик,
 * а запечатанные разборы весят заметно и живут в ленивом чанке раздела.
 */
export const CASE_IDS: string[] = Object.keys(import.meta.glob('../../content/cases/*.json'))
  .map((p) => /([A-Z]\d{2})\.json$/.exec(p)?.[1])
  .filter((id): id is string => Boolean(id))
  .sort((a, b) => a.localeCompare(b));
