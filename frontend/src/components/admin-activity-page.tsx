"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { FiChevronDown, FiDownload } from "react-icons/fi";
import { apiBaseUrl } from "@/lib/api";
import { useAuth } from "./auth-provider";
import { AdminError, initialsOf, useAdminData, useAdminText } from "./admin-ui";
import { PageSkeleton } from "./async-state";
import { ProductShell } from "./product-shell";
import { useUx } from "./ux-provider";

type Entry = {
  id: string; action: string; description: string | null;
  entity_name?: string | null; ip_address?: string | null; ipAddress?: string | null; created_at?: string; createdAt?: string;
  user?: { id?: string; fullName?: string; full_name?: string; email?: string } | null;
};
type EntryPage = { data: Entry[]; total: number; total_pages: number };
type Phrase = [en: string, ar: string];

const byAction: Record<string, Phrase> = {
  LOGIN: ["signed in", "سجّل دخول"],
  LOGOUT: ["signed out", "سجّل خروج"],
  PASSWORD_RESET_REQUEST: ["asked for a password reset", "طلب تغيير الباسورد"],
  PASSWORD_CHANGED: ["changed the password", "غيّر الباسورد"],
  START_TEST: ["started a practice", "بدأ تدريب"],
  SUBMIT_TEST: ["finished a practice", "خلّص تدريب"],
  AUTO_SUBMIT_TEST: ["ran out of time in a practice", "وقته خلص في تدريب"],
  BOOKMARK_QUESTION: ["saved a question", "حفظ سؤال"],
  REMOVE_BOOKMARK: ["removed a saved question", "شال سؤال محفوظ"],
  REVIEW_FLASHCARDS: ["reviewed a flashcard", "راجع فلاش كارد"],
  EXPORT_DATA: ["downloaded the activity log", "نزّل سجل النشاط"],
  VIEW_REPORTS: ["opened the activity log", "فتح سجل النشاط"],
};
// First match wins, so the more specific paths come first.
const byPath: Array<[RegExp, Phrase]> = [
  [/^POST .*\/device-requests\/[^/]+\/approve/, ["allowed a new device", "سمح بجهاز جديد"]],
  [/^POST .*\/device-requests\/[^/]+\/reject/, ["refused a new device", "رفض جهاز جديد"]],
  [/^POST .*\/admin\/users\/[^/]+\/reset-password/, ["sent a password reset", "بعت تغيير باسورد"]],
  [/^PATCH .*\/admin\/users\/[^/]+\/status/, ["changed an account's status", "غيّر حالة حساب"]],
  [/^DELETE .*\/admin\/users\/[^/]+\/sessions/, ["signed someone out", "خرّج حساب من جهاز"]],
  [/^DELETE .*\/admin\/users\//, ["deleted an account", "مسح حساب"]],
  [/^POST .*\/admin\/users\/import/, ["imported a list of accounts", "ضاف قايمة حسابات"]],
  [/^POST .*\/admin\/users/, ["created an account", "عمل حساب"]],
  [/^POST .*\/reminder/, ["sent a study reminder", "بعت تذكير بالمذاكرة"]],
  [/^POST .*\/tell-doctor/, ["asked a doctor to check an answer", "طلب من دكتور يراجع إجابة"]],
  [/^POST .*\/auth\/(register|signup)/, ["created their account", "عمل حساب"]],
  [/^POST .*\/auth\/verify/, ["confirmed their email", "أكّد الإيميل"]],
  [/^POST .*\/auth\/google/, ["signed in with Google", "سجّل دخول بجوجل"]],
  [/\/payments\/cancel/, ["cancelled a payment request", "لغى طلب دفع"]],
  [/\/(confirm-payment|payments\/confirm)/, ["confirmed a payment", "أكّد دفع"]],
  [/^POST .*\/enroll/, ["joined a bundle", "اشترك في باقة"]],
  [/^(POST|PUT|PATCH) .*\/answers?/, ["answered a question", "جاوب سؤال"]],
  [/^POST .*\/test-launch/, ["started a practice", "بدأ تدريب"]],
  [/^POST .*\/(feedback|support)[^ ]*\/messages/, ["replied to a message", "رد على رسالة"]],
  [/^POST .*\/(feedback|support)/, ["sent a message", "بعت رسالة"]],
  [/\/(feedback|support)/, ["updated a message", "عدّل رسالة"]],
  [/\/essay-cases/, ["worked on an essay case", "اشتغل على حالة مقالية"]],
  [/\/questions/, ["edited questions", "عدّل في الأسئلة"]],
  [/\/flashcards/, ["edited flashcards", "عدّل في الفلاش كارد"]],
  [/\/(courses|weeks|lectures|topics|resources|academic)/, ["edited course content", "عدّل في محتوى مادة"]],
  [/\/bundles/, ["changed a bundle", "عدّل باقة"]],
  [/\/study-plan/, ["changed a study plan", "عدّل خطة المذاكرة"]],
  [/\/(notebook|notes)/, ["edited their notes", "عدّل في الملاحظات"]],
  [/\/(users|profile)/, ["updated their profile", "عدّل بياناته"]],
];

function phraseFor(entry: Entry): Phrase {
  const description = entry.description || "";
  const failed = description.endsWith("FAILED");
  const generic: Phrase = entry.action === "DELETE" ? ["removed something", "مسح حاجة"] : entry.action === "CREATE" ? ["added something", "ضاف حاجة"] : ["changed something", "غيّر حاجة"];
  const found = byAction[entry.action] || byPath.find(([pattern]) => pattern.test(description))?.[1] || generic;
  return failed ? [`${found[0]} (did not work)`, `${found[1]} (ماتمتش)`] : found;
}

const filters: Array<{ key: string; label: Phrase; query: string }> = [
  { key: "all", label: ["Everything", "الكل"], query: "" },
  { key: "signins", label: ["Sign-ins", "الدخول"], query: "action=LOGIN" },
  { key: "practice", label: ["Finished practices", "تدريبات خلصت"], query: "action=SUBMIT_TEST" },
  { key: "accounts", label: ["Account changes", "تعديلات الحسابات"], query: "entity_name=admin" },
];
const dayOf = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

export function AdminActivityPage() {
  const { t, date, time, count, locale } = useAdminText();
  const { accessToken } = useAuth();
  const { notify } = useUx();
  const userId = useSearchParams().get("user_id") || "";
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [exporting, setExporting] = useState(false);
  const scope = useMemo(() => {
    const query = new URLSearchParams(filters.find((item) => item.key === filter)?.query);
    if (userId) query.set("user_id", userId);
    return query.toString();
  }, [filter, userId]);
  const dates = `${from ? `&date_from=${from}` : ""}${until ? `&date_until=${until}T23:59:59.999Z` : ""}`;
  const { data, error, reload } = useAdminData<EntryPage>(`/audit-logs?limit=50&page=${page}&meaningful=true${scope ? `&${scope}` : ""}${dates}`);
  const person = useAdminData<{ full_name?: string }>(userId ? `/admin/users/${encodeURIComponent(userId)}` : null).data?.full_name;

  // Answering forty questions should read as one line, not forty.
  const days = useMemo(() => {
    const result: Array<{ day: string; items: Array<{ entry: Entry; phrase: string; repeats: number; at: Date }> }> = [];
    for (const entry of data?.data || []) {
      const at = new Date(entry.created_at || entry.createdAt || 0);
      const day = at.toDateString();
      const phrase = phraseFor(entry)[locale === "ar" ? 1 : 0];
      if (result.at(-1)?.day !== day) result.push({ day, items: [] });
      const items = result.at(-1)!.items;
      const previous = items.at(-1);
      if (previous && previous.phrase === phrase && previous.entry.user?.id === entry.user?.id) previous.repeats += 1;
      else items.push({ entry, phrase, repeats: 1, at });
    }
    return result;
  }, [data, locale]);

  async function download() {
    const end = until || dayOf(new Date());
    const start = from || dayOf(new Date(new Date(end).getTime() - 30 * 86_400_000));
    setExporting(true);
    try {
      const response = await fetch(`${apiBaseUrl}/audit-logs/export/file?${scope ? `${scope}&` : ""}date_from=${start}&date_until=${end}T00:00:00.000Z`, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!response.ok) throw new Error(((await response.json().catch(() => null)) as { message?: string } | null)?.message || `HTTP ${response.status}`);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `activity-${start}-${end}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      notify({ title: t("Could not download the file", "الملف مانزلش"), description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally { setExporting(false); }
  }
  const pages = data?.total_pages || 1;
  return <ProductShell><main className="pp-page adm-page adm-narrow">
    <Link className="adm-back" href="/admin/users">{t("Back to people", "رجوع للأشخاص")}</Link>
    <h1>{userId ? person || t("Activity", "النشاط") : t("Everyone's activity", "نشاط الكل")}</h1>
    <div className="adm-chips" role="group" aria-label={t("Show", "اعرض")}>{filters.filter((item) => !userId || item.key !== "accounts").map((item) => <button type="button" key={item.key} aria-pressed={filter === item.key} onClick={() => { setFilter(item.key); setPage(1); }}>{t(...item.label)}</button>)}</div>
    <details className="adm-details"><summary>{t("Choose dates or download", "اختار تاريخ أو نزّل ملف")}<FiChevronDown aria-hidden="true" /></summary><div className="adm-dates">
      <label>{t("From", "من")}<input type="date" value={from} max={until || undefined} onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></label>
      <label>{t("Until", "لحد")}<input type="date" value={until} min={from || undefined} onChange={(event) => { setUntil(event.target.value); setPage(1); }} /></label>
      <button type="button" className="adm-button" disabled={exporting} onClick={() => void download()}><FiDownload aria-hidden="true" />{exporting ? t("Preparing…", "بيجهز…") : t("Download", "نزّل")}</button>
      <p>{t("A file covers up to 31 days.", "الملف بيغطي ٣١ يوم بالكتير.")}</p>
    </div></details>
    {error ? <AdminError message={error} onRetry={reload} /> : !data?.data ? <PageSkeleton variant="list" label={t("Loading", "بيحمّل")} /> : !days.length ? <p>{t("Nothing happened here yet.", "لسه مفيش حاجة حصلت.")}</p> : days.map(({ day, items }) => <section className="adm-section" key={day}>
      <h2>{day === new Date().toDateString() ? t("Today", "النهارده") : date(day)}</h2>
      <ul className="adm-rows adm-events">{items.map(({ entry, phrase, repeats, at }) => {
        const name = entry.user?.fullName || entry.user?.full_name || entry.user?.email || t("Someone not signed in", "حد مش مسجّل دخول");
        return <li key={entry.id}><details><summary>{!userId && <span className="adm-avatar" aria-hidden="true">{initialsOf(name)}</span>}<div>{!userId && <b>{name}</b>}<p>{phrase}{repeats > 1 ? `, ${count(repeats, "time", "times", "مرة|مرات")}` : ""}</p></div><time dateTime={at.toISOString()}>{time(at)}</time></summary>
          <p className="adm-technical">{entry.description} {entry.ip_address || entry.ipAddress ? `(IP ${entry.ip_address || entry.ipAddress})` : ""}</p></details></li>;
      })}</ul>
    </section>)}
    {pages > 1 && <nav className="adm-pager" aria-label={t("Pages", "الصفحات")}><button type="button" className="adm-button" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t("Newer", "أحدث")}</button><span>{t(`Page ${page} of ${pages}`, `صفحة ${page} من ${pages}`)}</span><button type="button" className="adm-button" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t("Older", "أقدم")}</button></nav>}
    {userId && <Link className="adm-back" href="/admin/audit">{t("See everyone's activity", "شوف نشاط الكل")}</Link>}
  </main></ProductShell>;
}
