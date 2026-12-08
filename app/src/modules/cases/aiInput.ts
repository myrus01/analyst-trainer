import type { CaseGradeInput } from '../../lib/claude/caseGrade';
import { CASE_SECTIONS, type Case, type CaseSectionKey, type CaseSolution } from './types';

/** Что уходит в Claude: условие, рубрика, эталон для калибровки и семь разделов ответа. */
export function caseGradeInput(
  c: Case,
  sections: Record<CaseSectionKey, string>,
  sol: CaseSolution,
): CaseGradeInput {
  return {
    title: c.title,
    situation: c.situation,
    dataTask: c.data_task,
    rubric: sol.rubric,
    reference: sol.reference,
    sections: CASE_SECTIONS.map((s) => ({ title: s.title, text: sections[s.key] ?? '' })),
  };
}
