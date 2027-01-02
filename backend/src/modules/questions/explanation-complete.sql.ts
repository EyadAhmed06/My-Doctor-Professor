/** True when the text has a visible character: line breaks, tabs and invisible spaces alone do not count. */
const hasText = (column: string) => `COALESCE(${column}, '') ~ '[^\\s\\u00a0\\u200b\\ufeff]'`;

/** A question is complete when it, and for an MCQ every one of its options, has an explanation. */
export const EXPLANATION_COMPLETE_SQL = `(${hasText('question.explanation')} AND (
  question.question_type <> 'MCQ' OR (
    EXISTS (SELECT 1 FROM mcq_options explained_option WHERE explained_option.question_id = question.id)
    AND NOT EXISTS (
      SELECT 1 FROM mcq_options missing_option
      WHERE missing_option.question_id = question.id AND NOT (${hasText('missing_option.explanation')})
    )
  )
))`;
