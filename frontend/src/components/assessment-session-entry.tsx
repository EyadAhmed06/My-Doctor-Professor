"use client";

import { useEffect, useMemo, useState } from "react";
import { AssessmentReview } from "./assessment-review";
import { ConnectedAssessmentSession } from "./connected-assessment-session";
import { useAuth } from "./auth-provider";
import { ProductShell } from "./product-shell";

const STORAGE_KEY = "mdp:active-assessment-session";

type SessionRef = {
  attemptId: string;
  testId: string;
  source: string;
};

type AttemptState = {
  attempt: { status: string };
};

export function AssessmentSessionEntry({
  attemptId,
  testId,
  source = "assessments",
}: {
  attemptId?: string;
  testId?: string;
  source?: string;
}) {
  const { request, user, loading: authLoading } = useAuth();
  const [restoredSession, setRestoredSession] = useState<SessionRef | null>(null);
  const session = useMemo(() => attemptId && testId
    ? { attemptId, testId, source }
    : restoredSession, [attemptId, testId, source, restoredSession]);
  const [restoring, setRestoring] = useState(!(attemptId && testId));
  const [checked, setChecked] = useState<{ key: string; closed: boolean; error: string | null } | null>(null);
  const sessionKey = session && user ? `${user.id}:${session.attemptId}:${session.testId}` : null;

  useEffect(() => {
    if (attemptId && testId) {
      const next = { attemptId, testId, source };
      try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* best-effort */ }
      setRestoring(false);
      return;
    }

    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      const stored = raw ? JSON.parse(raw) as Partial<SessionRef> : null;
      if (stored?.attemptId && stored.testId) {
        setRestoredSession({
          attemptId: stored.attemptId,
          testId: stored.testId,
          source: stored.source || "assessments",
        });
      }
    } catch {
      setRestoredSession(null);
    } finally {
      setRestoring(false);
    }
  }, [attemptId, source, testId]);

  useEffect(() => {
    // Never mount the active workspace speculatively: its timers, note reads
    // and mutations must belong to the authenticated, verified attempt.
    if (authLoading || !session || !sessionKey || checked?.key === sessionKey) return;
    let active = true;
    void request<AttemptState>(`/tests/attempts/${session.attemptId}/workspace-state`)
      .then((state) => {
        if (!active) return;
        setChecked({ key: sessionKey, closed: state.attempt.status !== "IN_PROGRESS", error: null });
      })
      .catch((cause) => {
        if (!active) return;
        setChecked({ key: sessionKey, closed: false, error: cause instanceof Error ? cause.message : "Unable to restore assessment state." });
      });
    return () => { active = false; };
  }, [request, session, sessionKey, authLoading, checked?.key]);

  if (restoring || authLoading || (session && (!sessionKey || checked?.key !== sessionKey))) {
    return <ProductShell><div className="product-auth-loading">Restoring assessment session…</div></ProductShell>;
  }
  if (!session) {
    return <ProductShell><div className="product-auth-loading">No active assessment session was found. Start an assessment from your bundle workspace.</div></ProductShell>;
  }
  if (checked?.error) {
    return <ProductShell><div className="product-auth-loading">{checked.error} <button className="pp-button" type="button" onClick={() => window.location.reload()}>Retry</button></div></ProductShell>;
  }
  if (checked?.closed) {
    return <AssessmentReview attemptId={session.attemptId} source={session.source} />;
  }
  return <ConnectedAssessmentSession attemptId={session.attemptId} testId={session.testId} source={session.source} />;
}
