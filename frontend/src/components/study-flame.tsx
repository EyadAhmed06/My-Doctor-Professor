"use client";

import { useEffect, useState } from "react";
import { useAuth } from "./auth-provider";
import { useLocale } from "./locale-provider";
import { useCountUp } from "./use-count-up";

type Snapshot = { clinical_momentum?: { study_streak?: number } };

const stage = (days: number) => (days >= 30 ? 4 : days >= 7 ? 3 : days >= 3 ? 2 : days >= 1 ? 1 : 0);

function arabicDays(days: number) {
  if (days === 1) return "يوم واحد";
  if (days === 2) return "يومان متتاليان";
  return days <= 10 ? `${days} أيام متتالية` : `${days} يومًا متتاليًا`;
}

/** Consecutive study days, counted by the server. Stays hidden if it cannot be read. */
export function StudyFlame() {
  const { user, request } = useAuth();
  const { locale } = useLocale();
  const [days, setDays] = useState<number | null>(null);
  const shown = useCountUp(days ?? 0, 900);

  useEffect(() => {
    if (user?.role !== "STUDENT") return;
    let active = true;
    request<Snapshot>("/dashboard/student")
      .then((value) => { if (active) setDays(Math.max(0, Math.floor(Number(value?.clinical_momentum?.study_streak) || 0))); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [request, user?.role]);

  if (days === null) return null;
  const ar = locale === "ar";
  const title = days === 0 ? (ar ? "أشعل شعلتك اليوم" : "Light your flame today") : ar ? arabicDays(shown || 1) : `${shown || 1} ${(shown || 1) === 1 ? "day" : "days in a row"}`;
  const goal = [3, 7, 30].find((value) => value > days);
  const detail = days === 0
    ? (ar ? "ذاكر أي شيء لتبدأ" : "Study anything to start")
    : goal
      ? (ar ? `تكبر الشعلة عند ${goal === 30 ? "30 يومًا" : `${goal} أيام`}` : `Grows at ${goal} days`)
      : (ar ? "شعلتك في أقوى حالاتها" : "Burning at full strength");
  return <div className="study-flame" data-stage={stage(days)} data-no-auto-translate>
    <span aria-hidden="true">
      <svg viewBox="0 0 48 60">
        <path className="flame-outer" d="M25 2c2 10-4 14-9 21C11 30 7 35 7 42c0 10 8 16 17 16s17-6 17-16c0-9-5-14-8-20-1 4-3 6-5 7 2-10 1-20-3-27z" />
        <path className="flame-middle" d="M25 21c1 7-4 10-7 15-2 3-4 6-4 10 0 7 5 11 10 11s11-4 11-11c0-5-3-9-5-13-1 3-2 4-4 5 1-6 1-12-1-17z" />
        <path className="flame-core" d="M25 38c0 4-5 6-5 11 0 4 2 7 5 7s5-3 5-7c0-4-3-6-5-11z" />
      </svg>
    </span>
    <p><strong>{title}</strong><small>{detail}</small></p>
  </div>;
}
