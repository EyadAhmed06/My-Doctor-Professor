"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  FiAlertTriangle,
  FiCheckCircle,
  FiBell,
  FiChevronDown,
  FiChevronRight,
  FiDownload,
  FiFileText,
  FiPlus,
  FiClock,
  FiKey,
  FiRefreshCw,
  FiSearch,
  FiSlash,
  FiSmartphone,
  FiTrash2,
  FiUnlock,
  FiUpload,
  FiX,
} from "react-icons/fi";
import { useAuth, type UserRole } from "./auth-provider";
import { AdminError, AdminSheet, initialsOf, useAdminData, useAdminText } from "./admin-ui";
import { ErrorState, PageSkeleton } from "./async-state";
import { useLocale } from "./locale-provider";
import { ProductShell } from "./product-shell";
import { useUx } from "./ux-provider";
import "./product-pages.css";
import "./role-workspace.css";

type PageResponse<T> = { data: T[]; page: number; limit: number; total: number; total_pages: number };
type ManagedUser = {
  id: string;
  full_name: string;
  email: string;
  phone_number: string;
  role: UserRole;
  status: "ACTIVE" | "PENDING_VERIFICATION" | "SUSPENDED" | "DEACTIVATED";
  email_verified: boolean;
  last_login_at: string | null;
  created_at: string;
  forensic_code?: string | null;
  student_number?: string | null;
  current_semester?: number | null;
  specialization?: string | null;
  office_location?: string | null;
  employee_number?: string | null;
  is_super_admin?: boolean | null;
  has_pending_device_request?: boolean;
  last_studied_at?: string | null;
  access_ends_at?: string | null;
};
type StudentSummary = {
  last_studied_at: string | null;
  answered: number;
  correct: number;
  favourite_course: string | null;
  paid_at: string | null;
  devices: number;
  max_devices: number;
  access: Array<{ title: string; plan: string | null; expires_at: string | null }>;
};
type PeopleCounts = Record<"students" | "stopped" | "never_started" | "ends_soon" | "instructors" | "admins" | "suspended" | "deactivated" | "unverified" | "device_requests", number>;
type Phrase = [en: string, ar: string];
/** Each chip is a question the owner asks; empty groups stay out of the way. */
const groups: Array<{ key: string; label: Phrase; query: string; count?: keyof PeopleCounts; remind?: string }> = [
  { key: "everyone", label: ["Everyone", "الكل"], query: "" },
  { key: "devices", label: ["Device requests", "طلبات أجهزة"], query: "device_request=true", count: "device_requests" },
  { key: "stopped", label: ["Stopped studying", "بطّلوا يذاكروا"], query: "segment=STOPPED", count: "stopped", remind: "STOPPED" },
  { key: "never", label: ["Never started", "مابدأوش"], query: "segment=NEVER_STARTED", count: "never_started", remind: "NEVER_STARTED" },
  { key: "ending", label: ["Access ending", "اشتراكهم بيخلص"], query: "segment=ENDS_SOON", count: "ends_soon", remind: "ENDS_SOON" },
  { key: "students", label: ["Students", "طلبة"], query: "role=STUDENT", count: "students" },
  { key: "doctors", label: ["Doctors", "دكاترة"], query: "role=INSTRUCTOR", count: "instructors" },
  { key: "admins", label: ["Admins", "أدمن"], query: "role=SYSTEM_ADMIN", count: "admins" },
  { key: "unverified", label: ["Email not confirmed", "الإيميل مش متأكد"], query: "status=PENDING_VERIFICATION", count: "unverified" },
  { key: "suspended", label: ["Suspended", "موقوفين"], query: "status=SUSPENDED", count: "suspended" },
  { key: "deactivated", label: ["Deactivated", "مقفولين"], query: "status=DEACTIVATED", count: "deactivated" },
];
const PAGE_SIZE = 20;
type UserDraft = {
  full_name: string;
  email: string;
  password: string;
  phone_number: string;
  role: UserRole;
  student_number?: string;
  current_semester?: number;
  specialization?: string;
  office_location?: string;
  employee_number?: string;
  is_super_admin?: boolean;
};
type ImportResult = {
  created: ManagedUser[];
  errors: Array<{ index: number; email: string; error: string }>;
  created_count: number;
  error_count: number;
};
type TrustedDeviceRecord = {
  id: string;
  client_device_id: string;
  status: "ACTIVE" | "REVOKED";
  device_label: string | null;
  user_agent: string | null;
  first_ip: string | null;
  last_ip: string | null;
  created_at: string;
  last_seen_at: string | null;
  revoked_at: string | null;
  approved_by: string | null;
};
type DeviceAccessRequestRecord = {
  id: string;
  client_device_id: string;
  device_label: string | null;
  user_agent: string | null;
  ip_address: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  requested_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
};
type DeviceAccessOverview = {
  max_active_devices?: number;
  devices: TrustedDeviceRecord[];
  requests: DeviceAccessRequestRecord[];
};
type ModalProps = { title: string; open: boolean; onClose: () => void; children: React.ReactNode; wide?: boolean };
function Modal({ title, open, onClose, children, wide = false }: ModalProps) {
  if (!open) return null;
  return <div className="role-modal-backdrop" role="presentation" onMouseDown={onClose}><section className={`role-modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => event.stopPropagation()}><header><h2>{title}</h2><button type="button" onClick={onClose} aria-label="Close dialog"><FiX /></button></header>{children}</section></div>;
}

function statusTone(value: string) {
  const normalized = value.toLowerCase();
  if (normalized.includes("active") || normalized.includes("create") || normalized.includes("update") || normalized.includes("publish")) return "good";
  if (normalized.includes("pending") || normalized.includes("read")) return "pending";
  return "bad";
}

function Status({ value }: { value: string }) {
  return <span className={`role-status ${statusTone(value)}`}>{value.replaceAll("_", " ")}</span>;
}

const initialUser: UserDraft = {
  full_name: "",
  email: "",
  password: "",
  phone_number: "",
  role: "STUDENT",
  student_number: "",
  current_semester: 1,
};

function normalizeHeader(value: string) {
  return value.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function parseCsvLine(line: string) {
  const cells: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (char === "," && !quoted) {
      cells.push(value.trim());
      value = "";
    } else value += char;
  }
  cells.push(value.trim());
  return cells;
}

function csvToUsers(text: string): UserDraft[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) throw new Error("CSV must include a header row and at least one user.");
  const headers = parseCsvLine(lines[0]).map(normalizeHeader);
  const required = ["full_name", "email", "password", "phone_number", "role"];
  const missing = required.filter((key) => !headers.includes(key));
  if (missing.length) throw new Error(`Missing required columns: ${missing.join(", ")}`);
  return lines.slice(1).map((line, rowIndex) => {
    const values = parseCsvLine(line);
    const row = Object.fromEntries(headers.map((header, index) => [header, values[index] || ""]));
    const role = row.role?.toUpperCase() as UserRole;
    if (!["STUDENT", "INSTRUCTOR", "SYSTEM_ADMIN"].includes(role)) throw new Error(`Row ${rowIndex + 2}: invalid role ${row.role || "(empty)"}.`);
    return {
      full_name: row.full_name,
      email: row.email,
      password: row.password,
      phone_number: row.phone_number,
      role,
      student_number: row.student_number || undefined,
      current_semester: row.current_semester ? Number(row.current_semester) : undefined,
      specialization: row.specialization || undefined,
      office_location: row.office_location || undefined,
      employee_number: row.employee_number || undefined,
      is_super_admin: ["true", "1", "yes"].includes((row.is_super_admin || "").toLowerCase()),
    };
  });
}

function validateImportedUser(user: UserDraft, index: number) {
  const issues: string[] = [];
  if (!user.full_name.trim()) issues.push("full_name is required");
  if (!/^\S+@\S+\.\S+$/.test(user.email)) issues.push("email is invalid");
  if (user.password.length < 8 || !/[a-z]/.test(user.password) || !/[A-Z]/.test(user.password) || !/[0-9]/.test(user.password)) issues.push("password must be 8+ chars with upper, lower, and number");
  if (!/^\+[1-9]\d{6,14}$/.test(user.phone_number)) issues.push("phone_number must use international format");
  if (user.role === "STUDENT" && (!user.student_number || !user.current_semester)) issues.push("student_number and current_semester are required for students");
  if (user.role === "SYSTEM_ADMIN" && !user.employee_number) issues.push("employee_number is required for administrators");
  return issues.length ? `Row ${index + 2}: ${issues.join("; ")}` : null;
}

export function AdvancedAdminUsersPage() {
  const { user, request } = useAuth();
  const { notify, confirm } = useUx();
  const { locale } = useLocale();
  const { t, date, ago, number, count } = useAdminText();
  const requested = useSearchParams().get("show") || "everyone";
  const [group, setGroup] = useState(groups.some((item) => item.key === requested) ? requested : "everyone");
  const counts = useAdminData<PeopleCounts>("/admin/insights/segments");
  const limit = PAGE_SIZE;
  const current = groups.find((item) => item.key === group) || groups[0];
  const [rows, setRows] = useState<ManagedUser[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [draft, setDraft] = useState<UserDraft>(initialUser);
  const [importRows, setImportRows] = useState<UserDraft[]>([]);
  const [importValidation, setImportValidation] = useState<string[]>([]);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const account = rows.find(row => row.id === accountId);
  const [deviceUser, setDeviceUser] = useState<ManagedUser | null>(null);
  const [deviceAccess, setDeviceAccess] = useState<DeviceAccessOverview | null>(null);
  const [deviceAccessLoading, setDeviceAccessLoading] = useState(false);
  const [replacementDevices, setReplacementDevices] = useState<Record<string, string>>({});
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (user?.role !== "SYSTEM_ADMIN") {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search.trim()) query.set("search", search.trim());
    for (const [key, value] of new URLSearchParams(current.query)) query.set(key, value);
    try {
      const response = await request<PageResponse<ManagedUser>>(`/admin/users?${query}`, { cache: "no-store" });
      setRows(response.data);
      setTotal(response.total);
      setTotalPages(Math.max(1, response.total_pages));
      if (page > response.total_pages && response.total_pages > 0) setPage(response.total_pages);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load users.");
    } finally {
      setLoading(false);
    }
  }, [current.query, limit, page, request, search, user?.role]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 220);
    return () => window.clearTimeout(timer);
  }, [load]);
  useEffect(() => { setPage(1); }, [group, search]);

  async function createUser(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await request("/admin/users", { method: "POST", body: draft });
      notify({ title: "Account created", description: `${draft.full_name} can now use the platform.`, tone: "success" });
      setDraft(initialUser);
      setCreateOpen(false);
      await load();
    } catch (cause) {
      notify({ title: "Could not create account", description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(target: ManagedUser, nextStatus: ManagedUser["status"]) {
    if (target.status === nextStatus || busy) return;
    if (nextStatus === "SUSPENDED") {
      const accepted = await confirm({
        title: t("Suspend this account?", "توقف الحساب ده؟"),
        description: t(`${target.full_name} will be signed out and cannot sign in until you turn the account back on. Nothing is deleted.`, `${target.full_name} هيخرج ومش هيعرف يدخل لحد ما ترجّع الحساب. مفيش حاجة هتتمسح.`),
        confirmLabel: t("Suspend account", "وقف الحساب"), cancelLabel: t("Cancel", "إلغاء"), tone: "danger",
      });
      if (!accepted) return;
    }
    setBusy(true);
    try {
      await request(`/admin/users/${target.id}/status`, { method: "PATCH", body: { status: nextStatus } });
      setRows((current) => current.map((item) => item.id === target.id ? { ...item, status: nextStatus } : item));
      counts.reload();
      notify({ title: "Account status updated", description: `${target.full_name} is now ${nextStatus.replaceAll("_", " ").toLowerCase()}.`, tone: "success" });
    } catch (cause) {
      notify({ title: "Could not update status", description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(target: ManagedUser) {
    const accepted = await confirm({
      title: t("Send a password reset?", "تبعت تغيير باسورد؟"),
      description: t(`Instructions go to ${target.email}, and ${target.full_name} is signed out everywhere.`, `التعليمات هتروح على ${target.email}، و${target.full_name} هيخرج من كل الأجهزة.`),
      confirmLabel: t("Send reset", "ابعت"), cancelLabel: t("Cancel", "إلغاء"),
    });
    if (!accepted) return;
    try {
      await request(`/admin/users/${target.id}/reset-password`, { method: "POST" });
      notify({ title: "Password reset initiated", description: `Existing sessions for ${target.email} were revoked.`, tone: "success" });
    } catch (cause) {
      notify({ title: "Could not initiate reset", description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    }
  }

  async function remind(target?: ManagedUser) {
    if (busy || (!target && !current.remind)) return;
    if (!target) {
      const accepted = await confirm({
        title: t("Send a reminder?", "تبعت تذكير؟"),
        description: t("Everyone in this group gets one notification on the site. Anyone reminded in the last three days is skipped.", "كل اللي في المجموعة دي هيوصلهم إشعار واحد على الموقع. اللي اتفكّر في آخر ٣ أيام مش هيوصله تاني."),
        confirmLabel: t("Send reminder", "ابعت التذكير"), cancelLabel: t("Cancel", "إلغاء"),
      });
      if (!accepted) return;
    }
    setBusy(true);
    try {
      const result = target
        ? await request<{ sent: number }>(`/admin/insights/students/${target.id}/reminder`, { method: "POST" })
        : await request<{ sent: number }>("/admin/insights/reminders", { method: "POST", body: { segment: current.remind } });
      if (result.sent) notify({ title: t("Reminder sent", "التذكير اتبعت"), description: target ? t(`${target.full_name} will see it on the site.`, `${target.full_name} هيشوفه على الموقع.`) : count(result.sent, "student will see it on the site.", "students will see it on the site.", "طالب هيشوفوه على الموقع.|طلبة هيشوفوه على الموقع."), tone: "success" });
      else notify({ title: t("Already reminded", "اتفكّر قبل كده"), description: t("A reminder went out in the last three days.", "فيه تذكير اتبعت في آخر ٣ أيام."), tone: "info" });
    } catch (cause) {
      notify({ title: t("Could not send the reminder", "التذكير مااتبعتش"), description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function openDeviceAccess(target: ManagedUser) {
    if (target.role !== "STUDENT") return;
    setDeviceUser(target);
    setReplacementDevices({});
    setDeviceAccess(null);
    setDeviceAccessLoading(true);
    try {
      setDeviceAccess(await request<DeviceAccessOverview>(`/admin/users/${target.id}/device-access`, { cache: "no-store" }));
    } catch (cause) {
      notify({ title: "Could not load device access", description: cause instanceof Error ? cause.message : undefined, tone: "error" });
      setDeviceUser(null);
    } finally {
      setDeviceAccessLoading(false);
    }
  }

  async function refreshDeviceAccess() {
    if (!deviceUser) return;
    setDeviceAccessLoading(true);
    try {
      setDeviceAccess(await request<DeviceAccessOverview>(`/admin/users/${deviceUser.id}/device-access`, { cache: "no-store" }));
    } catch (cause) {
      notify({ title: "Could not refresh device access", description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally {
      setDeviceAccessLoading(false);
    }
  }

  async function approveDeviceRequest(requestId: string) {
    if (!deviceUser || !deviceAccess || busy) return;
    const active = deviceAccess.devices.filter(device => device.status === "ACTIVE");
    const targetId = replacementDevices[requestId] || (active.length === 1 ? active[0].id : "");
    const target = active.find(device => device.id === targetId);
    if (active.length && !target) {
      notify({ title: "Choose a device to replace", tone: "error" });
      return;
    }
    const accepted = await confirm({
      title: target ? "Replace selected device?" : "Approve device?",
      description: target ? `Replace ${target.device_label || target.client_device_id} for ${deviceUser.full_name}. Only that device will be signed out. The other trusted device keeps access.` : `Approve the requested device for ${deviceUser.full_name}. The account allows two trusted devices.`,
      confirmLabel: target ? "Approve & replace" : "Approve device",
      cancelLabel: "Cancel",
      tone: "danger",
    });
    if (!accepted) return;
    setBusy(true);
    try {
      await request(`/admin/users/${deviceUser.id}/device-requests/${requestId}/approve`, { method: "POST", body: targetId ? { replace_device_id: targetId } : {} });
      notify({ title: "Device access approved", description: target ? "The selected device was replaced. Other trusted devices keep access." : "The requested device is now trusted.", tone: "success" });
      setReplacementDevices({});
      await refreshDeviceAccess();
      counts.reload();
      void load();
    } catch (cause) {
      notify({ title: "Could not approve device", description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function rejectDeviceRequest(requestId: string) {
    if (!deviceUser || busy) return;
    setBusy(true);
    try {
      await request(`/admin/users/${deviceUser.id}/device-requests/${requestId}/reject`, { method: "POST" });
      notify({ title: "Device request rejected", description: "The student's existing trusted device remains unchanged.", tone: "success" });
      await refreshDeviceAccess();
      counts.reload();
      void load();
    } catch (cause) {
      notify({ title: "Could not reject device request", description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function removeUser(target: ManagedUser) {
    if (busy) return;
    const accepted = await confirm({
      title: locale === "ar" ? "حذف الحساب نهائياً؟" : "Permanently delete account?",
      description: locale === "ar" ? `سيتم حذف حساب ${target.full_name} من الموقع ولن يتمكن من تسجيل الدخول مرة أخرى. لا يمكن التراجع عن هذا الإجراء.` : `${target.full_name} will be removed from the site and cannot sign in again. This action cannot be undone.`,
      confirmLabel: locale === "ar" ? "حذف نهائي" : "Delete permanently",
      cancelLabel: locale === "ar" ? "إلغاء" : "Cancel",
      tone: "danger",
    });
    if (!accepted) return;
    setBusy(true);
    try {
      await request(`/admin/users/${target.id}`, { method: "DELETE" });
      const nextTotal = Math.max(0, total - 1);
      const nextTotalPages = Math.max(1, Math.ceil(nextTotal / limit));
      setRows((current) => current.filter((item) => item.id !== target.id));
      setAccountId(null);
      counts.reload();
      setTotal(nextTotal);
      setTotalPages(nextTotalPages);
      notify({ title: locale === "ar" ? "تم حذف الحساب" : "Account deleted", description: locale === "ar" ? `تم حذف حساب ${target.full_name} نهائياً.` : `${target.full_name} has been permanently deleted.`, tone: "success" });
      if (page > nextTotalPages) setPage(nextTotalPages);
      else await load();
    } catch (cause) {
      notify({ title: locale === "ar" ? "تعذر حذف الحساب" : "Could not delete account", description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function parseImport(file: File) {
    setImportResult(null);
    try {
      const parsed = csvToUsers(await file.text());
      if (parsed.length > 100) throw new Error("The API accepts at most 100 users per import batch.");
      const validation = parsed.map(validateImportedUser).filter(Boolean) as string[];
      setImportRows(parsed);
      setImportValidation(validation);
    } catch (cause) {
      setImportRows([]);
      setImportValidation([cause instanceof Error ? cause.message : "Unable to parse CSV."]);
    }
  }

  async function importUsers() {
    if (!importRows.length || importValidation.length || busy) return;
    setBusy(true);
    setImportResult(null);
    try {
      const result = await request<ImportResult>("/admin/users/import", { method: "POST", body: { users: importRows } });
      setImportResult(result);
      notify({ title: "Import completed", description: `${result.created_count} created, ${result.error_count} failed.`, tone: result.error_count ? "info" : "success" });
      await load();
    } catch (cause) {
      notify({ title: "Import request failed", description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  function downloadTemplate() {
    const content = [
      "full_name,email,password,phone_number,role,student_number,current_semester,specialization,office_location,employee_number,is_super_admin",
      'Example Student,student@example.com,SecurePass123,+201000000001,STUDENT,STU001,1,,,,false',
      'Example Instructor,instructor@example.com,SecurePass123,+201000000002,INSTRUCTOR,,,Cardiology,B201,,false',
    ].join("\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "user-import-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const chips = groups.filter((item) => !item.count || item.key === group || Number(counts.data?.[item.count]) > 0);
  const detail = (target: ManagedUser) => {
    if (target.role === "SYSTEM_ADMIN") return t("Admin", "أدمن");
    if (target.role === "INSTRUCTOR") return target.specialization ? `${t("Doctor", "دكتور")}, ${target.specialization}` : t("Doctor", "دكتور");
    if (group === "ending" && target.access_ends_at) return `${t("Access ends", "الاشتراك بيخلص")} ${date(target.access_ends_at)}`;
    return target.last_studied_at ? `${t("Last studied", "آخر مذاكرة")} ${ago(target.last_studied_at)}` : t("Has not studied yet", "لسه ماذاكرش");
  };
  return <ProductShell><main className="pp-page adm-page adm-people">
    <div className="adm-heading"><h1>{t("People", "الأشخاص")}</h1><button className="adm-button" type="button" onClick={() => setCreateOpen(true)}><FiPlus aria-hidden="true" />{t("Add", "ضيف")}</button></div>
    <label className="adm-search"><FiSearch aria-hidden="true" /><span className="sr-only">{t("Search people", "دوّر على شخص")}</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Name, email or phone", "اسم أو إيميل أو تليفون")} /></label>
    <div className="adm-chips" role="group" aria-label={t("Show", "اعرض")}>{chips.map((item) => <button type="button" key={item.key} aria-pressed={group === item.key} onClick={() => setGroup(item.key)}>{t(...item.label)}{item.count && counts.data ? ` ${number(Number(counts.data[item.count]) || 0)}` : ""}</button>)}</div>
    {current.remind && total > 0 && !loading && !search && <section className="adm-banner"><p>{group === "stopped" ? t("They have not studied for two weeks.", "ماذاكروش من أسبوعين.") : group === "never" ? t("They signed up but have not studied yet.", "سجّلوا بس لسه ماذاكروش.") : t("Their access ends within a week.", "اشتراكهم بيخلص خلال أسبوع.")}</p><button type="button" className="adm-button primary" disabled={busy} onClick={() => void remind()}>{t("Remind them", "فكّرهم")}</button></section>}
    {error ? <AdminError message={error} onRetry={() => void load()} /> : loading && !rows.length ? <PageSkeleton variant="list" label={t("Loading", "بيحمّل")} /> : rows.length ? <section aria-busy={loading}>
      <h2 className="adm-total">{count(total, "person", "people", "شخص|أشخاص")}</h2>
      <ul className="adm-rows adm-people-list">{rows.map((target) => <li key={target.id}><button type="button" onClick={() => setAccountId(target.id)}>
        <span className="adm-avatar" aria-hidden="true">{initialsOf(target.full_name)}</span><div><b>{target.full_name}</b><p>{detail(target)}</p></div>
        {target.status !== "ACTIVE" ? <em className={target.status === "PENDING_VERIFICATION" ? "wait" : "bad"}>{target.status === "SUSPENDED" ? t("Suspended", "موقوف") : target.status === "DEACTIVATED" ? t("Deactivated", "مقفول") : t("Email not confirmed", "الإيميل مش متأكد")}</em> : target.has_pending_device_request ? <em className="wait">{t("Device request", "طلب جهاز")}</em> : null}
        <FiChevronRight aria-hidden="true" /></button></li>)}</ul>
      {totalPages > 1 && <nav className="adm-pager" aria-label={t("Pages", "الصفحات")}><button type="button" className="adm-button" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t("Back", "السابق")}</button><span>{t(`Page ${page} of ${totalPages}`, `صفحة ${page} من ${totalPages}`)}</span><button type="button" className="adm-button" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>{t("Next", "التالي")}</button></nav>}
    </section> : <p>{search ? t("Nobody matches this search in this group.", "مفيش حد بالاسم ده في المجموعة دي.") : t("Nobody is in this group.", "مفيش حد في المجموعة دي.")}</p>}

    <AdminSheet open={Boolean(account)} title={account?.full_name || ""} subtitle={account?.email} avatar={account ? initialsOf(account.full_name) : ""} onClose={() => setAccountId(null)}>{account && <>
      {account.role === "STUDENT" && <StudentFacts key={account.id} id={account.id} />}
      {account.role === "STUDENT" && account.has_pending_device_request && <section className="adm-banner"><p>{t("Wants to use a new device.", "عايز يستخدم جهاز جديد.")}</p><button type="button" className="adm-button primary" onClick={() => { setAccountId(null); void openDeviceAccess(account); }}>{t("Review request", "راجع الطلب")}</button></section>}
      <ul className="adm-menu">
        {account.role === "STUDENT" && account.status === "ACTIVE" && <li><button type="button" disabled={busy} onClick={() => void remind(account)}><FiBell aria-hidden="true" />{t("Send a study reminder", "ابعت تذكير بالمذاكرة")}</button></li>}
        <li><Link href={`/admin/audit?user_id=${encodeURIComponent(account.id)}`}><FiClock aria-hidden="true" />{t("See everything they did", "شوف كل اللي عمله")}</Link></li>
        {account.role === "STUDENT" && <li><button type="button" onClick={() => { setAccountId(null); void openDeviceAccess(account); }}><FiSmartphone aria-hidden="true" />{t("Manage devices", "الأجهزة")}</button></li>}
        {account.status === "ACTIVE" && account.email_verified && <li><button type="button" disabled={busy} onClick={() => void resetPassword(account)}><FiKey aria-hidden="true" />{t("Send a password reset", "ابعت تغيير باسورد")}</button></li>}
        {account.id !== user?.id && (account.status === "ACTIVE" ? <li><button type="button" className="danger" data-phase5-confirmed="true" disabled={busy} onClick={() => void changeStatus(account, "SUSPENDED")}><FiSlash aria-hidden="true" />{t("Suspend account", "وقف الحساب")}</button></li> : <>
          <li><button type="button" disabled={busy} onClick={() => void changeStatus(account, "ACTIVE")}><FiUnlock aria-hidden="true" />{t("Turn account back on", "رجّع الحساب")}</button></li>
          <li><button type="button" className="danger" data-phase5-confirmed="true" disabled={busy} onClick={() => void removeUser(account)}><FiTrash2 aria-hidden="true" />{t("Delete account", "امسح الحساب")}</button></li>
        </>)}
      </ul>
      <details className="adm-details"><summary>{t("Account details", "بيانات الحساب")}<FiChevronDown aria-hidden="true" /></summary><dl>
        <div><dt>{t("Phone", "التليفون")}</dt><dd dir="ltr">{account.phone_number || t("None", "مفيش")}</dd></div>
        {account.role === "STUDENT" && <><div><dt>{t("Student number", "رقم الطالب")}</dt><dd>{account.student_number || t("None", "مفيش")}</dd></div><div><dt>{t("Semester", "الترم")}</dt><dd>{account.current_semester || t("None", "مفيش")}</dd></div></>}
        {account.role === "INSTRUCTOR" && account.office_location && <div><dt>{t("Office", "المكتب")}</dt><dd>{account.office_location}</dd></div>}
        {account.role === "SYSTEM_ADMIN" && <><div><dt>{t("Employee number", "رقم الموظف")}</dt><dd>{account.employee_number || t("None", "مفيش")}</dd></div><div><dt>{t("Can manage other admins", "يقدر يتحكم في الأدمن")}</dt><dd>{account.is_super_admin ? t("Yes", "أيوه") : t("No", "لأ")}</dd></div></>}
        <div><dt>{t("Joined", "سجّل")}</dt><dd>{date(account.created_at)}</dd></div>
        <div><dt>{t("Last sign-in", "آخر دخول")}</dt><dd>{account.last_login_at ? date(account.last_login_at) : t("Never", "ولا مرة")}</dd></div>
        {account.forensic_code && <div><dt>{t("Leak tracing code", "كود تتبع التسريب")}</dt><dd>{account.forensic_code}</dd></div>}
      </dl></details>
    </>}</AdminSheet>

    <Modal title={deviceUser ? `Devices of ${deviceUser.full_name}` : "Devices"} open={Boolean(deviceUser)} onClose={() => { setDeviceUser(null); setDeviceAccess(null); }} wide>
      <div className="admin-import-workspace">
        {deviceAccessLoading ? <PageSkeleton variant="list" label="Loading trusted device access" /> : deviceAccess ? <>
          <section className="admin-import-summary">
            <FiSmartphone />
            <div>
              <h3>Two devices included</h3>
              <p>The first two browser devices get access automatically. Additional devices need approval to replace a selected trusted device; the other device keeps access.</p>
            </div>
          </section>
          <div className="role-form-grid">
            <section>
              <h3>Trusted device</h3>
              {deviceAccess.devices.filter((item) => item.status === "ACTIVE").length ? deviceAccess.devices.filter((item) => item.status === "ACTIVE").map((item) => <div key={item.id} className="admin-import-result complete">
                <h3>{item.device_label || "Approved browser device"}</h3>
                <p><b>Enrolled:</b> {new Date(item.created_at).toLocaleString()}</p>
                <p><b>Last seen:</b> {item.last_seen_at ? new Date(item.last_seen_at).toLocaleString() : "Never after enrollment"}</p>
                <p><b>Last IP:</b> {item.last_ip || "Not recorded"}</p>
              </div>) : <p>No active trusted device is enrolled. The student&apos;s next verified login can establish the initial device.</p>}
            </section>
            <section>
              <h3>Pending replacement request</h3>
              {deviceAccess.requests.filter((item) => item.status === "PENDING").length ? deviceAccess.requests.filter((item) => item.status === "PENDING").map((item) => <div key={item.id} className="admin-import-result partial">
                <h3>{item.device_label || "New browser device"}</h3>
                <p><b>Requested:</b> {new Date(item.requested_at).toLocaleString()}</p>
                <p><b>IP:</b> {item.ip_address || "Not recorded"}</p>
                <footer>
                  <button className="pp-button secondary" type="button" disabled={busy} onClick={() => void rejectDeviceRequest(item.id)}>Reject</button>
                  {deviceAccess.devices.some(device => device.status === "ACTIVE") && <label>Device to replace
                    <select aria-label={`Device to replace for ${item.device_label || item.client_device_id}`} disabled={busy} value={replacementDevices[item.id] || (deviceAccess.devices.filter(device => device.status === "ACTIVE").length === 1 ? deviceAccess.devices.find(device => device.status === "ACTIVE")!.id : "")} onChange={event => setReplacementDevices(current => ({ ...current, [item.id]: event.target.value }))}>
                      <option value="">Choose a trusted device</option>
                      {deviceAccess.devices.filter(device => device.status === "ACTIVE").map(device => <option key={device.id} value={device.id}>{device.device_label || device.client_device_id}</option>)}
                    </select>
                  </label>}
                  <button className="pp-button" type="button" disabled={busy || (deviceAccess.devices.filter(device => device.status === "ACTIVE").length >= 2 && !deviceAccess.devices.some(device => device.status === "ACTIVE" && device.id === replacementDevices[item.id]))} onClick={() => void approveDeviceRequest(item.id)}>{deviceAccess.devices.some(device => device.status === "ACTIVE") ? "Approve & replace device" : "Approve device"}</button>
                </footer>
              </div>) : <p>No pending device change request.</p>}
            </section>
          </div>
          {deviceAccess.requests.some((item) => item.status !== "PENDING") && <section>
            <h3>Recent request history</h3>
            <div className="role-table-scroll"><table className="role-table"><thead><tr><th>Device</th><th>Status</th><th>Requested</th><th>Reviewed</th></tr></thead><tbody>{deviceAccess.requests.filter((item) => item.status !== "PENDING").map((item) => <tr key={item.id}><td><small>{item.device_label || item.client_device_id}</small></td><td><Status value={item.status} /></td><td><small>{new Date(item.requested_at).toLocaleString()}</small></td><td><small>{item.reviewed_at ? new Date(item.reviewed_at).toLocaleString() : "—"}</small></td></tr>)}</tbody></table></div>
          </section>}
        </> : <ErrorState description="Device-access information is unavailable." onRetry={() => void refreshDeviceAccess()} />}
        <footer><button className="pp-button secondary" type="button" onClick={() => { setDeviceUser(null); setDeviceAccess(null); }}>Close</button><button className="pp-button secondary" type="button" disabled={deviceAccessLoading} onClick={() => void refreshDeviceAccess()}><FiRefreshCw /> Refresh</button></footer>
      </div>
    </Modal>

    <Modal title="Add a person" open={createOpen} onClose={() => setCreateOpen(false)} wide><p className="adm-modal-note">Adding many people at once? <button type="button" className="adm-text-button" onClick={() => { setCreateOpen(false); setImportOpen(true); }}>Import a list</button></p><form className="role-form" onSubmit={createUser}><div className="role-form-grid"><label>Full name<input required value={draft.full_name} onChange={(event) => setDraft((current) => ({ ...current, full_name: event.target.value }))} /></label><label>Email<input required type="email" value={draft.email} onChange={(event) => setDraft((current) => ({ ...current, email: event.target.value }))} /></label><label>Phone number<input required placeholder="+201000000000" value={draft.phone_number} onChange={(event) => setDraft((current) => ({ ...current, phone_number: event.target.value }))} /></label><label>Initial password<input required minLength={8} type="password" value={draft.password} onChange={(event) => setDraft((current) => ({ ...current, password: event.target.value }))} /></label><label>Role<select value={draft.role} onChange={(event) => setDraft((current) => ({ ...current, role: event.target.value as UserRole }))}><option value="STUDENT">Student</option><option value="INSTRUCTOR">Instructor</option><option value="SYSTEM_ADMIN">System administrator</option></select></label>{draft.role === "STUDENT" && <><label>Student number<input required value={draft.student_number || ""} onChange={(event) => setDraft((current) => ({ ...current, student_number: event.target.value }))} /></label><label>Current semester<input required min={1} type="number" value={draft.current_semester || 1} onChange={(event) => setDraft((current) => ({ ...current, current_semester: Number(event.target.value) }))} /></label></>}{draft.role === "INSTRUCTOR" && <><label>Specialization<input value={draft.specialization || ""} onChange={(event) => setDraft((current) => ({ ...current, specialization: event.target.value }))} /></label><label>Office location<input value={draft.office_location || ""} onChange={(event) => setDraft((current) => ({ ...current, office_location: event.target.value }))} /></label></>}{draft.role === "SYSTEM_ADMIN" && <><label>Employee number<input required value={draft.employee_number || ""} onChange={(event) => setDraft((current) => ({ ...current, employee_number: event.target.value }))} /></label><label className="role-checkbox"><input type="checkbox" checked={Boolean(draft.is_super_admin)} onChange={(event) => setDraft((current) => ({ ...current, is_super_admin: event.target.checked }))} /> Grant super-administrator authority</label></>}</div><footer><button className="pp-button secondary" type="button" onClick={() => setCreateOpen(false)}>Cancel</button><button className="pp-button" disabled={busy} type="submit">{busy ? "Creating…" : "Create account"}</button></footer></form></Modal>

    <Modal title="Import a list" open={importOpen} onClose={() => setImportOpen(false)} wide><div className="admin-import-workspace"><section className="admin-import-drop"><FiFileText /><h3>Choose a CSV file</h3><p>Start from the template and keep its column names. Up to 100 people at a time; rows with a problem are listed and the rest are still added.</p><div><button className="pp-button secondary" type="button" onClick={downloadTemplate}><FiDownload /> Download template</button><button className="pp-button" type="button" onClick={() => fileInput.current?.click()}><FiUpload /> Choose CSV</button><input ref={fileInput} hidden type="file" accept=".csv,text/csv" onChange={(event) => { const file = event.target.files?.[0]; if (file) void parseImport(file); }} /></div></section>
      {importValidation.length > 0 && <section className="admin-import-errors"><FiAlertTriangle /><div><h3>Fix these CSV issues</h3><ul>{importValidation.slice(0, 20).map((issue) => <li key={issue}>{issue}</li>)}</ul>{importValidation.length > 20 && <p>And {importValidation.length - 20} more.</p>}</div></section>}
      {importRows.length > 0 && !importValidation.length && <><section className="admin-import-summary"><FiCheckCircle /><div><h3>{importRows.length} valid rows ready</h3><p>{importRows.filter((item) => item.role === "STUDENT").length} students, {importRows.filter((item) => item.role === "INSTRUCTOR").length} doctors, {importRows.filter((item) => item.role === "SYSTEM_ADMIN").length} administrators</p></div></section><div className="admin-import-preview"><table className="role-table"><thead><tr><th>#</th><th>Name</th><th>Email</th><th>Role</th><th>Profile</th></tr></thead><tbody>{importRows.slice(0, 15).map((item, index) => <tr key={`${item.email}-${index}`}><td>{index + 1}</td><td>{item.full_name}</td><td>{item.email}</td><td><Status value={item.role} /></td><td><small>{item.role === "STUDENT" ? `${item.student_number}, semester ${item.current_semester}` : item.role === "INSTRUCTOR" ? item.specialization || "No specialization" : item.employee_number}</small></td></tr>)}</tbody></table>{importRows.length > 15 && <p>Preview shows the first 15 of {importRows.length} rows.</p>}</div></>}
      {importResult && <section className={`admin-import-result ${importResult.error_count ? "partial" : "complete"}`}><h3>{importResult.created_count} added, {importResult.error_count} failed</h3>{importResult.errors.length > 0 && <ul>{importResult.errors.map((item) => <li key={`${item.index}-${item.email}`}><b>Row {item.index + 2}, {item.email}</b><span>{item.error}</span></li>)}</ul>}</section>}
      <footer><button className="pp-button secondary" type="button" onClick={() => setImportOpen(false)}>Close</button><button className="pp-button" type="button" disabled={!importRows.length || Boolean(importValidation.length) || busy} onClick={() => void importUsers()}>{busy ? "Importing…" : `Import ${importRows.length || ""} users`}</button></footer>
    </div></Modal>
  </main></ProductShell>;
}

function StudentFacts({ id }: { id: string }) {
  const { t, date, ago, number } = useAdminText();
  const { data, error, reload } = useAdminData<StudentSummary>(`/admin/insights/students/${id}`);
  if (error) return <AdminError message={error} onRetry={reload} />;
  if (!data) return <PageSkeleton variant="list" label={t("Loading", "بيحمّل")} />;
  const access = data.access || [];
  const ending = access.find((item) => item.expires_at)?.expires_at;
  return <dl className="adm-facts">
    <div><dt>{t("Last studied", "آخر مذاكرة")}</dt><dd>{data.last_studied_at ? ago(data.last_studied_at) : t("Not yet", "لسه")}</dd></div>
    {data.answered > 0 && <div><dt>{t("Correct answers", "إجابات صح")}</dt><dd>{t(`${Math.round((data.correct / data.answered) * 100)}% of ${number(data.answered)}`, `${number(Math.round((data.correct / data.answered) * 100))}٪ من ${number(data.answered)}`)}</dd></div>}
    {data.paid_at && <div><dt>{t("Last paid", "آخر دفع")}</dt><dd>{date(data.paid_at)}</dd></div>}
    <div><dt>{t("Access", "الاشتراك")}</dt><dd>{!access.length ? t("None", "مفيش") : ending ? `${t("Until", "لحد")} ${date(ending)}` : t("No end date", "مالوش نهاية")}</dd></div>
    {data.favourite_course && <div><dt>{t("Studies most", "أكتر مادة")}</dt><dd>{data.favourite_course}</dd></div>}
    <div><dt>{t("Devices", "الأجهزة")}</dt><dd>{t(`${data.devices} of ${data.max_devices}`, `${number(data.devices)} من ${number(data.max_devices)}`)}</dd></div>
  </dl>;
}
