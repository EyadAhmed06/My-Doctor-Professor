"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FiBookOpen, FiCheck, FiClock, FiFileText, FiPlayCircle, FiSearch, FiEdit3, FiClipboard } from "react-icons/fi";
import { useAuth } from "./auth-provider";
import { useLocale } from "./locale-provider";
import { Panel, ProductShell } from "./product-shell";
import "./exam-launch.css";
import "./review-past.css";

type Bundle = { id: string; title: string; read_only?: boolean };
type Exam = {
  id: string;
  title: string;
  description: string | null;
  testType: "LECTURE" | "WEEK" | "COURSE" | "CUSTOM" | "QUESTION_BANK";
  durationMinutes: number | null;
  totalMarks: string | null;
  passingMarks: string | null;
  createdAt?: string;
};
type BundleContent = { bundle: Bundle; past_exams: Exam[] };
type ActiveAttempt = { id: string; test_mode: "TUTOR" | "TIMED"; started_at: string | null };
type LaunchConfig = {
  test: Exam;
  question_count: number;
  mcq_count: number;
  is_final: boolean;
  required_question_count: number;
  timed_available: boolean;
  launch_ready: boolean;
  active_attempt: ActiveAttempt | null;
  issues: string[];
};
type Attempt = { id: string; testId: string; testMode: "TUTOR" | "TIMED" };
type Mode = "TUTOR" | "TIMED";
type FinishedAttempt = { attempt_id: string; test_id: string; test_mode: Mode; finished_at: string; correct: number; total: number };
const SHOWN_ATTEMPTS = 5;
const scoreOf = (attempt: FinishedAttempt) => (attempt.total ? `${Math.round((attempt.correct * 100) / attempt.total)}%` : null);

function sessionHref(attemptId: string, testId: string, mode: Mode) {
  return `/mock-exam/session?attempt=${encodeURIComponent(attemptId)}&test=${encodeURIComponent(testId)}&source=past-exams&mode=${mode}`;
}

export function ConnectedPastExamsPage() {
  const { request } = useAuth();
  const searchParams = useSearchParams();
  const requestedBundle = searchParams.get("bundle");
  const requestedTest = searchParams.get("test");
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [bundleId, setBundleId] = useState("");
  const [exams, setExams] = useState<Exam[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [config, setConfig] = useState<LaunchConfig | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [starting, setStarting] = useState(false);
  const [libraryFilter, setLibraryFilter] = useState<"all" | "practice" | "exam">("all");
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState<FinishedAttempt[]>([]);
  const [showAllAttempts, setShowAllAttempts] = useState(false);
  const { locale } = useLocale();
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);

  // Old results are an extra: the page still works when they cannot be read.
  useEffect(() => {
    let active = true;
    void request<{ data?: FinishedAttempt[] }>("/test-launch/results")
      .then((result) => { if (active && Array.isArray(result?.data)) setFinished(result.data); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [request]);

  useEffect(() => {
    let active = true;
    void request<Bundle[]>("/bundles/mine")
      .then((rows) => {
        if (!active) return;
        setBundles(rows);
        setBundleId(rows.find((bundle) => bundle.id === requestedBundle)?.id || rows[0]?.id || "");
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load your exam bundles.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [request, requestedBundle]);

  useEffect(() => {
    if (!bundleId) {
      setExams([]);
      setSelectedId("");
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    void request<BundleContent>(`/bundles/${bundleId}/content`)
      .then((content) => {
        if (!active) return;
        const rows = content.past_exams || [];
        setExams(rows);
        const requested = rows.find((exam) => exam.id === requestedTest);
        const configured = rows.find((exam) => exam.testType !== "CUSTOM");
        setSelectedId(requested?.id || configured?.id || rows[0]?.id || "");
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load configured exams.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [bundleId, request, requestedTest]);

  useEffect(() => {
    setMode(null);
    setRenaming(false);
    setShowAllAttempts(false);
    if (!selectedId) {
      setConfig(null);
      return;
    }
    let active = true;
    setLoadingConfig(true);
    setError(null);
    void request<LaunchConfig>(`/test-launch/${selectedId}`)
      .then((value) => {
        if (!active) return;
        setConfig(value);
        setMode(value.active_attempt?.test_mode ?? null);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load exam configuration.");
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });
    return () => {
      active = false;
    };
  }, [request, selectedId]);

  const currentBundle = bundles.find((bundle) => bundle.id === bundleId);
  const selected = useMemo(() => exams.find((exam) => exam.id === selectedId) || null, [exams, selectedId]);
  const activeAttempt = config?.active_attempt ?? null;
  const done = finished.filter((attempt) => attempt.test_id === selectedId);
  const lastScore = new Map<string, FinishedAttempt>();
  for (const attempt of finished) if (!lastScore.has(attempt.test_id)) lastScore.set(attempt.test_id, attempt);
  const timedDisabled = !config?.timed_available;
  const launchDisabled = activeAttempt
    ? !config?.launch_ready || Boolean(currentBundle?.read_only)
    : !mode || !config?.launch_ready || Boolean(currentBundle?.read_only) || (mode === "TIMED" && timedDisabled);

  async function startExam() {
    if (!selected || launchDisabled || starting) return;
    setStarting(true);
    setError(null);
    try {
      if (activeAttempt) {
        window.location.assign(sessionHref(activeAttempt.id, selected.id, activeAttempt.test_mode));
        return;
      }
      if (!mode) return;
      const attempt = await request<Attempt>(`/tests/${selected.id}/attempts`, { method: "POST", body: { test_mode: mode } });
      const actualMode = attempt.testMode || mode;
      window.location.assign(sessionHref(attempt.id, selected.id, actualMode));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to start this exam.");
      setStarting(false);
    }
  }

  return (
    <ProductShell search="Search practice and exams">
      <main className="pp-page exam-launch-page">
        <header className="exam-launch-heading">
          <div><h1>Practice & exams</h1></div>
          <label>Bundle<select value={bundleId} onChange={(event) => setBundleId(event.target.value)}>{bundles.map((bundle) => <option key={bundle.id} value={bundle.id}>{bundle.title}{bundle.read_only ? " · read-only" : ""}</option>)}</select></label>
        </header>

        {error && <p className="form-error" role="alert">{error}</p>}
        {loading ? <div className="product-auth-loading">Loading configured exams…</div> : !bundles.length ? <Panel title="No bundle access"><p>You need an active bundle before configured exams can be launched.</p></Panel> : !exams.length ? <Panel title="No configured exams"><p>The instructor has not attached a published exam to this bundle yet.</p></Panel> : (
          <div className="exam-launch-layout">
            <section className="session-library" aria-label="Assessment library">
              <div className="session-library-toolbar"><div role="group" aria-label="Assessment type">{(["all", "practice", "exam"] as const).map(value => <button type="button" key={value} aria-pressed={libraryFilter === value} onClick={() => setLibraryFilter(value)}>{value === "all" ? "All sessions" : value === "practice" ? "My practices" : "Instructor exams"}</button>)}</div><label><FiSearch/><span className="sr-only">Find a practice or exam</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by name or content"/></label></div>
              <div className="session-library-list">{exams.filter(exam => (libraryFilter === "all" || (exam.testType === "CUSTOM") === (libraryFilter === "practice")) && `${exam.title} ${exam.description || ""}`.toLowerCase().includes(query.trim().toLowerCase())).map(exam => <button type="button" key={exam.id} aria-pressed={selectedId === exam.id} onClick={() => setSelectedId(exam.id)}><span className="session-kind-icon" aria-hidden="true">{exam.testType === "CUSTOM" ? exam.durationMinutes ? <FiClock/> : <FiBookOpen/> : <FiClipboard/>}</span><span><small>{exam.testType === "CUSTOM" ? "Personal practice" : "Instructor exam"}</small><b>{exam.title}</b><span>{exam.description || "Select to view details and choose your mode"}</span>{exam.createdAt && <time dateTime={exam.createdAt}>{new Date(exam.createdAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>}{lastScore.has(exam.id) && <span className="session-done" data-no-auto-translate>{t("Finished", "انتهيت منه")}{scoreOf(lastScore.get(exam.id)!) && ` · ${scoreOf(lastScore.get(exam.id)!)}`}</span>}</span><span className="session-mode-badge">{exam.durationMinutes ? `${exam.durationMinutes} min` : "Untimed"}</span>{exam.id === selectedId && <FiCheck aria-label="Selected"/>}</button>)}</div>
              {!exams.some(exam => (libraryFilter === "all" || (exam.testType === "CUSTOM") === (libraryFilter === "practice")) && `${exam.title} ${exam.description || ""}`.toLowerCase().includes(query.trim().toLowerCase())) && <p role="status">No sessions match. Try another name or filter.</p>}
            </section>

            <section className="exam-launch-main">
              {selected ? (
                <>
                  <section className="exam-launch-hero">
                    <div><small>{config?.is_final ? "FINAL EXAM" : selected.testType === "CUSTOM" ? "PRACTICE SESSION" : "INSTRUCTOR EXAM"}</small><h2>{selected.title}</h2>{selected.description && <p>{selected.description}</p>}{selected.testType === "CUSTOM" && <button type="button" className="session-rename" onClick={() => { setNewName(selected.title); setRenaming(true); }}><FiEdit3/>Rename practice</button>}</div>
                    <div className="exam-launch-metrics">
                      <span><FiFileText /><b>{loadingConfig ? "—" : config?.question_count ?? "—"}</b><small>Questions configured</small></span>
                      {config && config.mcq_count !== config.question_count && <span><FiBookOpen /><b>{config.mcq_count}</b><small>MCQs</small></span>}
                      <span><FiClock /><b>{selected.durationMinutes ? `${selected.durationMinutes}m` : "Untimed"}</b><small>Time limit</small></span>
                    </div>
                  </section>

                  {renaming && <form className="practice-rename-form" onSubmit={async event => {
                    event.preventDefault(); if (!newName.trim() || savingName) return; setSavingName(true); setError(null);
                    try { await request(`/tests/practice/${selected.id}/name`, { method: "PUT", body: { title: newName.trim() } }); setExams(current => current.map(exam => exam.id === selected.id ? { ...exam, title: newName.trim() } : exam)); setRenaming(false); }
                    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to rename this practice."); }
                    finally { setSavingName(false); }
                  }}><label>Practice name<input autoFocus required maxLength={160} value={newName} onChange={event => setNewName(event.target.value)}/></label><button type="submit" className="pp-button" disabled={savingName || !newName.trim()}>{savingName ? "Saving…" : "Save name"}</button><button type="button" disabled={savingName} onClick={() => setRenaming(false)}>Cancel</button></form>}

                  {done.length > 0 && <section className="finished-attempts" aria-labelledby="finished-attempts" data-no-auto-translate>
                    <h3 id="finished-attempts">{t("Your results", "نتائجك")}</h3>
                    <ul>{(showAllAttempts ? done : done.slice(0, SHOWN_ATTEMPTS)).map((attempt) => {
                      const when = new Date(attempt.finished_at).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
                      return <li key={attempt.attempt_id}>
                        {scoreOf(attempt) && <strong>{scoreOf(attempt)}</strong>}
                        <span>{attempt.total > 0 && <b>{t(`${attempt.correct} of ${attempt.total} correct`, `${attempt.correct} صحيحة من ${attempt.total}`)}</b>}<time dateTime={attempt.finished_at}>{when}</time></span>
                        <Link prefetch={false} aria-label={t(`Review my answers from ${when}`, `مراجعة إجاباتي يوم ${when}`)} href={`${sessionHref(attempt.attempt_id, attempt.test_id, attempt.test_mode)}&bundle=${encodeURIComponent(bundleId)}`}>{t("Review my answers", "مراجعة إجاباتي")}</Link>
                      </li>;
                    })}</ul>
                    {!showAllAttempts && done.length > SHOWN_ATTEMPTS && <button type="button" onClick={() => setShowAllAttempts(true)}>{t(`Show all ${done.length}`, `عرض الكل (${done.length})`)}</button>}
                  </section>}

                  {activeAttempt ? <section className="exam-resume-banner" role="status">
                    <div><small>UNFINISHED ATTEMPT</small><h3>Continue where you stopped</h3><p>This {selected.testType === "CUSTOM" ? "practice session" : "exam"} is already in progress in <b>{activeAttempt.test_mode === "TIMED" ? "Timed" : "Tutor"}</b> mode. Resume opens that exact attempt; it never creates a duplicate.</p></div>
                    <FiPlayCircle />
                  </section> : <section className="exam-mode-picker">
                    <div className="exam-mode-intro"><h3>Choose your mode</h3></div>
                    <div className="exam-mode-grid">
                      <button type="button" aria-pressed={mode === "TUTOR"} className={mode === "TUTOR" ? "active" : ""} onClick={() => setMode("TUTOR")}>
                        <span><FiBookOpen /></span><b>Tutor mode</b><p>Untimed, with explanations after each answer.</p>{mode === "TUTOR" && <FiCheck />}
                      </button>
                      <button type="button" disabled={timedDisabled} aria-pressed={mode === "TIMED"} className={mode === "TIMED" ? "active" : ""} onClick={() => setMode("TIMED")}>
                        <span><FiClock /></span><b>Timed mode</b><p>{timedDisabled ? "Timed mode is unavailable for this exam." : `${selected.durationMinutes} minutes, auto-submit when time expires.`}</p>{mode === "TIMED" && !timedDisabled && <FiCheck />}
                      </button>
                    </div>
                  </section>}

                  {config?.is_final && (
                    <section className={`final-exam-rule ${config.launch_ready ? "ready" : "blocked"}`}>
                      <div><small>FINAL EXAM RULE</small><h3>200 MCQs required</h3><p>A Final cannot launch unless the instructor has configured exactly 200 questions and all 200 are MCQs. In-session navigation is split into five 40-question blocks.</p></div>
                      <strong>{config.mcq_count} / 200 MCQs</strong>
                    </section>
                  )}

                  {config?.issues.length ? <section className="exam-launch-issues"><b>Configuration check</b>{config.issues.map((issue) => <p key={issue}>{issue}</p>)}</section> : null}

                  <footer className="exam-launch-footer">
                    <div><small>{activeAttempt ? "Resuming" : "Starting"}</small><b>{activeAttempt ? `${activeAttempt.test_mode === "TIMED" ? "Timed" : "Tutor"} · existing attempt` : !mode ? "Choose Tutor or Timed mode" : mode === "TIMED" ? `Timed · ${selected.durationMinutes} minutes` : "Tutor · untimed"}</b></div>
                    <button className="pp-button" type="button" disabled={launchDisabled || starting || loadingConfig} onClick={() => void startExam()}><FiPlayCircle />{starting ? "Opening…" : activeAttempt ? selected.testType === "CUSTOM" ? "Resume practice" : "Resume exam" : !mode ? "Choose a mode" : config?.is_final ? "Start 200-MCQ Final" : selected.testType === "CUSTOM" ? "Start practice" : "Start exam"}</button>
                  </footer>
                </>
              ) : <Panel title="Select an exam"><p>Choose an instructor-configured assessment from the left.</p></Panel>}
            </section>
          </div>
        )}
      </main>
    </ProductShell>
  );
}
