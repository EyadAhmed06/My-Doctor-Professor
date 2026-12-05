"use client";

import { useMemo, useState } from "react";
import { FiArrowRight, FiBookOpen, FiCalendar, FiCheck, FiClipboard, FiBell, FiShield, FiX } from "react-icons/fi";

export type InboxNotification = { id: string; title: string; message: string; target_url: string | null; notification_type: string; status: "READ" | "UNREAD"; created_at: string };

function purpose(item: InboxNotification) {
  const text = `${item.notification_type} ${item.title}`;
  if (/study.plan|reminder|calendar/i.test(text)) return { Icon: FiCalendar, label: "Study plan", action: "Open calendar" };
  if (/security|device|password|login/i.test(text)) return { Icon: FiShield, label: "Account security", action: "Review security" };
  if (/exam|assessment|grade|result/i.test(text)) return { Icon: FiClipboard, label: "Assessment", action: "View assessment" };
  if (/lecture|course|bundle|content|resource/i.test(text)) return { Icon: FiBookOpen, label: "Your learning", action: "Open learning" };
  return { Icon: FiBell, label: "Update", action: "View update" };
}

export function NotificationInbox({ items, unread, locale, onOpen, onDelete, onMarkAll, onClose, loading, hasMore, onLoadMore }: {
  items: InboxNotification[]; unread: number; locale: string; loading: boolean; hasMore: boolean;
  onOpen: (items: InboxNotification[]) => void; onDelete: (items: InboxNotification[]) => void; onMarkAll: () => void; onClose: () => void; onLoadMore: () => void;
}) {
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const ar = locale === "ar";
  const groups = useMemo(() => {
    const grouped = new Map<string, InboxNotification[]>();
    for (const item of [...items].sort((a,b) => Date.parse(b.created_at) - Date.parse(a.created_at))) {
      if (filter === "unread" && item.status !== "UNREAD") continue;
      const reminder = /study.plan.reminder/i.test(`${item.notification_type} ${item.title}`);
      const key = `${item.notification_type}:${item.target_url}:${item.title}:${reminder ? "reminder" : item.message}`;
      grouped.set(key, [...(grouped.get(key) || []), item]);
    }
    return [...grouped.values()];
  }, [items, filter]);
  return <section className="header-popover notification-preview notification-inbox" role="dialog" aria-label={ar ? "الإشعارات" : "Notifications"}>
    <header><div><b>{ar ? "الإشعارات" : "Notifications"}</b><small>{ar ? `${unread} غير مقروء` : `${unread} unread`}</small></div><button type="button" disabled={!unread} onClick={onMarkAll}><FiCheck/>{ar ? "قراءة الكل" : "Mark all read"}</button><button type="button" aria-label={ar ? "إغلاق الإشعارات" : "Close notifications"} onClick={onClose}><FiX/></button></header>
    <div className="inbox-filters" role="group" aria-label={ar ? "تصفية الإشعارات" : "Notification filter"}>{(["all", "unread"] as const).map(value => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{value === "all" ? ar ? "الكل" : "All updates" : ar ? "غير مقروء" : "Unread"}</button>)}</div>
    <div className="notification-preview-list" aria-busy={loading}>{groups.map(group => {
      const item = group[0]; const { Icon, label, action } = purpose(item);
      const destination = Boolean(item.target_url?.startsWith("/") && !item.target_url.startsWith("//"));
      return <article key={item.id} className={group.some(row => row.status === "UNREAD") ? "unread" : ""}>
        <span className="inbox-purpose-icon" aria-hidden="true"><Icon/></span>
        <button type="button" className="inbox-message" onClick={() => onOpen(group)}><span className="inbox-purpose">{ar ? "تحديث" : label}{group.length > 1 && ` · ${group.length} ${ar ? "تحديثات" : "updates"}`}</span><b>{item.title}</b><p>{item.message}</p><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleDateString(ar ? "ar-EG" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time><span className="inbox-action">{destination ? <>{ar ? "فتح" : action}<FiArrowRight/></> : ar ? "تحديد كمقروء" : "Mark as read"}</span></button>
        <button type="button" className="inbox-dismiss" data-phase5-confirmed="true" aria-label={`${ar ? "حذف" : "Delete notification"} ${item.title}${group.length > 1 ? ` (${group.length} updates)` : ""}`} onClick={() => onDelete(group)}><FiX/></button>
      </article>; })}{!groups.length && <p className="header-popover-empty" role="status">{loading ? ar ? "جارٍ التحميل…" : "Loading notifications…" : filter === "unread" ? ar ? "لا توجد إشعارات غير مقروءة في هذه الصفحة." : "No unread updates on this page." : ar ? "لا توجد إشعارات بعد." : "You're all caught up. New updates will appear here."}</p>}</div>
    {hasMore && <footer><button type="button" disabled={loading} onClick={onLoadMore}>{loading ? "Loading…" : "Load more"}</button></footer>}
  </section>;
}
