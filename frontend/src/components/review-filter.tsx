"use client";

import { useMemo, useState } from "react";
import { useLocale } from "./locale-provider";
import "./review-past.css";

type Show = "all" | "mistakes" | "unanswered";
type Reviewed = { question: { questionType: string }; answer?: { selectedOptionId?: string | null; isCorrect?: boolean | null } | null };

const kindOf = (item: Reviewed): Show | null => {
  if (item.answer?.isCorrect === true) return null;
  if (item.question.questionType === "MCQ") return item.answer?.selectedOptionId ? "mistakes" : "unanswered";
  return item.answer?.isCorrect === false ? "mistakes" : null;
};

/** Show the whole review, or only what went wrong. Questions keep their original numbers. */
export function useReviewFilter<T extends Reviewed>(questions: T[]) {
  const { locale } = useLocale();
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const [show, setShow] = useState<Show>("all");
  const numbered = useMemo(() => questions.map((item, index) => ({ item, index, kind: kindOf(item) })), [questions]);
  const count = (kind: Show) => numbered.filter((entry) => entry.kind === kind).length;
  const choices = [
    { key: "all" as const, label: t("All questions", "كل الأسئلة"), count: numbered.length },
    { key: "mistakes" as const, label: t("Mistakes only", "الأخطاء فقط"), count: count("mistakes") },
    { key: "unanswered" as const, label: t("Unanswered", "بلا إجابة"), count: count("unanswered") },
  ].filter((choice) => choice.key !== "unanswered" || choice.count > 0);
  const visible = show === "all" ? numbered : numbered.filter((entry) => entry.kind === show);
  const filter = <>
    <div className="review-filter" role="group" aria-label={t("Show", "عرض")} data-no-auto-translate>
      {choices.map((choice) => <button type="button" key={choice.key} aria-pressed={show === choice.key} onClick={() => setShow(choice.key)}>{choice.label} <span>{choice.count}</span></button>)}
    </div>
    {!visible.length && show === "mistakes" && <p className="review-filter-empty" role="status" data-no-auto-translate>{t("No mistakes here. Well done.", "لا توجد أخطاء هنا. أحسنت.")}</p>}
  </>;
  return { filter, visible };
}
