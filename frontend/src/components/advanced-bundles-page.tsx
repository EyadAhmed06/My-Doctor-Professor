"use client";
import { useTeachingScope, scopedTeachingHref, emptyTeachingScope } from "./teaching-scope";

import Link from "next/link";
import { PiBooksLight, PiCardsLight, PiClipboardTextLight, PiFolderOpenLight, PiListChecksLight } from "react-icons/pi";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  FiArrowRight,
  FiChevronLeft,
  FiChevronRight,
  FiBookOpen,
  FiCheckCircle,
  FiChevronDown,
  FiClock,
  FiLayers,
  FiLock,
  FiMessageCircle,
  FiPlus,
  FiPlayCircle,
  FiRefreshCw,
  FiSearch,
} from "react-icons/fi";
import { courseRouteKey, lectureRouteKey, weekRouteKey } from "@/lib/routes";
import { useAuth } from "./auth-provider";
import { useLocale } from "./locale-provider";
import { BundleManagementPanel } from "./bundle-management-panel";
import "./topic-practice-selection.css";
import { EmptyState, ErrorState, PageSkeleton } from "./async-state";
import { Panel, ProductShell } from "./product-shell";
import { useUx } from "./ux-provider";
import "./product-pages.css";
import "./bundle-management.css";
import "./student-bundles.css";
import { PracticeNameField } from "./practice-name-field";
import { TeachingIdentity } from "./teaching-identity";
import "./student-experience.css";
import { weekHeading, weekLabel, weekSubtitle } from "@/lib/week-label";

type Bundle = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  academicYear: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  isFree: boolean;
  priceAmount: string | null;
  priceCurrency: string;
  firstPlanEnabled?: boolean;
  firstPlanPriceMcq?: string | null;
  firstPlanPriceMcqEssay?: string | null;
  finalPlanEnabled?: boolean;
  finalPlanPriceMcq?: string | null;
  finalPlanPriceMcqEssay?: string | null;
  read_only?: boolean;
  accessible?: boolean;
  payment_required?: boolean;
  access_status?: string;
  paymentStatus?: string;
  semesterNumber?: number | null;
  semester_number?: number | null;
};

export function resolveBundleSemester(bundle: {
  semesterNumber?: number | null;
  semester_number?: number | null;
  title?: string;
  slug?: string;
  academicYear?: number;
}): number {
  if (bundle.semesterNumber) return bundle.semesterNumber;
  if (bundle.semester_number) return bundle.semester_number;
  const match = `${bundle.slug || ""} ${bundle.title || ""}`.match(/(?:semester|sem)[-_ ]?(\d+)/i);
  if (match) {
    const num = parseInt(match[1], 10);
    if (num >= 1 && num <= 12) return num;
  }
  if (bundle.academicYear) {
    return bundle.academicYear * 2 - 1;
  }
  return 1;
}
type Lecture = { isLocked?: boolean;
  id: string;
  title: string;
  lectureNumber: number;
  question_count: number;
  mcq_count: number;
  flashcard_deck_count: number;
  resource_count: number;
  topics: Array<{ id: string; topicName: string; mcq_count: number; isLocked?: boolean }>;
};

type Week = { isLocked?: boolean; id: string; weekNumber: number; showNumber?: boolean; title: string | null; lectures: Lecture[] };
type Course = {
  id: string;
  courseCode: string;
  courseName: string;
  semester?: { semesterNumber: number; title?: string | null } | null;
  weeks: Week[];
  locked_weeks?: Array<{ week_number: number; title?: string; showNumber?: boolean }>;
};
type Exam = { id: string; title: string; durationMinutes: number | null; testType?: string; description?: string | null; createdAt?: string };
type Content = {
  bundle: Bundle;
  courses: Course[];
  past_exams: Exam[];
  totals: { courses: number; weeks: number; lectures: number; questions: number; flashcard_decks: number; resources: number; past_exams: number };
};
type Tab = "overview" | "curriculum" | "questions" | "exams" | "flashcards" | "resources";

const tabs: Tab[] = ["overview", "curriculum", "questions", "exams", "flashcards", "resources"];
function validTab(value: string | null): Tab {
  return tabs.includes(value as Tab) ? value as Tab : "overview";
}

function bundleBadge(bundle: Bundle, visited: Set<string>) {
  if (bundle.accessible === false) return { label: "Locked", className: "read-only" };
  if (bundle.accessible === true) return { label: "Subscribed", className: "progress" };
  if (bundle.payment_required || bundle.access_status === "PENDING_PAYMENT") return { label: "Locked", className: "read-only" };
  if (bundle.read_only) return { label: "Read-only", className: "read-only" };
  if (bundle.access_status === "PARTIAL") return { label: "Partial access", className: "progress" };
  if (bundle.status === "ARCHIVED") return { label: "Archived", className: "archived" };
  if (bundle.status === "DRAFT") return { label: "Draft", className: "draft" };
  if (!visited.has(bundle.id)) return { label: "New", className: "new" };
  return { label: "In progress", className: "progress" };
}

function guideHref(course: Course, lecture: Lecture, bundleId?: string) {
  return `/learn?course=${encodeURIComponent(courseRouteKey(course))}&lecture=${encodeURIComponent(lectureRouteKey(lecture))}${bundleId ? `&bundle=${encodeURIComponent(bundleId)}` : ""}`;
}

export function AdvancedBundlesPage() {
  const { updateScope } = useTeachingScope();
  const { user, request } = useAuth();
  const { notify, startNavigation } = useUx();
  const { locale } = useLocale();
  const ar = locale === "ar";
  const manager = user?.role !== "STUDENT";
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestedBundle = searchParams.get("bundle") || searchParams.get("id");
  const requestedTab = validTab(searchParams.get("tab"));
  const requestedWeek = searchParams.get("week");
  const stageValue = Number(searchParams.get("stage"));
  const requestedStage = Number.isInteger(stageValue) && stageValue >= 1 && stageValue <= 4 ? stageValue : null;
  const semesterValue = Number(searchParams.get("semester"));
  const requestedSemester = Number.isInteger(semesterValue) && semesterValue >= 1 && semesterValue <= 12 ? semesterValue : null;
  const [tab, setTab] = useState<Tab>(requestedTab);
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [selectedBundle, setSelectedBundle] = useState<Bundle | null>(null);
  const [selected, setSelected] = useState<Content | null>(null);
  const [openWeeks, setOpenWeeks] = useState<Set<string>>(new Set());
  const [visited, setVisited] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [bundleLoading, setBundleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createAccess, setCreateAccess] = useState<"FREE" | "PAID">("FREE");
  const [joining, setJoining] = useState<Set<string>>(new Set());

  const studentSemester = useMemo(() => {
    if (user?.role !== "STUDENT") return null;
    return user.currentSemester ?? user.current_semester ?? requestedSemester ?? null;
  }, [user, requestedSemester]);

  const matchesStage = useCallback((bundle: Bundle) => {
    if (!requestedStage) return true;
    return bundle.academicYear === requestedStage;
  }, [requestedStage]);

  const matchesSemester = useCallback((bundle: Bundle) => {
    const bundleSemester = resolveBundleSemester(bundle);
    if (studentSemester !== null) {
      return bundleSemester === studentSemester;
    }
    if (requestedSemester !== null) {
      return bundleSemester === requestedSemester;
    }
    return matchesStage(bundle);
  }, [studentSemester, requestedSemester, matchesStage]);

  const pendingReplace = useRef<string | null>(null);
  // Once the address has changed, the same request is allowed again.
  useEffect(() => { pendingReplace.current = null; }, [pathname, searchParams]);
  const setUrl = useCallback((bundleRef: string | null, nextTab: Tab, week: string | null = null, replace = false) => {
    const params = new URLSearchParams(searchParams.toString());
    const targetBundle = bundleRef
      ? bundles.find((item) => item.id === bundleRef || item.slug === bundleRef)
        || (selectedBundle && (selectedBundle.id === bundleRef || selectedBundle.slug === bundleRef) ? selectedBundle : null)
      : null;
    if (bundleRef) params.set("bundle", targetBundle?.slug || bundleRef);
    else params.delete("bundle");
    params.delete("id");
    params.set("tab", nextTab);
    if (week) params.set("week", week);
    else params.delete("week");
    const href = `${pathname}?${params.toString()}`;
    // The address changes a moment after it is requested. Asking again for the same
    // one meanwhile makes the router give up and load the whole page a second time.
    if (replace && pendingReplace.current === href) return;
    pendingReplace.current = replace ? href : null;
    startNavigation();
    if (replace) router.replace(href, { scroll: false });
    else router.push(href, { scroll: false });
  }, [bundles, pathname, router, searchParams, selectedBundle, startNavigation]);

  useEffect(() => {
    try {
      const rows = JSON.parse(localStorage.getItem(`mdp:visited-bundles:${user?.id || "anonymous"}`) || "[]") as string[];
      setVisited(new Set(Array.isArray(rows) ? rows : []));
    } catch {
      setVisited(new Set());
    }
  }, [user?.id]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const owned = await request<Bundle[]>(manager ? "/bundles/managed" : "/bundles/mine");
      const scopedOwned = owned.filter(manager ? matchesStage : matchesSemester);
      if (manager) {
        setBundles(scopedOwned);
      } else {
        const catalogPath = studentSemester
          ? `/catalog/bundles?semester=${studentSemester}`
          : requestedSemester
            ? `/catalog/bundles?semester=${requestedSemester}`
            : `/catalog/bundles`;
        const publicItems = await request<Bundle[]>(catalogPath);
        const ownedIds = new Set(scopedOwned.map((item) => item.id));
        const lockedCatalog = publicItems
          .filter(matchesSemester)
          .filter((item) => !ownedIds.has(item.id))
          .map((item) => ({
            ...item,
            accessible: item.isFree,
            payment_required: !item.isFree,
            access_status: item.isFree ? "ACTIVE" : "LOCKED",
          }));
        setBundles([...scopedOwned, ...lockedCatalog]);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load bundles.");
    } finally {
      setLoading(false);
    }
  }, [manager, matchesSemester, matchesStage, request, requestedSemester, studentSemester]);

  const refreshSelectedContent = useCallback(async (bundleId: string) => {
    try {
      const content = await request<Content>(`/bundles/${bundleId}/content`);
      setSelected(content);
      setSelectedBundle(content.bundle);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to refresh bundle content.");
    }
  }, [request]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (loading) return;
    if (!bundles.length) {
      setSelected(null);
      setSelectedBundle(null);
      return;
    }
    let stored: string | null = null;
    try { stored = localStorage.getItem(`mdp:last-bundle:${user?.id || "anonymous"}`); } catch { /* best-effort */ }
    const target = bundles.find((item) => item.id === requestedBundle || item.slug === requestedBundle)
      || bundles.find((item) => item.id === stored || item.slug === stored)
      || bundles[0];
    if (!requestedBundle || requestedBundle !== target.slug || searchParams.has("id")) {
      setUrl(target.id, requestedTab, requestedWeek, true);
    }
    setSelectedBundle(target);
    if (!manager && target.accessible === false) {
      setSelected(null);
      setBundleLoading(false);
      try { localStorage.setItem(`mdp:last-bundle:${user?.id || "anonymous"}`, target.slug); } catch { /* best-effort */ }
      return;
    }
    if (selected?.bundle.id === target.id) return;
    let active = true;
    setBundleLoading(true);
    setError(null);
    void request<Content>(`/bundles/${target.id}/content`)
      .then((content) => {
        if (!active) return;
        setSelected(content);
        setSelectedBundle(content.bundle);
        const allWeeks = content.courses.flatMap((course) => course.weeks);
        const requestedWeekRecord = requestedWeek
          ? allWeeks.find((week) => week.id === requestedWeek || weekRouteKey(week) === requestedWeek)
          : null;
        setOpenWeeks(new Set(requestedWeekRecord ? [requestedWeekRecord.id] : allWeeks.slice(0, 1).map((week) => week.id)));
        if (requestedWeekRecord && requestedWeek !== weekRouteKey(requestedWeekRecord)) {
          setUrl(target.id, requestedTab, weekRouteKey(requestedWeekRecord), true);
        }
        setVisited((current) => {
          const next = new Set(current).add(target.id);
          try { localStorage.setItem(`mdp:visited-bundles:${user?.id || "anonymous"}`, JSON.stringify([...next])); } catch { /* best-effort */ }
          return next;
        });
        try { localStorage.setItem(`mdp:last-bundle:${user?.id || "anonymous"}`, target.slug); } catch { /* best-effort */ }
      })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Unable to open bundle."); })
      .finally(() => { if (active) setBundleLoading(false); });
    return () => { active = false; };
  }, [bundles, loading, manager, requestedBundle, requestedTab, requestedWeek, request, searchParams, selected?.bundle.id, setUrl, user?.id]);

  useEffect(() => { setTab(requestedTab); }, [requestedTab]);

  function open(bundle: Bundle) {
    setQuery("");
    let remembered: Tab = "overview";
    try { remembered = validTab(localStorage.getItem(`mdp:bundle-tab:${bundle.id}`)); } catch { /* best-effort */ }
    setSelectedBundle(bundle);
    setSelected(null);
    setUrl(bundle.id, remembered);
  }

  function changeTab(value: Tab) {
    setTab(value);
    try { if (selectedBundle) localStorage.setItem(`mdp:bundle-tab:${selectedBundle.id}`, value); } catch { /* best-effort */ }
    setUrl(selectedBundle?.id || requestedBundle, value);
  }

  async function enroll(bundle: Bundle) {
    if (joining.has(bundle.id)) return;
    setJoining((current) => new Set(current).add(bundle.id));
    try {
      const enrollment = await request<Bundle>(`/bundles/${bundle.id}/enroll`, { method: "POST" });
      if (bundle.isFree) {
        notify({
          title: "Bundle joined",
          description: `${bundle.title} is now available in My Bundles.`,
          tone: "success",
        });
      }
      await load();
      setSelectedBundle(enrollment);
      setUrl(bundle.id, "overview");
    } catch (cause) {
      notify({ title: "Unable to join bundle", description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally {
      setJoining((current) => {
        const next = new Set(current);
        next.delete(bundle.id);
        return next;
      });
    }
  }


  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const paid = createAccess === "PAID";
    const price = Number(data.get("price"));
    if (paid && (!Number.isFinite(price) || price <= 0)) {
      notify({ title: "Price required", description: "Paid bundles need a price greater than zero.", tone: "error" });
      return;
    }
    const semesterVal = Number(data.get("semester") || data.get("year")) || 1;
    const academicYear = Math.ceil(semesterVal / 2) || 1;
    setCreating(true);
    try {
      const created = await request<Bundle>("/bundles", {
        method: "POST",
        body: {
          title: String(data.get("title")),
          slug: String(data.get("slug")),
          description: String(data.get("description") || ""),
          academic_year: academicYear,
          semester: semesterVal,
          access_mode: "PUBLIC",
          is_free: !paid,
          price_amount: paid ? price : undefined,
          price_currency: paid ? String(data.get("currency") || "EGP").toUpperCase() : "EGP",
          available_until: data.get("expiry") ? new Date(String(data.get("expiry"))).toISOString() : undefined,
        },
      });
      form.reset();
      setCreateAccess("FREE");
      notify({ title: "Draft bundle created", description: created.title, tone: "success" });
      await load();
      if (user?.role === "INSTRUCTOR") { const next = { ...emptyTeachingScope, bundle_id: created.id }; updateScope(next); router.replace(scopedTeachingHref("/bundles", next)); } else setUrl(created.id, "overview");
    } catch (cause) {
      notify({ title: "Unable to create bundle", description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally {
      setCreating(false);
    }
  }

  const scopedCourses = useMemo(() => {
    const courses = selected?.courses || [];
    // Student bundle selection already uses the enrolled semester. A stale
    // landing-page filter must not hide content returned for that bundle.
    if (requestedSemester === null || studentSemester !== null) return courses;
    return courses.filter((course) => course.semester?.semesterNumber === requestedSemester);
  }, [requestedSemester, selected, studentSemester]);
  const lectures = useMemo(() => scopedCourses.flatMap((course) => course.weeks.flatMap((week) => week.lectures.map((lecture) => ({ course, week, lecture })))), [scopedCourses]);
  const showFilter = manager || ["curriculum", "questions", "flashcards", "resources"].includes(tab);

  const needle = showFilter ? query.trim().toLowerCase() : "";
  const visibleCourses = useMemo(() => {
    if (!needle) return scopedCourses;
    return scopedCourses.map((course) => ({
      ...course,
      weeks: course.weeks.map((week) => ({ ...week, lectures: week.lectures.filter((lecture) => `${course.courseName} ${week.title || ""} ${lecture.title}`.toLowerCase().includes(needle)) })).filter((week) => week.lectures.length),
      locked_weeks: course.locked_weeks?.filter((week) => `${course.courseName} ${weekLabel({ ...week, weekNumber: week.week_number })}`.toLowerCase().includes(needle)),
    })).filter((course) => course.weeks.length || course.locked_weeks?.length);
  }, [needle, scopedCourses]);
  const tabCounts = selected ? { overview: null, curriculum: selected.totals.weeks, questions: selected.totals.questions, exams: selected.totals.past_exams, flashcards: selected.totals.flashcard_decks, resources: selected.totals.resources } satisfies Record<Tab, number | null> : null;

  const scopeDescription = studentSemester
    ? `Showing your Semester ${studentSemester} curriculum and bundles.`
    : requestedSemester !== null
      ? `Showing Semester ${requestedSemester} inside academic stage ${requestedStage ?? selectedBundle?.academicYear ?? ""}.`
      : requestedStage
        ? `Showing your academic stage ${requestedStage === 4 ? "4+" : requestedStage} learning access.`
        : "Open enrolled curriculum, questions, exams, flashcards, and resources without losing context.";

  const sections = [
    { key: "curriculum", label: ar ? "المنهج" : "Curriculum", detail: ar ? "أسابيع" : "weeks", singular: ar ? "أسبوع" : "week", icon: PiBooksLight },
    { key: "questions", label: ar ? "بنك الأسئلة" : "Question Bank", detail: ar ? "أسئلة" : "questions", singular: ar ? "سؤال" : "question", icon: PiListChecksLight },
    { key: "exams", label: ar ? "الامتحانات" : "End-of-round & Exams", detail: ar ? "امتحانات" : "exams", singular: ar ? "امتحان" : "exam", icon: PiClipboardTextLight },
    { key: "flashcards", label: ar ? "البطاقات التعليمية" : "Flashcards", detail: ar ? "مجموعات" : "decks", singular: ar ? "مجموعة" : "deck", icon: PiCardsLight },
    { key: "resources", label: ar ? "المصادر" : "Resources", detail: ar ? "ملفات" : "files", singular: ar ? "ملف" : "file", icon: PiFolderOpenLight },
  ] as const;

  return <ProductShell search="Search bundles, courses, weeks, or lectures"><main className={`pp-page bundle-page advanced-bundle-page ${manager ? "" : "student-bundles"}`}>
    {!manager ? <header className="student-bundles-bar">
      <h1>{ar ? "حزمي الدراسية" : "My Bundles"}</h1>
      {bundles.length > 0 && <label className="bundle-switcher">
        <span>{ar ? "اختر حزمة" : "Choose bundle"}</span>
        <select value={selectedBundle?.id ?? ""} onChange={(event) => {
          const next = bundles.find((bundle) => bundle.id === event.target.value);
          if (next) open(next);
        }}>
          {!selectedBundle && <option value="" disabled>—</option>}
          {bundles.map((bundle) => <option value={bundle.id} key={bundle.id}>
            {bundle.title} · {ar ? "الفصل" : "Semester"} {resolveBundleSemester(bundle)}{bundle.accessible === false ? (ar ? " · مغلق" : " · Locked") : ""}
          </option>)}
        </select>
      </label>}
      <button className="student-refresh" type="button" onClick={() => void load()} aria-label={ar ? "تحديث الحزم" : "Refresh bundles"}><FiRefreshCw /></button>
    </header> :
    <div className="pp-title hero"><div><small className="page-eyebrow">{manager ? "BUNDLE MANAGEMENT" : "YOUR LEARNING ACCESS"}</small><h1>{manager ? "Bundles" : "My Bundles"}</h1><p>{manager ? "Compose courses and weeks, attach assessments, assign people, and control free or paid access from one workspace." : scopeDescription}</p></div><button className="pp-button secondary" onClick={() => void load()}><FiRefreshCw /> Refresh</button></div>}
    {error && <ErrorState description={error} onRetry={() => void load()} />}

    {manager && <Panel title="Create bundle" className="bundle-create"><form onSubmit={create}><label>Title<input name="title" minLength={3} required /></label><label>Slug<input name="slug" minLength={3} required /></label><label>Semester<select name="semester" defaultValue="3">{[1, 2, 3, 4, 5, 6, 7, 8].map((semester) => <option key={semester} value={semester}>Semester {semester}</option>)}</select></label><label>Description<input name="description" /></label><label>Access<select aria-label="Bundle access type" value={createAccess} onChange={(event) => setCreateAccess(event.target.value as "FREE" | "PAID")}><option value="FREE">FREE</option><option value="PAID">PAID</option></select></label>{createAccess === "PAID" && <><label>Price<input aria-label="Price" name="price" type="number" min="0.01" step="0.01" required /></label><label>Currency<input aria-label="Currency" name="currency" defaultValue="EGP" minLength={3} maxLength={3} required /></label></>}<label>Bundle expiry<input aria-label="Bundle expiry" name="expiry" type="datetime-local" /></label><button className="pp-button" disabled={creating}><FiPlus /> {creating ? "Creating…" : "Create draft"}</button></form></Panel>}

    {loading ? <PageSkeleton variant="workspace" label="Loading bundles" /> : !bundles.length ? <EmptyState title={manager ? "No managed bundles" : studentSemester ? `No enrolled bundles for Semester ${studentSemester}` : requestedStage ? "No enrolled bundles for this academic stage" : "No enrolled bundles"} description={manager ? "Create a draft bundle to begin composing curriculum." : studentSemester ? `No published bundles are currently available for Semester ${studentSemester}.` : requestedStage ? "No published bundles are currently available for this academic stage." : "No published bundles are currently available."} /> : <div className={manager ? "bundle-workspace" : "student-bundle-workspace"}>
      {manager && <aside className="bundle-list" aria-label={manager ? "Managed bundles" : "Your bundles"}><h2>{manager ? "Managed bundles" : "My bundles"}</h2>{bundles.map((bundle) => {
        const badge = bundleBadge(bundle, visited);
        const accessLabel = !manager
          ? (bundle.accessible === false ? "LOCKED" : "SUBSCRIBED")
          : (bundle.isFree ? "FREE" : `${bundle.priceCurrency} ${Number(bundle.priceAmount || 0).toFixed(2)}`);
        const bundleSem = resolveBundleSemester(bundle);
        return <button className={selectedBundle?.id === bundle.id ? "active" : ""} key={bundle.id} onClick={() => open(bundle)}><span>{!manager && bundle.accessible === false ? <FiLock /> : <FiLayers />}</span><b>{bundle.title}<small>{bundleSem ? `Semester ${bundleSem} · ` : ""}Year {bundle.academicYear}</small>{!manager && <em className={`bundle-status-badge ${badge.className}`}>{accessLabel}</em>}</b>{manager && <em className={`bundle-status-badge ${badge.className}`}>{badge.label}</em>}</button>;
      })}</aside>}

      <section className={`bundle-content ${bundleLoading ? "is-loading" : ""}`} aria-busy={bundleLoading}>
        {!manager && selectedBundle?.accessible === false ? <PaymentLockedBundle bundle={selectedBundle} busy={joining.has(selectedBundle.id)} onSubscribe={() => void enroll(selectedBundle)} /> : selected ? <>
          {!manager ? <header className="student-bundle-heading">
            <div className="student-bundle-meta">
              <span>{ar ? "الفصل الدراسي" : "Semester"} {resolveBundleSemester(selected.bundle)}</span>
              <span>{selected.bundle.isFree ? (ar ? "مجاني" : "Free") : `${selected.bundle.priceCurrency} ${Number(selected.bundle.priceAmount || 0).toFixed(2)}`}</span>
              <span>{selected.bundle.read_only ? <FiLock /> : <FiCheckCircle />}{selected.bundle.read_only ? (ar ? "للقراءة فقط" : "Read-only") : (ar ? "متاح" : "Active access")}</span>
            </div>
            <div className="student-bundle-identity"><TeachingIdentity name={selected.bundle.title} /><h2>{selected.bundle.title}</h2></div>
            {selected.bundle.description && <p>{selected.bundle.description}</p>}
          </header> : <div className="bundle-hero"><div><small>{resolveBundleSemester(selected.bundle) ? `SEMESTER ${resolveBundleSemester(selected.bundle)} · ` : ""}ACADEMIC YEAR {selected.bundle.academicYear} · {selected.bundle.isFree ? "FREE" : `${selected.bundle.priceCurrency} ${Number(selected.bundle.priceAmount || 0).toFixed(2)}`}</small><h1>{selected.bundle.title}</h1><p>{selected.bundle.description || "No description has been added yet."}</p></div><span className={selected.bundle.read_only ? "expired" : "active"}>{selected.bundle.read_only ? <><FiLock /> Read-only</> : <><FiCheckCircle /> Active access</>}</span></div>}
          {manager && <BundleManagementPanel bundleId={selected.bundle.id} onChanged={async () => { await load(); await refreshSelectedContent(selected.bundle.id); }} onDeleted={async () => { setSelected(null); setSelectedBundle(null); setUrl(null, "overview"); await load(); }} />}
          {selected.bundle.read_only && <section className="bundle-read-only-reason"><FiLock /><div><b>Browsing remains available</b><p>This enrollment is read-only. You can inspect curriculum and resources, but actions that submit or modify learning work are disabled by the server.</p></div></section>}
          {!manager ? <nav aria-label={ar ? "أقسام الحزمة" : "Bundle sections"} className={tab === "overview" ? "bundle-section-grid" : "bundle-section-nav"}>
            {tab !== "overview" && <button type="button" onClick={() => changeTab("overview")}>{ar ? "نظرة عامة" : "Overview"}</button>}
            {sections.map(({ key, label, detail, singular, icon: Icon }) => <button type="button" key={key} data-section={key} aria-current={tab === key ? "page" : undefined} onClick={() => changeTab(key)}>
              {tab === "overview" && <Icon className="study-symbol" aria-hidden="true" />}
              <strong>{label}</strong>
              {tab === "overview" && <span>{tabCounts?.[key]} {tabCounts?.[key] === 1 ? singular : detail}</span>}
            </button>)}
          </nav> : <nav className="bundle-tabs" aria-label="Bundle sections">{tabs.map((value) => {
            const count = tabCounts?.[value];
            return <button key={value} className={tab === value ? "active" : ""} aria-current={tab === value ? "page" : undefined} onClick={() => changeTab(value)}>{value === "questions" ? "Question Bank" : value === "exams" ? "End-of-round & Exams" : value[0].toUpperCase() + value.slice(1)}{count !== null && count !== undefined ? <small>{count}</small> : null}</button>;
          })}</nav>}
          {showFilter && <div className="bundle-content-search"><FiSearch /><input aria-label="Filter courses, weeks, or lectures" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter courses, weeks, or lectures" /></div>}
          {bundleLoading && <div className="bundle-content-overlay"><PageSkeleton variant="cards" label="Loading selected bundle" /></div>}
          <div key={manager ? "manager" : `${selected.bundle.id}-${tab}`} data-section={manager ? undefined : tab} className={manager ? undefined : "bundle-view"}>
          {!manager && tab === "exams" ? <StudentExamCollection content={selected} ar={ar} /> :
            !manager && tab === "overview" ? <div className="bundle-preview-grid">
            {selected.past_exams.length > 0 && <StudentExamCollection content={selected} ar={ar} onViewAll={() => changeTab("exams")} />}
            <section className="student-curriculum-map" aria-label={ar ? "مقررات الحزمة" : "Bundle curriculum map"}>
              <header><div><span className="student-step-label">{ar ? "مسار التعلم" : "YOUR LEARNING PATH"}</span><h3>{ar ? "مقرراتك الدراسية" : "Your curriculum"}</h3><p>{ar ? "المقرر ثم الأسبوع ثم المحاضرة" : "Course → week → lecture. Everything stays connected."}</p></div><button type="button" onClick={() => changeTab("curriculum")}>{ar ? "عرض المنهج" : "View curriculum"} <FiArrowRight /></button></header>
              {scopedCourses.length ? scopedCourses.map(course => <article key={course.id} className="student-course-outline">
                <div className="student-outline-title"><TeachingIdentity name={course.courseName} /><div><small>{course.courseCode}</small><h4>{course.courseName}</h4><span>{course.weeks.length} {ar ? "أسابيع" : course.weeks.length === 1 ? "week" : "weeks"} · {course.weeks.reduce((sum,week)=>sum+week.lectures.length,0)} {ar ? "محاضرات" : course.weeks.reduce((sum,week)=>sum+week.lectures.length,0) === 1 ? "lecture" : "lectures"}</span></div></div>
                <div className="student-outline-weeks">{course.weeks.slice(0,2).map(week => <div key={week.id}><b>{weekHeading(week, " · ", ar ? "الأسبوع" : "Week")}</b>{week.isLocked ? <span><FiLock /> {ar ? "مغلق" : "Locked"}</span> : week.lectures.slice(0,2).map(lecture => lecture.isLocked ? <span key={lecture.id}><FiLock /> {lecture.title}</span> : <Link key={lecture.id} href={guideHref(course,lecture,selected.bundle.id)}><FiBookOpen /><span>{lecture.title}</span><FiArrowRight /></Link>)}</div>)}</div>
                <button type="button" className="student-outline-open" onClick={() => { setQuery(course.courseName); changeTab("curriculum"); }}>{ar ? "فتح المقرر" : "Open course"} <FiArrowRight /></button>
              </article>) : <EmptyState title={ar ? "لا توجد مقررات" : "No curriculum available"} description={ar ? "ستظهر المقررات المنشورة هنا." : "Published courses and lectures will appear here when they are available."} />}
            </section>
          </div> : needle && !visibleCourses.length && (tab==="questions" || tab==="curriculum") ? <div className="bundle-no-results"><p>{ar?"لا توجد نتائج مطابقة":"No courses or lectures match this search."}</p><button className="pp-button secondary" onClick={()=>setQuery("")}>{ar?"مسح البحث":"Clear search"}</button></div> : <BundleWorkspaceTab content={selected} tab={tab} courses={visibleCourses} lectures={lectures.filter(({ course, week, lecture }) => !needle || `${course.courseName} ${week.title || ""} ${lecture.title}`.toLowerCase().includes(needle))} openWeeks={openWeeks} setOpenWeeks={setOpenWeeks} setUrl={setUrl} />}
          </div>
        </> : bundleLoading ? <PageSkeleton variant="cards" label="Loading selected bundle" /> : <EmptyState title="Choose a bundle" description="Select a bundle to open its workspace." />}
      </section>
    </div>}

  </main></ProductShell>;
}

function StudentExamCollection({ content, ar, onViewAll }: {
  content: Content;
  ar: boolean;
  onViewAll?: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [query, setQuery] = useState("");
  const exams = content.past_exams;
  const current = Math.min(index, Math.max(0, exams.length - 1));
  const visible = onViewAll ? exams.slice(current, current + 1)
    : exams.filter((exam) => exam.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));

  return <section className={onViewAll ? "exam-collection exam-preview" : "exam-collection exam-library"}>
    <header>
      <h3>{onViewAll ? (ar ? "الامتحانات" : "Exams") : (ar ? "امتحانات نهاية الدورة والحزمة" : "End-of-round & Bundle Exams")}</h3>
      {onViewAll && <button type="button" onClick={onViewAll}>{ar ? "عرض الكل" : "View all exams"} ({exams.length})</button>}
    </header>
    {!onViewAll && exams.length > 0 && <label className="exam-search"><FiSearch aria-hidden="true" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={ar ? "بحث في الامتحانات" : "Search exams"} placeholder={ar ? "ابحث باسم الامتحان" : "Search by exam title"} /></label>}
    <div className="exam-tiles">
      {visible.map((exam) => <Link className="exam-tile" key={exam.id} href={`/past-exams?bundle=${encodeURIComponent(content.bundle.id)}&test=${encodeURIComponent(exam.id)}`}>
        {!onViewAll && (exam.testType === "CUSTOM" ? exam.durationMinutes ? <FiClock className="study-symbol" aria-hidden="true"/> : <FiBookOpen className="study-symbol" aria-hidden="true"/> : <PiClipboardTextLight className="study-symbol" aria-hidden="true" />)}
        <span className="session-type-label">{exam.testType === "CUSTOM" ? (ar ? "تدريب شخصي" : "Personal practice") : (ar ? "امتحان المقرر" : "Instructor exam")}</span>
        <strong>{exam.title}</strong>
        <small><FiClock aria-hidden="true" />{exam.durationMinutes ? `${exam.testType === "CUSTOM" ? "Timed · " : ""}${exam.durationMinutes} ${ar ? "دقيقة" : "min"}` : (ar ? "بدون مؤقت" : "Tutor · untimed")}</small>
        {exam.createdAt && <time dateTime={exam.createdAt}>{new Date(exam.createdAt).toLocaleDateString(ar ? "ar-EG" : "en-GB", { day: "numeric", month: "short", year: "numeric" })}</time>}
        {onViewAll && <span className="exam-open">{ar ? "فتح الامتحان" : "Open exam"} <FiArrowRight className="bundle-direction" aria-hidden="true" /></span>}
      </Link>)}
    </div>
    {!visible.length && <p role="status">{query ? (ar ? "لا توجد نتائج مطابقة" : "No exams match this search.") : (ar ? "لا توجد امتحانات متاحة" : "No exams available.")}</p>}
    {onViewAll && exams.length > 1 && <footer>
      <span aria-live="polite" aria-atomic="true">{current + 1} / {exams.length}</span>
      <button type="button" aria-label={ar ? "الامتحان السابق" : "Previous exam"} disabled={current === 0} onClick={() => setIndex(current - 1)}><FiChevronLeft className="bundle-direction" /></button>
      <button type="button" aria-label={ar ? "الامتحان التالي" : "Next exam"} disabled={current === exams.length - 1} onClick={() => setIndex(current + 1)}><FiChevronRight className="bundle-direction" /></button>
    </footer>}
  </section>;
}

function BundleQuestionBank({ content, courses }: { content: Content; courses: Course[] }) {
  const { request } = useAuth();
  const { notify, startNavigation } = useUx();
  const router = useRouter();
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [startingMode, setStartingMode] = useState<"TUTOR" | "TIMED" | null>(null);
  const [questionTarget, setQuestionTarget] = useState<"practice" | "final">("practice");

  useEffect(() => {
    setSelectedCourseId("");
    setSelectedIds([]);
    setQuestionTarget("practice");
  }, [content.bundle.id]);

  const [practiceName, setPracticeName] = useState("");
  const [topicQuery, setTopicQuery] = useState("");
  const eligibleTopics = (lecture: Lecture) => (lecture.topics || []).filter(topic => !topic.isLocked && topic.mcq_count > 0);
  const selectionIds = (lecture: Lecture) => lecture.isLocked ? [] : eligibleTopics(lecture).length ? eligibleTopics(lecture).map(topic => topic.id) : lecture.mcq_count > 0 && !(lecture.topics || []).length ? [lecture.id] : [];
  const selectedLectures = content.courses.flatMap(course => course.weeks.filter(week => !week.isLocked).flatMap(week => week.lectures)).filter(lecture => selectionIds(lecture).some(id => selectedIds.includes(id)));
  const coursePool = (course: Course) => course.weeks.filter(week => !week.isLocked).flatMap(week => week.lectures).filter(lecture => !lecture.isLocked).reduce((sum, lecture) => sum + (selectedIds.includes(lecture.id) ? Number(lecture.mcq_count || 0) : eligibleTopics(lecture).filter(topic => selectedIds.includes(topic.id)).reduce((count, topic) => count + Number(topic.mcq_count || 0), 0)), 0);
  const selectedCourses = content.courses.filter(course => coursePool(course) > 0);
  const pool = content.courses.reduce((sum, course) => sum + coursePool(course), 0);
  const required = questionTarget === "final" ? 200 : Math.min(pool, 200);
  const completeCourses = selectedCourses.filter(course=>coursePool(course)>=40).length;
  const guidance = content.bundle.read_only ? "This bundle is read-only." : questionTarget==="practice"
    ? pool ? `${required} MCQs · ${selectedCourses[0]?.courseName}. Choosing another course replaces this selection.` : "Open a week and choose a lecture or individual topics."
    : selectedCourses.length>5 ? "Remove extra courses until five remain." : `${completeCourses} of 5 courses ready · Choose at least 40 MCQs in each course.`;
  const ready = required > 0 && pool >= required && (questionTarget !== "final" || selectedCourses.length === 5 && selectedCourses.every(course => coursePool(course) >= 40)) && !content.bundle.read_only;
  const suggestedName = `${selectedLectures.length === 1 ? selectedLectures[0].title : selectedCourses.map(course => course.courseName).join(" + ") || "My practice"} · ${questionTarget === "final" ? "Final" : "Practice"}`;

  function toggleLecture(course: Course, lecture: Lecture) {
    const ids = selectionIds(lecture);
    if (questionTarget === "practice" && selectedCourseId && selectedCourseId !== course.id) {
      setSelectedCourseId(course.id);
      setSelectedIds(ids);
      return;
    }
    setSelectedCourseId(course.id);
    setSelectedIds((current) => ids.every((id) => current.includes(id))
      ? current.filter((id) => !ids.includes(id))
      : [...new Set([...current, ...ids])]);
  }

  function toggleTopic(course: Course, topicId: string) {
    setSelectedCourseId(course.id);
    setSelectedIds((current) => {
      const scoped = questionTarget === "practice" && selectedCourseId && selectedCourseId !== course.id ? [] : current;
      return scoped.includes(topicId) ? scoped.filter((id) => id !== topicId) : [...scoped, topicId];
    });
  }

  function toggleWeek(course: Course, week: Week) {
    const eligible = week.isLocked ? [] : week.lectures.flatMap(selectionIds);
    if (questionTarget === "practice" && selectedCourseId && selectedCourseId !== course.id) {
      setSelectedCourseId(course.id);
      setSelectedIds(eligible);
      return;
    }
    setSelectedCourseId(course.id);
    setSelectedIds((current) => eligible.every((id) => current.includes(id))
      ? current.filter((id) => !eligible.includes(id))
      : [...new Set([...current, ...eligible])]);
  }

  async function start(mode: "TUTOR" | "TIMED") {
    if (!ready || startingMode) return;
    setStartingMode(mode);
    try {
      const generated = await request<{ test: { id: string }; attempt: { id: string } }>("/tests/practice/generate", {
        method: "POST",
        body: {
          bundle_id: content.bundle.id,
          lecture_ids: selectedLectures.map((lecture) => lecture.id),
          topic_ids: selectedIds.filter(id => selectedLectures.some(lecture => (lecture.topics || []).some(topic => topic.id === id))).length ? selectedIds.filter(id => selectedLectures.some(lecture => (lecture.topics || []).some(topic => topic.id === id))) : undefined,
          title: (practiceName.trim() || suggestedName).slice(0, 160),
          question_count: required,
          test_mode: mode,
          ...(mode === "TIMED" ? { duration_minutes: Math.ceil(required * 1.5) } : {}),
        },
      });
      const attemptId = generated?.attempt?.id;
      const testId = generated?.test?.id;
      if (!attemptId || !testId) throw new Error("Quiz was generated without a valid session reference");
      const href = `/mock-exam/session?attempt=${encodeURIComponent(attemptId)}&test=${encodeURIComponent(testId)}&mode=${mode}&source=question-bank&bundle=${encodeURIComponent(content.bundle.id)}&lectures=${encodeURIComponent(selectedLectures.map((lecture) => lecture.id).join(","))}`;
      try {
        sessionStorage.setItem("mdp:active-assessment-session", JSON.stringify({ attemptId, testId, source: "question-bank" }));
      } catch { /* best-effort session recovery */ }
      startNavigation();
      router.push(href);
    } catch (cause) {
      notify({
        title: "Could not build quiz",
        description: cause instanceof Error ? cause.message : undefined,
        tone: "error",
      });
      setStartingMode(null);
    }
  }

  if (!courses.length) return <div className="bundle-no-results"><EmptyState title="No courses available for practice" description="If you expected questions in this bundle, contact support to check your access." /><Link className="pp-button secondary" href="/support">Contact support</Link></div>;

  return <section className="bundle-question-builder">
    <Panel title={questionTarget === "final" ? "Build a final exam" : "Create your MCQ practice"}>
      <div className="question-count-selector" role="group" aria-label="Practice type">
        <button type="button" aria-pressed={questionTarget === "practice"} className={questionTarget === "practice" ? "active" : ""} onClick={() => { setQuestionTarget("practice"); setSelectedCourseId(""); setSelectedIds([]); }}>Focused practice <small>Choose from one course</small></button>
        <button type="button" aria-pressed={questionTarget === "final"} className={questionTarget === "final" ? "active" : ""} onClick={() => { setQuestionTarget("final"); setSelectedCourseId(""); setSelectedIds([]); }}>Semester final <small>40 questions × 5 courses</small></button>
      </div>
      <div className="practice-builder-steps"><b>1 · Choose your content</b><span>2 · Name your practice</span><span>3 · Start in Tutor or Timed</span></div>
      <label className="practice-content-search"><FiSearch aria-hidden="true"/><span className="sr-only">Find a week, lecture or topic</span><input placeholder="Find a week, lecture or topic" value={topicQuery} onChange={event => setTopicQuery(event.target.value)} /></label>
      <div className="bundle-selection-status" role="status"><span>{guidance}</span>
        {ready&&<a href="#bundle-setup">Review &amp; start</a>}
        {pool>0&&<button type="button" onClick={()=>{setSelectedCourseId("");setSelectedIds([])}}>Clear selection</button>}
      </div>
      <div className="question-curriculum">
        {courses.map(course => <section className="question-course" key={course.id}>
          <header className="practice-course-heading"><TeachingIdentity name={course.courseName} compact/><h3>{course.courseName}</h3>{questionTarget==="final"&&<small>{Math.min(coursePool(course),40)} / 40 MCQs</small>}</header>
          {course.weeks.filter(week => !topicQuery || `${week.title} ${weekLabel(week)} ${week.lectures.map(lecture => `${lecture.title} ${(lecture.topics || []).map(topic => topic.topicName).join(" ")}`).join(" ")}`.toLowerCase().includes(topicQuery.toLowerCase())).map(week => {
            const ids = week.isLocked ? [] : week.lectures.flatMap(selectionIds);
            const selectedCount = ids.filter(id => selectedIds.includes(id)).length;
            const count = week.isLocked ? 0 : week.lectures.filter(lecture => !lecture.isLocked).reduce((sum, lecture) => sum + Number(lecture.mcq_count || 0), 0);
            return <details className="practice-week-card" key={week.id} open={topicQuery ? true : undefined}>
              <summary><span className="practice-week-number">{week.weekNumber}</span><span><b>{week.title || `Week ${week.weekNumber}`}</b><small>{weekSubtitle(week) || !week.title ? `${weekLabel(week)} · ` : ""}{week.isLocked ? "Locked" : `${count} MCQs · ${week.lectures.length} lectures`}</small></span>{selectedCount > 0 && <em>{selectedCount} selected</em>}<FiChevronDown/></summary>
              <div className="practice-week-content"><label className="practice-select-week"><input type="checkbox" checked={ids.length > 0 && selectedCount === ids.length} disabled={!ids.length} onChange={() => toggleWeek(course, week)}/>Select available questions in {weekLabel(week)}</label>
                {week.lectures.map(lecture => {
                  const lectureIds = selectionIds(lecture);
                  const checked = lectureIds.length > 0 && lectureIds.every(id => selectedIds.includes(id));
                  return <div className="question-lecture-topics" key={lecture.id}><label className={checked ? "checked" : ""}><input type="checkbox" checked={checked} disabled={week.isLocked || !lectureIds.length} onChange={() => toggleLecture(course, lecture)}/><FiBookOpen/><span><b>{lecture.title}</b><small>{lecture.isLocked ? "Locked" : `${lecture.mcq_count || 0} MCQs`}</small></span></label>
                    <details className="practice-topic-disclosure"><summary>Choose individual topics</summary><div className="question-topic-options">{(lecture.topics || []).map(topic => <label key={topic.id}><input type="checkbox" checked={selectedIds.includes(topic.id)} disabled={week.isLocked || lecture.isLocked || topic.isLocked || topic.mcq_count <= 0} onChange={() => toggleTopic(course, topic.id)}/><span><b>{topic.topicName}</b><small>{topic.isLocked ? "Locked" : topic.mcq_count > 0 ? `${topic.mcq_count} MCQs` : "No questions yet"}</small></span></label>)}</div></details>
                  </div>;
                })}
              </div>
            </details>;
          })}
        </section>)}
      </div>
      <details className="practice-bank-links" open={undefined}><summary>Browse lecture question banks</summary><div className="question-bank-lecture-links" aria-label="Question bank lectures">{courses.flatMap(course => course.weeks.filter(week => !week.isLocked).flatMap(week => week.lectures.filter(lecture => !lecture.isLocked && Number(lecture.mcq_count ?? lecture.question_count ?? 0) > 0).map(lecture => <Link key={lecture.id} href={`/learn?course=${encodeURIComponent(course.id)}&lecture=${encodeURIComponent(lecture.id)}`}>{lecture.title}<FiArrowRight/></Link>)))}</div></details>
      <div id="bundle-setup" tabIndex={-1}><PracticeNameField value={practiceName} onChange={setPracticeName} suggestion={suggestedName}/></div>
      <div className={`question-quiz-launch ${ready ? "ready" : ""}`}>
        <div>
          <b>{ready ? `Your ${required}-question ${questionTarget === "final" ? "final" : "practice quiz"} is ready` : guidance}</b>
          <small>Tutor explains each answer. Timed shows results after submission.</small>
        </div>
        <span>
          <button className="pp-button secondary" type="button" disabled={!ready || Boolean(startingMode)} onClick={() => void start("TUTOR")}><FiPlayCircle />{startingMode === "TUTOR" ? "Building…" : "Start Tutor"}</button>
          <button className="pp-button" type="button" disabled={!ready || Boolean(startingMode)} onClick={() => void start("TIMED")}><FiClock />{startingMode === "TIMED" ? "Building…" : required ? `Start Timed · ${Math.ceil(required * 1.5)} min` : "Start Timed"}</button>
        </span>
      </div>
    </Panel>
  </section>;
}

function PaymentLockedBundle({ bundle, busy, onSubscribe }: {
  bundle: Bundle;
  busy: boolean;
  onSubscribe: () => void;
}) {
  const { user } = useAuth();
  const { translate, locale } = useLocale();

  const isPending = bundle.access_status === "PENDING_PAYMENT";
  const price = bundle.isFree
    ? (locale === "ar" ? "مجاني" : "free")
    : `${bundle.priceCurrency} ${Number(bundle.priceAmount || 0).toFixed(2)}`;

  const studentName = (user?.full_name || user?.fullName || "").trim();
  const studentEmail = (user?.email || "").trim();

  const messageEn = `Hello, I would like to confirm my payment for the bundle "${bundle.title}" (${price}).` +
    (studentName ? `\nStudent: ${studentName}` : "") +
    (studentEmail ? `\nEmail: ${studentEmail}` : "");

  const messageAr = `مرحبًا، أود تأكيد الدفع لحزمة "${bundle.title}" (${price}).` +
    (studentName ? `\nالطالب: ${studentName}` : "") +
    (studentEmail ? `\nالبريد الإلكتروني: ${studentEmail}` : "");

  const waMessage = locale === "ar" ? messageAr : messageEn;
  const primaryWaUrl = `https://wa.me/201015433123?text=${encodeURIComponent(waMessage)}`;
  const alternativeWaUrl = `https://wa.me/201090725600?text=${encodeURIComponent(waMessage)}`;

  if (isPending) {
    return (
      <Panel title={translate("Payment required")}>
        <p>Bundle content is locked until payment is confirmed.</p>
        <div className="bundle-read-only-reason" style={{ flexDirection: "column", gap: "16px", padding: "18px" }}>
          <div style={{ display: "flex", gap: "12px", alignItems: "flex-start", width: "100%" }}>
            <FiClock style={{ fontSize: "24px", color: "var(--warning, #c58b2a)", flexShrink: 0, marginTop: "2px" }} />
            <div style={{ display: "grid", gap: "6px" }}>
              <b style={{ fontSize: "16px" }}>
                {translate("Your enrollment request has been registered. Access will be unlocked once payment is confirmed.")}
              </b>
              <p style={{ margin: 0, color: "var(--text-muted, var(--muted))", fontSize: "13px", lineHeight: 1.5 }}>
                {translate("Quote these details when confirming payment:")}
              </p>
            </div>
          </div>

          <div
            style={{
              width: "100%",
              padding: "12px 14px",
              borderRadius: "10px",
              background: "var(--surface-soft, var(--soft))",
              border: "1px solid var(--border, var(--line))",
              display: "grid",
              gap: "6px",
              fontSize: "13px",
            }}
          >
            <div><strong>{translate("Bundle")}:</strong> {bundle.title}</div>
            <div><strong>{translate("Price")}:</strong> {price}</div>
            {studentName ? <div><strong>{translate("Student")}:</strong> {studentName}</div> : null}
            {studentEmail ? <div><strong>{translate("Email")}:</strong> {studentEmail}</div> : null}
          </div>

          <div style={{ width: "100%", display: "grid", gap: "12px", marginTop: "4px" }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                padding: "12px 14px",
                borderRadius: "10px",
                background: "var(--surface, var(--card))",
                border: "1px solid var(--border, var(--line))",
              }}
            >
              <div>
                <small style={{ color: "var(--accent)", fontWeight: 700, display: "block", fontSize: "11px" }}>
                  {translate("Primary Contact (Main)")}
                </small>
                <span dir="ltr" style={{ fontWeight: 800, fontSize: "15px", letterSpacing: "0.02em" }}>
                  +20 10 1543 3123
                </span>
              </div>
              <a
                className="pp-button"
                href={primaryWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                <FiMessageCircle /> {translate("Contact via WhatsApp")}
              </a>
            </div>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                padding: "12px 14px",
                borderRadius: "10px",
                background: "var(--surface, var(--card))",
                border: "1px solid var(--border, var(--line))",
              }}
            >
              <div>
                <small style={{ color: "var(--text-muted, var(--muted))", fontWeight: 600, display: "block", fontSize: "11px" }}>
                  {translate("Alternative Contact")}
                </small>
                <span dir="ltr" style={{ fontWeight: 800, fontSize: "15px", letterSpacing: "0.02em" }}>
                  +20 10 9072 5600
                </span>
              </div>
              <a
                className="pp-button secondary"
                href={alternativeWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                <FiMessageCircle /> {translate("Contact via WhatsApp")}
              </a>
            </div>
          </div>
        </div>
      </Panel>
    );
  }

  return (
    <Panel title={translate("Bundle locked")}>
      <div className="bundle-read-only-reason">
        <FiLock />
        <div>
          <b>{translate("This bundle is locked until you subscribe in it")}</b>
          <p>{translate("Subscribe to unlock its curriculum, question bank, assessments, flashcards, and resources.")}</p>
          <button className="pp-button" type="button" disabled={busy} onClick={onSubscribe}>
            {busy ? translate("Subscribing…") : `${translate("Subscribe for")} ${price}`}
          </button>
        </div>
      </div>
    </Panel>
  );
}

function BundleWorkspaceTab({ content, tab, courses, lectures, openWeeks, setOpenWeeks, setUrl }: {
  content: Content;
  tab: Tab;
  courses: Course[];
  lectures: Array<{ course: Course; week: Week; lecture: Lecture }>;
  openWeeks: Set<string>;
  setOpenWeeks: React.Dispatch<React.SetStateAction<Set<string>>>;
  setUrl: (bundleId: string | null, tab: Tab, week?: string | null, replace?: boolean) => void;
}) {
  if (tab === "overview") return <><Panel title="End-of-round & Bundle Exams"><button className="pp-button" type="button" onClick={() => setUrl(content.bundle.id, "exams")}>Open bundle exams · {content.past_exams.length}</button></Panel><section className="bundle-summary-grid">{Object.entries(content.totals).map(([label, value]) => <Panel key={label}><b>{value}</b><small>{label.replaceAll("_", " ")}</small></Panel>)}</section><Panel title="Continue your curriculum">{lectures.slice(0, 5).map(({ course, week, lecture }) => <Link className="bundle-row" key={lecture.id} href={guideHref(course, lecture, content.bundle.id)}><FiBookOpen /><span><b>{lecture.title}</b><small>{weekLabel(week)} · {lecture.question_count} questions · {lecture.flashcard_deck_count} decks</small></span></Link>)}</Panel></>;

  if (tab === "curriculum" && !courses.length) return <EmptyState title="No courses in this semester" description="This bundle does not currently contain courses for the selected semester." />;

  if (tab === "curriculum") return <section className="bundle-accordion-stack"><div className="bundle-expand-actions"><Link className="pp-button secondary" href={`/rounds?bundle=${encodeURIComponent(content.bundle.id)}`}>Select topics for practice</Link>{courses.filter((course) => course.weeks.some((week) => week.lectures.some((lecture) => Number(lecture.mcq_count ?? lecture.question_count ?? 0) > 0))).map((course) => <Link className="pp-button secondary" key={course.id} href={`/rounds?bundle=${encodeURIComponent(content.bundle.id)}&course=${encodeURIComponent(course.id)}`}>Select lectures for quiz</Link>)}<button type="button" onClick={() => setOpenWeeks(new Set(courses.flatMap((course) => course.weeks.map((week) => week.id))))}>Expand all</button><button type="button" onClick={() => setOpenWeeks(new Set())}>Collapse all</button></div>{courses.map((course) => <Panel key={course.id} title={`${course.courseCode} · ${course.courseName}`} className="bundle-course"><div className="student-outline-title"><TeachingIdentity name={course.courseName} compact /><p>{course.weeks.length} weeks · {course.weeks.reduce((sum, week) => sum + week.lectures.length, 0)} lectures</p></div>{[...course.weeks.map((week) => ({ week, number: week.weekNumber, label: weekLabel(week) })), ...(course.locked_weeks || []).map((locked) => ({ week: null, number: locked.week_number, label: weekLabel({ ...locked, weekNumber: locked.week_number }) }))].sort((a, b) => a.number - b.number).map(({ week, number, label }) => {
    if (!week) return <section className="advanced-bundle-week locked" key={`locked-${number}`} aria-label={`${label} locked`}><div className="locked-week-label"><span><b>{label}</b><small>Content locked</small></span><FiLock aria-hidden="true" /></div></section>;
    const questions = week.lectures.reduce((sum, lecture) => sum + lecture.question_count, 0);
    const decks = week.lectures.reduce((sum, lecture) => sum + lecture.flashcard_deck_count, 0);
    const resources = week.lectures.reduce((sum, lecture) => sum + lecture.resource_count, 0);
    const open = openWeeks.has(week.id);
    return <section className={`advanced-bundle-week ${open ? "open" : ""}`} key={week.id}><button type="button" aria-expanded={open} onClick={() => {
      setOpenWeeks((current) => {
        const next = new Set(current);
        if (next.has(week.id)) next.delete(week.id);
        else next.add(week.id);
        return next;
      });
      setUrl(content.bundle.id, "curriculum", weekRouteKey(week), true);
    }}><span><b>{week.title ? weekHeading(week, ": ") : `${weekLabel(week)}: Untitled week`}</b><small>{questions} questions · {decks} decks · {resources} resources</small></span><small>{week.lectures.length} lectures</small><FiChevronDown /></button>{open && <div>{week.lectures.map((lecture) => <Link href={guideHref(course, lecture, content.bundle.id)} key={lecture.id}><FiBookOpen /><span><b>{lecture.lectureNumber}. {lecture.title}</b><small>{lecture.question_count} questions · {lecture.flashcard_deck_count} decks · {lecture.resource_count} resources</small></span></Link>)}</div>}</section>;
  })}</Panel>)}</section>;

  if (tab === "questions") return <><h2>Bundle Question Bank</h2><BundleQuestionBank content={content} courses={courses} /></>;

  if (tab === "exams") return <Panel title="End-of-round & Bundle Exams">{content.past_exams.length ? content.past_exams.map((exam) => <Link className="bundle-row" href={`/past-exams?bundle=${encodeURIComponent(content.bundle.id)}&test=${encodeURIComponent(exam.id)}`} key={exam.id}><FiClock /><span><b>{exam.title}</b><small>{exam.durationMinutes ? `${exam.durationMinutes} minute instructor timer · choose Tutor or Timed` : "Tutor mode available · no timed duration configured"}</small></span><strong>Open →</strong></Link>) : <EmptyState title="No exams assigned" description="The instructor must publish and attach the end-of-round exam to this bundle before it appears here." />}</Panel>;

  if (tab === "flashcards") { const available = lectures.filter((item) => item.lecture.flashcard_deck_count); return <Panel title="Bundle Flashcards">{available.length ? available.map(({ course, week, lecture }) => <Link className="bundle-row" href={`/flashcards?bundle=${encodeURIComponent(content.bundle.id)}&course=${encodeURIComponent(course.id)}&lecture=${encodeURIComponent(lecture.id)}`} key={lecture.id}><FiLayers /><span><b>{lecture.title}</b><small>{weekLabel(week)} · open your enrolled review queue</small></span><strong>{lecture.flashcard_deck_count} decks</strong></Link>) : <EmptyState title="No published flashcards in this bundle" description="The curriculum is connected, but no published flashcard deck is currently available in its courses." />}</Panel>; }

  return <Panel title="Bundle Resources">{!lectures.some(({ lecture }) => lecture.resource_count > 0) && <p>No resources to display for the current selection.</p>}{lectures.filter((item) => item.lecture.resource_count).map(({ course, week, lecture }) => <Link className="bundle-row" href={guideHref(course, lecture, content.bundle.id)} key={lecture.id}><FiBookOpen /><span><b>{lecture.title}</b><small>{weekLabel(week)} · {course.courseName}</small></span><strong>{lecture.resource_count} files</strong></Link>)}</Panel>;
}
