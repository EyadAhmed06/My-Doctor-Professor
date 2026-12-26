"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { FiX } from "react-icons/fi";
import { useAuth } from "./auth-provider";
import { useLocale } from "./locale-provider";

/** Admin copy lives beside its markup so both languages change together. */
export function useAdminText() {
  const { locale } = useLocale();
  const t = useCallback((en: string, ar: string) => (locale === "ar" ? ar : en), [locale]);
  const tag = locale === "ar" ? "ar-EG" : "en-GB";
  const date = useCallback(
    (value: string | Date) => new Date(value).toLocaleDateString(tag, { day: "numeric", month: "short", year: "numeric" }),
    [tag],
  );
  const time = useCallback(
    (value: string | Date) => new Date(value).toLocaleTimeString(tag, { hour: "2-digit", minute: "2-digit" }),
    [tag],
  );
  const number = useCallback((value: number) => value.toLocaleString(tag), [tag]);
  /** "3 students". Arabic takes "singular|plural": the plural follows 2 to 10, the singular everything else. */
  const count = useCallback((value: number, one: string, many: string, ar: string) => {
    const [single, plural = single] = ar.split("|");
    const word = locale === "ar" ? (value >= 2 && value <= 10 ? plural : single) : value === 1 ? one : many;
    return `${value.toLocaleString(tag)} ${word}`;
  }, [locale, tag]);
  const ago = useCallback((value: string | Date) => {
    const days = Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000);
    if (days < 1) return t("today", "النهارده");
    if (days === 1) return t("yesterday", "امبارح");
    return t(`${days} days ago`, `من ${days.toLocaleString("ar-EG")} ${days <= 10 ? "أيام" : "يوم"}`);
  }, [t]);
  return { t, date, time, number, count, ago, locale };
}

export function useAdminData<T>(path: string | null) {
  const { request } = useAuth();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    void request<T>(path, { cache: "no-store", signal: controller.signal })
      .then((value) => { setData(value); setError(""); })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Request failed");
      });
    return () => controller.abort();
  }, [path, request, revision]);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  return { data, error, reload, setData };
}

/** Bottom sheet on a phone, side panel on a wider screen. */
export function AdminSheet({ open, title, subtitle, avatar, onClose, children }: {
  open: boolean; title: string; subtitle?: string; avatar?: string; onClose: () => void; children: React.ReactNode;
}) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = panel.current;
    node?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (event: KeyboardEvent) => {
      // A confirmation opened from the sheet owns the keyboard while it is up.
      if (document.querySelector(".phase5-confirm-backdrop,.role-modal-backdrop")) return;
      if (event.key === "Escape") close.current();
      if (event.key !== "Tab" || !node) return;
      const items = [...node.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),input,select,summary")].filter((item) => item.getClientRects().length);
      const first = items[0], last = items.at(-1);
      if (event.shiftKey && (document.activeElement === first || document.activeElement === node)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open]);
  const { t } = useAdminText();
  if (!open) return null;
  return <div className="adm-shade" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="adm-sheet" ref={panel} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}>
      <header>{avatar && <span className="adm-avatar large" aria-hidden="true">{avatar}</span>}<div><h2 id={id}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        <button type="button" className="adm-icon-button" aria-label={t("Close", "إغلاق")} onClick={onClose}><FiX /></button></header>
      {children}
    </section>
  </div>;
}

export function initialsOf(name: string) {
  return name.replace(/^Dr\.?\s+/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

export function AdminError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useAdminText();
  return <div className="adm-error" role="alert"><p>{t("This page could not load.", "الصفحة ماحمّلتش.")} {message}</p><button type="button" className="adm-button" onClick={onRetry}>{t("Try again", "جرّب تاني")}</button></div>;
}
