"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import type { IconType } from "react-icons";
import { scopedTeachingHref, teachingDestinations, useTeachingScope } from "./teaching-scope";
import { TeachingContextBar } from "./teaching-context-bar";
import "./instructor-workspace.css";
import "./instructor-refinement.css";
import "./connected-teaching.css";
import "./instructor-navigation.css";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FiBookOpen, FiLayers, FiCheckSquare, FiStar, FiClipboard, FiEdit3, FiFileText, FiCalendar,
  FiGrid, FiHelpCircle, FiMessageSquare,
  FiUsers,
  FiShield,
  FiChevronsLeft,
  FiChevronsRight,
  FiBell,
  FiChevronDown,
  FiLogOut,
  FiMenu,
  FiSearch,
  FiSettings,
  FiX,
  FiPlusSquare,
} from "react-icons/fi";
import { apiAssetUrl } from "@/lib/api";
import { ThemeToggle } from "./app-theme";
import { BrandLockup } from "./brand";
import { useAuth, type UserRole } from "./auth-provider";
const CommandPalette = dynamic(() => import("./command-palette").then(module => module.CommandPalette), { ssr: false });
import { PageSkeleton } from "./async-state";
import { helperText, useLectureHelperOpen } from "./lecture-helper-model";
import { useLocale } from "./locale-provider";
import {
  MobileRoleDock,
  WorkspaceBreadcrumbs,
} from "./phase-five-ux";

import { useUx } from "./ux-provider";
import { useWorkspaceContinuity } from "./workspace-continuity";
import "./content-protection.css";
import "./admin-workspace-redesign.css";
import "./student-experience.css";
import "./staff-workspace.css";
import "./mobile-workspace-refinement.css";
import { feedbackText } from "./feedback-model";
import { NotificationInbox } from "./notification-inbox";

type NavItem = { label: string; href: string; Icon?: IconType };
type NotificationPreview = {
  id: string;
  title: string;
  message: string;
  target_url: string | null;
  notification_type: string;
  status: "READ" | "UNREAD";
  created_at: string;
};
type Page<T> = { data: T[]; total_pages?: number };

const studentNav: NavItem[] = [
  { label: "Today", href: "/dashboard", Icon: FiGrid },
  { label: "My Learning", href: "/bundles", Icon: FiBookOpen },
  { label: "Questions", href: "/assessments", Icon: FiCheckSquare },
  { label: "Mock Exams", href: "/past-exams", Icon: FiClipboard },
  { label: "Flashcards", href: "/flashcards", Icon: FiLayers },
  { label: "Essay Cases", href: "/essay-practice", Icon: FiEdit3 },
  { label: "Studio", href: "/studio", Icon: FiStar },
  { label: "Notebook", href: "/notebook", Icon: FiFileText },
  { label: "Study Plan", href: "/study-plan", Icon: FiCalendar },
];
const instructorContentPaths = new Set(["/instructor/questions", "/instructor/essay-cases", "/instructor/flashcards", "/resources/upload"]);
const practicePaths = new Set(["/assessments", "/past-exams", "/flashcards", "/essay-practice", "/lecture-helper"]);

const instructorNav: NavItem[] = teachingDestinations.map(item => ({ label: item.label, href: item.href, Icon: item.Icon }));

const adminNav: NavItem[] = [
  { label: "Overview", href: "/admin", Icon: FiGrid },
  { label: "Users", href: "/admin/users", Icon: FiUsers },
  { label: "Feedback & support", href: "/admin/feedback", Icon: FiMessageSquare },
  { label: "Lecture flashcards", href: "/lecture-helper", Icon: FiPlusSquare },
  { label: "Audit", href: "/admin/audit", Icon: FiShield },
  { label: "Settings", href: "/settings", Icon: FiSettings },
];

function navigationFor(role: UserRole): NavItem[] {
  if (role === "SYSTEM_ADMIN") return adminNav;
  if (role === "INSTRUCTOR") return instructorNav;
  return studentNav;
}

function homeFor(role: UserRole): string {
  if (role === "SYSTEM_ADMIN") return "/admin";
  if (role === "INSTRUCTOR") return "/instructor";
  return "/dashboard";
}

function isNavActive(path: string, href: string) {
  if (href === "/admin" || href === "/instructor" || href === "/dashboard") return path === href;
  return path === href || path.startsWith(`${href}/`);
}

function workspaceLabel(path: string, items: NavItem[]) {
  const match = [...items].sort((left, right) => right.href.length - left.href.length).find(item => isNavActive(path, item.href));
  if (match) return match.label;
  if (path.startsWith("/notifications")) return "Notifications";
  if (path.startsWith("/settings")) return "Settings";
  if (path.startsWith("/shortcuts")) return "Keyboard shortcuts";
  if (path.startsWith("/dashboard")) return "Dashboard";
  return "Workspace";
}

export function ProductShell({ children, search = "Search cases, topics, or concepts" }: { children: React.ReactNode; search?: string }) {
  const path = usePathname();
  const { scope: teachingScope } = useTeachingScope();
  const router = useRouter();
  const { translate, locale } = useLocale();
  const { startNavigation, notify, confirm } = useUx();
  const { user, loading, logout, request } = useAuth();
  const [open, setOpen] = useState(false);
  const [adminCollapsed, setAdminCollapsed] = useState(false);
  useEffect(() => { try { setAdminCollapsed(localStorage.getItem("mdp:admin-sidebar-collapsed") === "true"); } catch {} }, []);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewPage, setPreviewPage] = useState(1);
  const [previewHasMore, setPreviewHasMore] = useState(false);
  const practiceRef = useRef<HTMLDetailsElement>(null);
  const contentRef = useRef<HTMLDetailsElement>(null);
  const [preview, setPreview] = useState<NotificationPreview[]>([]);
  const [unread, setUnread] = useState(0);
  const profileRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);
  const notificationsButtonRef = useRef<HTMLButtonElement>(null);
  const nav = useMemo(() => navigationFor(user?.role || "STUDENT"), [user?.role]);
  const helperOpen = useLectureHelperOpen();
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  useWorkspaceContinuity(path, translate(workspaceLabel(path, nav)));

  const loadUnread = useCallback(async () => {
    if (!user) return;
    try {
      setUnread((await request<{ count: number }>("/notifications/unread/count")).count);
    } catch {
      setUnread(0);
    }
  }, [request, user]);

  const loadPreview = useCallback(async (page = 1) => {
    if (!user) return;
    setPreviewLoading(true);
    try {
      const result = await request<Page<NotificationPreview>>(`/notifications?limit=20&page=${page}`);
      if (!Array.isArray(result.data)) throw new Error("Unexpected notification response.");
      setPreview(current => page === 1 ? result.data : [...current, ...result.data.filter(item => !current.some(existing => existing.id === item.id))]);
      setPreviewPage(page);
      setPreviewHasMore(result.total_pages ? page < result.total_pages : result.data.length === 20);
    } catch (cause) {
      notify({ title: translate("Could not load notifications"), description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally { setPreviewLoading(false); }
  }, [notify, request, translate, user]);

  useEffect(() => {
    if (!loading && !user) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [loading, path, router, user]);

  useEffect(() => {
    void loadUnread();
    const interval=window.setInterval(() => { if(document.visibilityState==='visible') void loadUnread(); },60_000);
    const refreshWhenVisible=() => { if(document.visibilityState==='visible') void loadUnread(); };
    document.addEventListener('visibilitychange',refreshWhenVisible);
    window.addEventListener('focus',loadUnread);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange',refreshWhenVisible);
      window.removeEventListener('focus',loadUnread);
    };
  }, [loadUnread]);

  useEffect(() => {
    const refresh = () => {
      void loadUnread();
      if (notificationsOpen) void loadPreview();
    };
    window.addEventListener("mdp:notifications-changed", refresh);
    return () => window.removeEventListener("mdp:notifications-changed", refresh);
  }, [loadPreview, loadUnread, notificationsOpen]);

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setPaletteOpen(value => !value); return; }
      if (event.key === "Escape" && practiceRef.current) practiceRef.current.open = false;
      if (event.key === "Escape" && contentRef.current) contentRef.current.open = false;

    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  useEffect(() => {
    // Public/auth route transitions temporarily lock body scrolling. When this
    // persistent authenticated shell mounts, do not inherit a stale lock from
    // the page that just unmounted (mobile browsers may then only pan the visual
    // viewport with a two-finger gesture).
    document.body.style.removeProperty("overflow");
    document.body.style.removeProperty("touch-action");
  }, []);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    const navigation = document.getElementById("product-navigation");
    navigation?.querySelector<HTMLButtonElement>(".pp-nav-close")?.focus();
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      if (event.key !== "Tab" || !navigation) return;
      const focusable = [...navigation.querySelectorAll<HTMLElement>('a[href],button,summary')].filter(node=>node.getClientRects().length && !node.hasAttribute("disabled"));
      const first=focusable[0],last=focusable[focusable.length-1];
      if (event.shiftKey && document.activeElement===first) { event.preventDefault();last?.focus(); }
      else if (!event.shiftKey && document.activeElement===last) { event.preventDefault();first?.focus(); }
    };
    window.addEventListener("keydown", close);
    return () => {
      document.body.style.removeProperty("overflow");
      window.removeEventListener("keydown", close);
      document.querySelector<HTMLButtonElement>(".pp-menu")?.focus();
    };
  }, [open]);

  useEffect(() => {
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (contentRef.current && !contentRef.current.contains(target)) contentRef.current.open = false;
      if (practiceRef.current && !practiceRef.current.contains(target)) practiceRef.current.open = false;
      if (profileOpen && !profileRef.current?.contains(target)) setProfileOpen(false);
      if (notificationsOpen && !notificationsRef.current?.contains(target)) setNotificationsOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (profileOpen) {
        setProfileOpen(false);
        profileButtonRef.current?.focus();
      }
      if (notificationsOpen) {
        setNotificationsOpen(false);
        notificationsButtonRef.current?.focus();
      }
    }
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", escape);
    };
  }, [notificationsOpen, profileOpen]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("notifications") === "1") { setNotificationsOpen(true); void loadPreview(); }
  }, [loadPreview]);

  async function deletePreview(item: NotificationPreview) {
    try {
      await request(`/notifications/${item.id}`, { method: "DELETE" });
      setPreview(current => current.filter(row => row.id !== item.id));
      void loadUnread();
    } catch (cause) { notify({title:translate("Could not delete notification"),description:cause instanceof Error?cause.message:undefined,tone:"error"}); }
  }

  async function markPreviewRead(item: NotificationPreview) {
    if (item.status === "READ") return;
    setPreview(current => current.map(value => value.id === item.id ? { ...value, status: "READ" } : value));
    setUnread(value => Math.max(0, value - 1));
    try {
      await request(`/notifications/${item.id}`, { method: "PUT" });
      window.dispatchEvent(new Event("mdp:notifications-changed"));
    } catch {
      setPreview(current => current.map(value => value.id === item.id ? { ...value, status: "UNREAD" } : value));
      setUnread(value => value + 1);
    }
  }

  async function markAllPreviewRead() {
    const previous = preview;
    setPreview(current => current.map(item => ({ ...item, status: "READ" })));
    setUnread(0);
    try {
      await request("/notifications/mark-read", { method: "PUT" });
      window.dispatchEvent(new Event("mdp:notifications-changed"));
    } catch (cause) {
      setPreview(previous);
      void loadUnread();
      notify({ title: translate("Could not mark notifications as read"), description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    }
  }

  async function openNotification(item: NotificationPreview) {
    void markPreviewRead(item);
    if (item.target_url?.startsWith("/") && !item.target_url.startsWith("//")) {
      setNotificationsOpen(false);
      startNavigation();
      router.push(item.target_url);
    }
  }

  async function confirmLogout() {
    const accepted = await confirm({
      title: "Log out?",
      description: "Your current session on this device will end. Unsaved form changes may be lost.",
      confirmLabel: "Log out",
      cancelLabel: "Cancel",
      tone: "danger",
    });
    if (!accepted) return;
    setProfileOpen(false);

    startNavigation();
    void logout();
    router.replace("/login");
  }

  if (loading || !user) {
    return <main className="product-auth-loading"><PageSkeleton variant="workspace" label={translate("Loading your workspace")} /></main>;
  }

  const displayName = user.fullName || user.full_name || user.email;
  const roleLabel = translate(user.role === "SYSTEM_ADMIN" ? "System Administrator" : user.role === "INSTRUCTOR" ? "Instructor" : "Medical Student");
  const initials = displayName.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  const profileImage = apiAssetUrl(user.profilePictureUrl);

  function navigate(href: string) {
    setProfileOpen(false);

    setNotificationsOpen(false);
    startNavigation();
    router.push(href);
  }

  const avatar = <span className="avatar-fallback">{profileImage ? <img src={profileImage} alt="" /> : initials}</span>;

  const teaching = user.role === "INSTRUCTOR" && (path.startsWith("/instructor") || path === "/bundles" || path === "/resources/upload");
  const admin = user.role === "SYSTEM_ADMIN";
  return <div className={admin ? `product-app admin-workspace-shell ${adminCollapsed ? "admin-sidebar-collapsed" : ""}` : user.role === "INSTRUCTOR" ? "product-app instructor-teaching-shell instructor-workspace-v2" : user.role === "STUDENT" ? "product-app student-workspace-shell student-workspace-v2" : "product-app"}>
    <a className="pp-skip-to-content" href="#workspace-main">{translate("Skip to main content")}</a>
    <header className="pp-topbar">
      <BrandLockup className="pp-brand" href={homeFor(user.role)} />
      <button className="pp-menu" onClick={() => setOpen(true)} aria-label={translate("Open menu")} aria-expanded={open} aria-controls="product-navigation"><FiMenu /></button>
      {open && <button className="pp-mobile-overlay" type="button" aria-label={translate("Close navigation")} onClick={() => setOpen(false)} />}
      <nav id="product-navigation" className={open ? "open" : ""} style={open ? { display: "flex", visibility: "visible", transform: "translateX(0)", pointerEvents: "auto" } : undefined} aria-label="Primary navigation">
        <div className="pp-drawer-heading"><span>{translate(roleLabel)}</span><b>{displayName}</b></div>
        <button className="pp-nav-close" type="button" onClick={() => setOpen(false)} aria-label={translate("Close menu")}><FiX /></button>
        {user.role === "STUDENT" ? <>
          {nav.filter(item => item.href === "/dashboard" || item.href === "/bundles").map(item => <Link key={item.href} prefetch={false} href={item.href} aria-current={isNavActive(path,item.href) || item.href === "/bundles" && path === "/learn" ? "page" : undefined} onClick={()=>setOpen(false)}>{item.Icon&&<item.Icon className="pp-nav-icon" aria-hidden="true"/>}<span>{translate(item.label)}</span></Link>)}
          <details ref={practiceRef} className="student-practice-menu"><summary className={practicePaths.has(path)?"active":""}><FiCheckSquare className="pp-nav-icon" aria-hidden="true"/><span>{translate("Practice")}</span><FiChevronDown/></summary><div>{nav.filter(item=>practicePaths.has(item.href)).map(item=><Link key={item.href} prefetch={false} href={item.href} aria-current={isNavActive(path,item.href)?"page":undefined} onClick={()=>{setOpen(false);if(practiceRef.current)practiceRef.current.open=false;}}>{item.Icon&&<item.Icon/>}{translate(item.label)}</Link>)}{helperOpen && <Link prefetch={false} href="/lecture-helper" aria-current={isNavActive(path,"/lecture-helper")?"page":undefined} onClick={()=>{setOpen(false);if(practiceRef.current)practiceRef.current.open=false;}}><FiPlusSquare aria-hidden="true"/><span>{helperText(locale,"Lecture flashcards")}</span></Link>}</div></details>
          {nav.filter(item=>!["/dashboard","/bundles"].includes(item.href)&&!practicePaths.has(item.href)).map(item=><Link key={item.href} prefetch={false} href={item.href} aria-current={isNavActive(path,item.href)?"page":undefined} onClick={()=>setOpen(false)}>{item.Icon&&<item.Icon className="pp-nav-icon" aria-hidden="true"/>}<span>{translate(item.label)}</span></Link>)}
        </> : user.role === "INSTRUCTOR" ? <>
          {nav.filter(item=>item.href==='/instructor'||item.href==='/instructor/courses').map(item=><Link key={item.href} prefetch={false} href={scopedTeachingHref(item.href,teachingScope)} aria-current={isNavActive(path,item.href)?'page':undefined} onClick={()=>{setOpen(false);if(path!==item.href)startNavigation();}}>{item.Icon&&<item.Icon className="pp-nav-icon" aria-hidden="true"/>}<span>{translate(item.label)}</span></Link>)}
          <Link prefetch={false} href={scopedTeachingHref("/instructor/questions",teachingScope)} aria-current={[...instructorContentPaths].some(href=>isNavActive(path,href))?"page":undefined} onClick={()=>{setOpen(false);startNavigation();}}><FiLayers className="pp-nav-icon" aria-hidden="true"/><span>{translate("Teaching content")}</span></Link>
          {nav.filter(item=>item.href==='/instructor/assessments'||item.href==='/bundles').map(item=><Link key={item.href} prefetch={false} href={scopedTeachingHref(item.href,teachingScope)} aria-current={isNavActive(path,item.href)?'page':undefined} onClick={()=>{setOpen(false);startNavigation();}}>{item.Icon&&<item.Icon className="pp-nav-icon" aria-hidden="true"/>}<span>{translate(item.label)}</span></Link>)}
        </> : nav.map(item => <Link key={item.href} prefetch={true} aria-current={isNavActive(path, item.href) ? "page" : undefined} className={isNavActive(path, item.href) ? "active" : ""} href={user.role === "INSTRUCTOR" ? scopedTeachingHref(item.href, teachingScope) : item.href} onClick={() => { if (path !== item.href) startNavigation(); if (open) setOpen(false); }}>{item.Icon && <item.Icon aria-hidden="true" />}<span>{translate(item.label)}</span></Link>)}
        {helperOpen && user.role === "INSTRUCTOR" && <Link prefetch={false} href="/lecture-helper" aria-current={isNavActive(path,"/lecture-helper")?"page":undefined} onClick={()=>setOpen(false)}><FiPlusSquare className="pp-nav-icon" aria-hidden="true"/><span>{helperText(locale,"Lecture flashcards")}</span></Link>}
        <div className="pp-drawer-tools">{user.role === "STUDENT" && <Link href="/support" onClick={()=>setOpen(false)}><FiHelpCircle/>{feedbackText(locale,"Help & support")}</Link>}{user.role === "STUDENT" && <Link href="/feedback" onClick={()=>setOpen(false)}><FiMessageSquare/>{feedbackText(locale,"Feedback & ideas")}</Link>}<button type="button" onClick={()=>{setOpen(false);openPalette();}}><FiSearch/>{translate("Search")}</button>{!admin&&<Link href="/settings" onClick={()=>setOpen(false)}><FiSettings/>{translate("Settings")}</Link>}</div>
      </nav>
      <button className="pp-search-command" type="button" onClick={openPalette} aria-label={`${translate("Open command palette")}. ${translate(search)}`}><FiSearch /><span>{translate(search)}</span><kbd>⌘ K</kbd></button>
      <div className="pp-profile">
        <ThemeToggle compact iconOnly />
        <div className="header-popover-anchor" ref={notificationsRef}>
        <button className="phase5-header-action mobile-header-notifications" ref={notificationsButtonRef} aria-label={locale === "ar" ? `${unread} إشعارات غير مقروءة` : `${unread} unread notifications`} aria-expanded={notificationsOpen} aria-haspopup="dialog" onClick={() => { const next = !notificationsOpen; setNotificationsOpen(next); setProfileOpen(false);  if (next) void loadPreview(); }}><FiBell />{unread > 0 && <i>{unread > 99 ? "99+" : unread}</i>}</button>
          {notificationsOpen && <NotificationInbox items={preview} unread={unread} locale={locale} loading={previewLoading} hasMore={previewHasMore} onLoadMore={() => void loadPreview(previewPage + 1)} onMarkAll={() => void markAllPreviewRead()} onClose={() => { setNotificationsOpen(false); notificationsButtonRef.current?.focus(); }} onDelete={items => { for (const item of items) void deletePreview(item); }} onOpen={items => { for (const item of items.slice(1)) void markPreviewRead(item); void openNotification(items[0]); }}/>}

        </div>
        <div className="header-popover-anchor profile-menu-anchor" ref={profileRef}>
          <button ref={profileButtonRef} className="profile-menu-trigger" type="button" aria-expanded={profileOpen} aria-haspopup="menu" onClick={() => { setProfileOpen(value => !value); setNotificationsOpen(false);  }}>{avatar}<span><b>{displayName}</b><small>{roleLabel}</small></span><FiChevronDown /></button>
          {profileOpen && <div className="header-popover profile-menu" role="menu"><div className="profile-menu-summary">{avatar}<div><b>{displayName}</b><small>{user.email}</small></div></div><button type="button" role="menuitem" onClick={() => navigate("/settings")}><FiSettings /> {translate("Settings")}</button>{user.role === "STUDENT" && <><button type="button" role="menuitem" onClick={() => navigate("/support?from=" + encodeURIComponent(path))}><FiHelpCircle /> {feedbackText(locale,"Help & support")}</button>{user.role === "STUDENT" && <button type="button" role="menuitem" onClick={() => navigate("/feedback?new=1&from=" + encodeURIComponent(path))}><FiMessageSquare /> {feedbackText(locale,"Share feedback")}</button>}</>}<div className="profile-theme-row"><span>{translate("Theme")}</span><ThemeToggle compact /></div><button className="danger" data-phase5-confirmed="true" type="button" role="menuitem" onClick={() => void confirmLogout()}><FiLogOut /> {translate("Log out")}</button></div>}
        </div>
      </div>
    </header>
    {admin && <aside className="admin-sidebar" aria-label={translate("Administration")}><nav aria-label={translate("Primary navigation")}>{adminNav.map(({label, href, Icon}) => <Link key={href} href={href} aria-label={translate(label)} title={translate(label)} aria-current={isNavActive(path,href) ? "page" : undefined} className={isNavActive(path,href) ? "active" : ""} onClick={() => { if (path !== href) startNavigation(); }}>{Icon && <Icon aria-hidden="true" />}<span className="admin-sidebar-label">{translate(label)}</span>{href === "/notifications" && unread > 0 && !adminCollapsed && <small>{unread}</small>}</Link>)}</nav><button type="button" aria-expanded={!adminCollapsed} aria-label={adminCollapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => { const next = !adminCollapsed; setAdminCollapsed(next); try { localStorage.setItem("mdp:admin-sidebar-collapsed",String(next)); } catch {} }}>{adminCollapsed ? <FiChevronsRight/> : <><FiChevronsLeft/><span>Collapse</span></>}</button></aside>}
    {teaching ? <TeachingContextBar /> : user.role !== "STUDENT" ? <WorkspaceBreadcrumbs path={path} role={user.role} /> : null}

    <div id="workspace-main" className="phase5-workspace-main" tabIndex={-1}>{children}</div>
    <MobileRoleDock path={path} role={user.role} />
    {paletteOpen && <CommandPalette open={paletteOpen} onOpen={openPalette} onClose={closePalette} role={user.role} />}
  </div>;
}

export function Panel({ title, action, children, className = "", id }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  return <section id={id} className={`pp-panel ${className}`}>{(title || action) && <header><h2>{title}</h2>{action}</header>}{children}</section>;
}

export function Progress({ value, tone = "teal" }: { value: number; tone?: "teal" | "violet" | "orange" }) {
  return <div className={`pp-progress ${tone}`}><i style={{ width: `${value}%` }} /></div>;
}
