"use client";

import Link from "next/link";
import { useState } from "react";
import { FiChevronRight } from "react-icons/fi";
import { useAuth } from "./auth-provider";
import { AdminError, AdminSheet, useAdminData, useAdminText } from "./admin-ui";
import { PageSkeleton } from "./async-state";
import { ProductShell } from "./product-shell";
import { useUx } from "./ux-provider";

type Today = {
  needs: { payments: number; device_requests: number; messages: number; oldest_message_seconds: number | null };
  weeks: Array<{ weeks_ago: number; students: number }>;
  payers: { this_month: number; last_month_same_day: number } | null;
  segments: { students: number; stopped: number; never_started: number; ends_soon: number };
  visitors?: { today: number; last_7_days: number; previous_7_days: number; total: number; since: string | null };
};
type Payment = {
  student_id: string; bundle_id: string; plan: string | null; tier: string | null;
  requested_at: string; full_name: string; email: string; bundle_title: string;
};

export function AdminTodayPage() {
  const { t, count } = useAdminText();
  const { data, error, reload } = useAdminData<Today>("/admin/insights/today");
  const [paymentsOpen, setPaymentsOpen] = useState(false);
  return <ProductShell><main className="pp-page adm-page">
    <h1>{t("Today", "اليوم")}</h1>
    {error && !data ? <AdminError message={error} onRetry={reload} /> : !data?.needs ? <PageSkeleton variant="list" label={t("Loading", "بيحمّل")} /> : <div className="adm-columns">
      <div>
        <Needs needs={data.needs} onPayments={() => setPaymentsOpen(true)} />
        <Risk segments={data.segments} />
      </div>
      <div>
        <Studying weeks={data.weeks} students={data.segments.students} />
        {data.visitors && <Visitors visitors={data.visitors} />}
        {data.payers && <section className="adm-section">
          <h2>{count(data.payers.this_month, "student paid this month", "students paid this month", "طالب دفع الشهر ده|طلبة دفعوا الشهر ده")}</h2>
          <p>{t(`${data.payers.last_month_same_day} by this day last month`, `${data.payers.last_month_same_day.toLocaleString("ar-EG")} لحد نفس اليوم من الشهر اللي فات`)}</p>
        </section>}
      </div>
    </div>}
    <Payments open={paymentsOpen} onClose={() => { setPaymentsOpen(false); reload(); }} />
  </main></ProductShell>;
}

function Needs({ needs, onPayments }: { needs: Today["needs"]; onPayments: () => void }) {
  const { t, count } = useAdminText();
  const days = Math.floor((needs.oldest_message_seconds || 0) / 86_400);
  const hours = Math.floor((needs.oldest_message_seconds || 0) / 3_600);
  const waited = days >= 1
    ? t(`Oldest one has waited ${days === 1 ? "a day" : `${days} days`}`, `أقدم رسالة مستنية من ${days.toLocaleString("ar-EG")} ${days <= 10 ? "أيام" : "يوم"}`)
    : hours >= 1
      ? t(`Oldest one has waited ${hours === 1 ? "an hour" : `${hours} hours`}`, `أقدم رسالة مستنية من ${hours.toLocaleString("ar-EG")} ساعة`)
      : t("Arrived in the last hour", "وصلت في آخر ساعة");
  if (!needs.payments && !needs.device_requests && !needs.messages) {
    return <section className="adm-card"><h2>{t("Nothing is waiting for you", "مفيش حاجة مستنياك")}</h2><p>{t("Payments, device requests and messages will show here.", "المدفوعات وطلبات الأجهزة والرسايل هتظهر هنا.")}</p></section>;
  }
  return <section className="adm-card"><h2>{t("Needs you", "محتاج منك")}</h2><ul className="adm-rows">
    {needs.payments > 0 && <li><div><b>{count(needs.payments, "payment to confirm", "payments to confirm", "عملية دفع محتاجة تأكيد|عمليات دفع محتاجة تأكيد")}</b><p>{t("Students are waiting for access", "الطلبة مستنيين المحتوى يفتح")}</p></div><button type="button" className="adm-button primary" aria-label={t("Review payments", "راجع المدفوعات")} onClick={onPayments}>{t("Review", "راجع")}</button></li>}
    {needs.device_requests > 0 && <li><div><b>{count(needs.device_requests, "device request", "device requests", "طلب جهاز جديد|طلبات أجهزة جديدة")}</b><p>{t("They cannot sign in on the new device", "مش عارفين يدخلوا من الجهاز الجديد")}</p></div><Link className="adm-button primary" aria-label={t("Review device requests", "راجع طلبات الأجهزة")} href="/admin/users?show=devices">{t("Review", "راجع")}</Link></li>}
    {needs.messages > 0 && <li><div><b>{count(needs.messages, "message to answer", "messages to answer", "رسالة محتاجة رد|رسايل محتاجة رد")}</b><p>{waited}</p></div><Link className="adm-button primary" aria-label={t("Reply to messages", "رد على الرسايل")} href="/admin/feedback">{t("Reply", "رد")}</Link></li>}
  </ul></section>;
}

function Studying({ weeks, students }: { weeks: Today["weeks"]; students: number }) {
  const { t, number } = useAdminText();
  const [picked, setPicked] = useState<number | null>(null);
  const current = weeks.at(-1)?.students || 0;
  const before = weeks.at(-2)?.students || 0;
  const peak = Math.max(1, ...weeks.map((week) => week.students));
  const change = current - before;
  const label = (weeksAgo: number) => weeksAgo === 0 ? t("Last 7 days", "آخر ٧ أيام") : weeksAgo === 1 ? t("The 7 days before", "الـ٧ أيام اللي قبلهم") : t(`${weeksAgo} weeks ago`, `من ${number(weeksAgo)} أسابيع`);
  return <section className="adm-section">
    <h2 className="adm-lead">{t(`${number(current)} of ${number(students)} students studied in the last 7 days`, `${number(current)} من ${number(students)} طالب ذاكروا في آخر ٧ أيام`)}</h2>
    <p>{change === 0 ? t("Same as the 7 days before", "زي الـ٧ أيام اللي قبلهم") : change > 0 ? t(`${number(change)} more than the 7 days before`, `أكتر بـ${number(change)} من الـ٧ أيام اللي قبلهم`) : t(`${number(-change)} fewer than the 7 days before`, `أقل بـ${number(-change)} من الـ٧ أيام اللي قبلهم`)}</p>
    {weeks.some((week) => week.students > 0) && <><ol className="adm-chart" aria-label={t("Students who studied, week by week", "الطلبة اللي ذاكروا كل أسبوع")}>{weeks.map((week) => {
      const active = picked === null ? week.weeks_ago < 2 || week.weeks_ago === 7 : picked === week.weeks_ago;
      return <li key={week.weeks_ago} className={picked === null ? (week.weeks_ago === 0 ? "current" : "") : active ? "current" : ""}>
        <button type="button" aria-label={`${label(week.weeks_ago)}: ${number(week.students)}`} onMouseEnter={() => setPicked(week.weeks_ago)} onMouseLeave={() => setPicked(null)} onFocus={() => setPicked(week.weeks_ago)} onBlur={() => setPicked(null)} onClick={() => setPicked(week.weeks_ago)}>
          <span aria-hidden="true">{active ? number(week.students) : ""}</span><i aria-hidden="true" style={{ height: `calc((100% - 22px) * ${week.students / peak})` }} />
        </button></li>;
    })}</ol><p className="adm-axis">{picked === null ? <><span>{t("8 weeks ago", "من ٨ أسابيع")}</span><span>{label(0)}</span></> : <span>{label(picked)}</span>}</p></>}
  </section>;
}

function Visitors({ visitors }: { visitors: NonNullable<Today["visitors"]> }) {
  const { t, number, count, date } = useAdminText();
  if (!visitors.since) return <section className="adm-section"><h2>{t("No visitors without an account yet", "لسه مفيش زوار من غير حساب")}</h2><p>{t("People who open the site and do not sign up will be counted here.", "اللي يفتح الموقع وما يعملش حساب هيتعدّ هنا.")}</p></section>;
  return <section className="adm-section">
    <h2>{count(visitors.last_7_days, "person visited without signing up in the last 7 days", "people visited without signing up in the last 7 days", "واحد دخل من غير ما يعمل حساب في آخر ٧ أيام|ناس دخلوا من غير ما يعملوا حساب في آخر ٧ أيام")}</h2>
    <p>{t(`${number(visitors.today)} today, ${number(visitors.previous_7_days)} in the 7 days before`, `${number(visitors.today)} النهارده، و${number(visitors.previous_7_days)} في الـ٧ أيام اللي قبلهم`)}</p>
    <p>{t(`${number(visitors.total)} in total since ${date(visitors.since)}`, `${number(visitors.total)} في المجموع من ${date(visitors.since)}`)}</p>
  </section>;
}

function Risk({ segments }: { segments: Today["segments"] }) {
  const { t, number } = useAdminText();
  const rows = [
    { key: "stopped", value: segments.stopped, title: t("stopped studying", "بطّلوا يذاكروا"), note: t("Nothing for two weeks", "مفيش حاجة من أسبوعين") },
    { key: "never", value: segments.never_started, title: t("never started", "لسه مابدأوش"), note: t("Signed up, nothing studied yet", "سجّلوا وماذاكروش حاجة") },
    { key: "ending", value: segments.ends_soon, title: t("lose access within a week", "اشتراكهم بيخلص خلال أسبوع"), note: t("Remind them to renew", "فكّرهم يجددوا") },
  ].filter((row) => row.value > 0);
  if (!rows.length) return null;
  return <section className="adm-section"><h2>{t("Students you may lose", "طلبة ممكن تخسرهم")}</h2><ul className="adm-rows">{rows.map((row) => <li key={row.key}><Link href={`/admin/users?show=${row.key}`}><strong>{number(row.value)}</strong><div><b>{row.title}</b><p>{row.note}</p></div><FiChevronRight aria-hidden="true" /></Link></li>)}</ul></section>;
}

function Payments({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, ago } = useAdminText();
  const { request } = useAuth();
  const { notify, confirm } = useUx();
  const { data, error, reload } = useAdminData<Payment[]>(open ? "/admin/insights/payments" : null);
  const [busy, setBusy] = useState(false);
  const rows = Array.isArray(data) ? data : [];
  async function decide(payment: Payment, accept: boolean) {
    const accepted = await confirm({
      title: accept ? t("Did the money arrive?", "الفلوس وصلت؟") : t("Cancel this request?", "تلغي الطلب ده؟"),
      description: accept
        ? t(`${payment.full_name} will get ${payment.bundle_title} right away.`, `${payment.bundle_title} هيفتح لـ${payment.full_name} على طول.`)
        : t(`${payment.full_name} will not get ${payment.bundle_title}. They can ask again.`, `${payment.bundle_title} مش هيفتح لـ${payment.full_name}، ويقدر يطلب تاني.`),
      confirmLabel: accept ? t("Confirm payment", "أكّد الدفع") : t("Cancel request", "الغي الطلب"),
      cancelLabel: t("Go back", "رجوع"),
      tone: accept ? "default" : "danger",
    });
    if (!accepted) return;
    setBusy(true);
    try {
      await request(`/admin/insights/payments/${accept ? "confirm" : "cancel"}`, { method: "POST", body: { bundle_id: payment.bundle_id, student_id: payment.student_id, plan: payment.plan } });
      notify({ title: accept ? t("Payment confirmed", "الدفع اتأكد") : t("Request cancelled", "الطلب اتلغى"), description: payment.full_name, tone: "success" });
      reload();
    } catch (cause) {
      notify({ title: t("That did not go through", "ماتمتش"), description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally { setBusy(false); }
  }
  return <AdminSheet open={open} title={t("Payments to confirm", "مدفوعات محتاجة تأكيد")} onClose={onClose}>
    {error ? <AdminError message={error} onRetry={reload} /> : !data ? <PageSkeleton variant="list" label={t("Loading", "بيحمّل")} /> : rows.length ? <ul className="adm-rows adm-payments">{rows.map((payment) => <li key={`${payment.bundle_id}-${payment.plan}-${payment.student_id}`}>
      <div><b>{payment.full_name}</b><p>{payment.bundle_title}{payment.plan ? t(payment.plan === "FINAL" ? ", final plan" : ", first plan", payment.plan === "FINAL" ? "، خطة الفاينال" : "، الخطة الأولى") : ""}</p><p>{t("Asked", "طلب")} {ago(payment.requested_at)}</p></div>
      <span className="adm-actions"><button type="button" className="adm-button primary" disabled={busy} onClick={() => void decide(payment, true)}>{t("Confirm", "أكّد")}</button><button type="button" className="adm-button" disabled={busy} onClick={() => void decide(payment, false)}>{t("Cancel", "الغي")}</button></span>
    </li>)}</ul> : <p>{t("All payments are confirmed.", "كل المدفوعات اتأكدت.")}</p>}
  </AdminSheet>;
}
