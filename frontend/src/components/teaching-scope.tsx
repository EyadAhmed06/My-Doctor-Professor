"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import {
  FiBookOpen, FiBox, FiCalendar, FiCheckSquare, FiClipboard, FiEdit3,
  FiFileText, FiGrid, FiLayers, FiMonitor, FiTarget,
} from "react-icons/fi";
import { useAuth } from "./auth-provider";

export const teachingDestinations = [
  { key: "workspace", label: "Workspace", href: "/instructor", Icon: FiGrid },
  { key: "curriculum", label: "Curriculum", href: "/instructor/courses", Icon: FiBookOpen },
  { key: "questions", label: "MCQs & essays", href: "/instructor/questions", Icon: FiCheckSquare },
  { key: "cases", label: "Essay cases", href: "/instructor/essay-cases", Icon: FiEdit3 },
  { key: "flashcards", label: "Flashcards", href: "/instructor/flashcards", Icon: FiLayers },
  { key: "resources", label: "Resources", href: "/resources/upload", Icon: FiFileText },
  { key: "assessments", label: "Assessments", href: "/instructor/assessments", Icon: FiClipboard },
  { key: "bundles", label: "Bundles", href: "/bundles", Icon: FiBox },
] as const;

export const teachingIdentities = {
  semester: FiCalendar, course: FiBookOpen, week: FiCalendar, lecture: FiMonitor, topic: FiTarget,
};
export type TeachingScope = {
  bundle_id: string; semester_id: string; course_id: string;
  week_id: string; lecture_id: string; topic_id: string;
};
export const emptyTeachingScope: TeachingScope = {
  bundle_id: "", semester_id: "", course_id: "", week_id: "", lecture_id: "", topic_id: "",
};
export type TeachingTopic = { id: string; topicName: string; description?: string | null; isLocked?: boolean };
export type TeachingResource = { id: string; resourceName: string; resourceType: string; originalFilename?: string | null };
export type TeachingLecture = {
  id: string; title: string; description?: string | null; lectureNumber: number;
  isPublished?: boolean; isLocked?: boolean; estimatedDurationMinutes?: number | null;
  topics?: TeachingTopic[]; resources?: TeachingResource[];
};
export type TeachingWeek = {
  id: string; weekNumber: number; showNumber?: boolean; title?: string | null; description?: string | null;
  isLocked?: boolean; lectures?: TeachingLecture[];
};
export type TeachingCourse = {
  id: string; courseName: string; courseCode: string; semesterId?: string;
  description?: string | null; semester?: { id?: string; semesterNumber: number }; weeks?: TeachingWeek[];
};
export type TeachingSemester = { id: string; semesterNumber: number; title?: string | null; description?: string | null };

export function scopedTeachingHref(href: string, scope: Partial<TeachingScope>) {
  const [pathname, search = ""] = href.split("?");
  const query = new URLSearchParams(search);
  query.set("teaching_context", "1");
  for (const key of Object.keys(emptyTeachingScope) as Array<keyof TeachingScope>) {
    if (scope[key]) query.set(key, scope[key] as string);
    else query.delete(key);
  }
  if (pathname === "/bundles") {
    if (scope.bundle_id) query.set("bundle", scope.bundle_id);
    else query.delete("bundle");
  }
  return query.size ? `${pathname}?${query}` : pathname;
}

export function mergeTeachingScope(current: TeachingScope, patch: Partial<TeachingScope>): TeachingScope {
  let next = { ...current };
  const levels: Array<keyof TeachingScope> = ["bundle_id", "semester_id", "course_id", "week_id", "lecture_id", "topic_id"];
  for (let index = 0; index < levels.length; index++) {
    const key = levels[index];
    if (key in patch && patch[key] !== current[key]) {
      for (const child of levels.slice(index + 1)) next[child] = "";
      break;
    }
  }
  next = { ...next, ...patch };
  return next;
}

type ScopeContext = {
  scope: TeachingScope; ready: boolean; courses: TeachingCourse[]; semesters: TeachingSemester[];
  course: TeachingCourse | null; loading: boolean; error: string | null;
  updateScope: (patch: Partial<TeachingScope>) => void;
  refresh: () => void;
};
const Context = createContext<ScopeContext | null>(null);

export function InstructorTeachingProvider({ children }: { children: React.ReactNode }) {
  const { user, request } = useAuth();
  const pathname = usePathname();
  const instructor = user?.role === "INSTRUCTOR";
  const owner = instructor ? user.id : "";
  const [selection, setSelection] = useState({ owner: "", scope: emptyTeachingScope });
  const [readyOwner, setReadyOwner] = useState("");
  const [directory, setDirectory] = useState<{ owner: string; courses: TeachingCourse[]; semesters: TeachingSemester[] }>({ owner: "", courses: [], semesters: [] });
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const courses = useMemo(() => directory.owner === owner ? directory.courses : [], [directory, owner]);
  const semesters = useMemo(() => directory.owner === owner ? directory.semesters : [], [directory, owner]);
  const [detail, setDetail] = useState<{ owner: string; course: TeachingCourse } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const scope = selection.owner === owner ? selection.scope : emptyTeachingScope;
  const ready = Boolean(owner && readyOwner === owner);
  const course = detail?.owner === owner && detail.course.id === scope.course_id ? detail.course : null;

  useEffect(() => {
    if (!owner) return;
    function restore() {
      const params = new URLSearchParams(window.location.search);
      let value = emptyTeachingScope;
      try { value = { ...emptyTeachingScope, ...JSON.parse(sessionStorage.getItem(`mdp:teaching:${owner}`) || "{}") }; } catch { /* Session storage is optional. */ }
      if (Object.keys(emptyTeachingScope).some(key => params.has(key)) || params.has("bundle") || params.has("teaching_context")) {
        value = { ...emptyTeachingScope };
        for (const key of Object.keys(value) as Array<keyof TeachingScope>) value[key] = params.get(key) || "";
        value.bundle_id ||= params.get("bundle") || "";
      }
      try { sessionStorage.setItem(`mdp:teaching:${owner}`, JSON.stringify(value)); } catch { /* Storage is optional. */ }
      window.history.replaceState(window.history.state, "", scopedTeachingHref(window.location.pathname + window.location.search, value));
      setSelection({ owner, scope: value });
      setReadyOwner(owner);
    }
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [owner, pathname]);

  const updateScope = useCallback((patch: Partial<TeachingScope>) => {
    if (!owner) return;
    const next = mergeTeachingScope(scope, patch);
    setSelection({ owner, scope: next });
    try { sessionStorage.setItem(`mdp:teaching:${owner}`, JSON.stringify(next)); } catch { /* Navigation still works without storage. */ }
    const href = scopedTeachingHref(window.location.pathname + window.location.search, next);
    if (href !== window.location.pathname + window.location.search) {
      window.history.pushState(window.history.state, "", href);
      window.dispatchEvent(new Event("mdp:continuity-changed"));
    }
  }, [owner, scope]);

  useEffect(() => {
    if (!owner || !ready) return;
    let active = true;
    setError(null);
    setDirectoryLoading(true);
    async function load() {
      try {
        const [courseResult, semesterResult] = await Promise.allSettled([
          request<{ data: TeachingCourse[]; total_pages?: number }>("/academic/courses?limit=100"),
          request<TeachingSemester[]>("/academic/semesters"),
        ]);
        if (courseResult.status === "rejected") throw courseResult.reason;
        const first = courseResult.value;
        if (!Array.isArray(first.data)) throw new Error("Unable to read the teaching directory. Please retry.");
        // Course retrieval remains usable if the independent semester directory is unavailable.
        const terms = semesterResult.status === "fulfilled" && Array.isArray(semesterResult.value) ? semesterResult.value : [];
        const rows = [...first.data];
        for (let page = 2; page <= (first.total_pages || 1); page++) {
          const next = await request<{ data: TeachingCourse[] }>(`/academic/courses?limit=100&page=${page}`);
          rows.push(...next.data);
        }
        if (active) setDirectory({ owner, courses: rows, semesters: terms });
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load teaching context.");
      } finally { if (active) setDirectoryLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [owner, ready, request, revision]);

  useEffect(() => {
    if (!owner || !ready || !scope.course_id) return;
    let active = true;
    setLoading(true);
    setError(null);
    void request<TeachingCourse>(`/academic/courses/${scope.course_id}`)
      .then(value => { if (active) setDetail({ owner, course: value }); })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "Unable to load this course."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [owner, ready, scope.course_id, request, revision]);

  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const value = useMemo(() => ({
    scope, ready, courses: owner ? courses : [], semesters: owner ? semesters : [],
    course, loading: loading || directoryLoading, error, updateScope, refresh,
  }), [scope, ready, courses, semesters, owner, course, loading, directoryLoading, error, updateScope, refresh]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useTeachingScope() {
  const value = useContext(Context);
  if (!value) throw new Error("Teaching scope requires InstructorTeachingProvider");
  return value;
}
