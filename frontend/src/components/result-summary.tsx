"use client";

import type { CSSProperties } from "react";
import { useLocale } from "./locale-provider";
import { useCountUp } from "./use-count-up";

type ReviewedQuestion = { question: { questionType: string }; answer?: { selectedOptionId?: string | null; isCorrect?: boolean | null } | null };

/** Score ring for a submitted session. Essays are graded separately, so only MCQs count. */
export function ResultSummary({ questions }: { questions: ReviewedQuestion[] }) {
  const { locale } = useLocale();
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const mcqs = questions.filter((item) => item.question.questionType === "MCQ");
  const correct = mcqs.filter((item) => item.answer?.isCorrect === true).length;
  const incorrect = mcqs.filter((item) => item.answer?.isCorrect === false && item.answer.selectedOptionId).length;
  const percent = mcqs.length ? Math.round((correct * 100) / mcqs.length) : 0;
  const shown = useCountUp(percent);
  if (!mcqs.length) return null;
  const facts = [
    { key: "right", label: t("Correct", "صحيحة"), value: correct },
    { key: "wrong", label: t("Incorrect", "خاطئة"), value: incorrect },
    { key: "blank", label: t("Unanswered", "بلا إجابة"), value: mcqs.length - correct - incorrect },
  ];
  return <div className="result-summary" data-no-auto-translate>
    <div className="result-ring" data-empty={correct === 0} role="img" aria-label={t(`${percent}% correct`, `${percent}% إجابات صحيحة`)} style={{ "--score": percent / 100 } as CSSProperties}>
      <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" /><circle cx="60" cy="60" r="52" pathLength="1" /></svg>
      <strong aria-hidden="true">{shown}<small>%</small></strong>
    </div>
    <dl>{facts.map((fact) => <div key={fact.key} className={`is-${fact.key}`}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
  </div>;
}
