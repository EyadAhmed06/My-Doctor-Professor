"use client";

import { apiBaseUrl } from "@/lib/api";
import { useEffect } from "react";
import { useAuth } from "./auth-provider";

const VISITOR_KEY = "mdp_visitor";
const DAY_KEY = "mdp_visitor_day";
const HAS_ACCOUNT = "account";

function send(body: { visitor_id: string; has_account?: boolean }) {
  return fetch(`${apiBaseUrl}/visits`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    credentials: "omit",
    keepalive: true,
  }).then((response) => response.ok, () => false);
}

/** A browser that signed in before this counter existed already holds a device identity. */
async function hasSignedInBefore() {
  const databases = await indexedDB.databases?.().catch(() => []);
  return Boolean(databases?.some((database) => database.name === "mdp-device-identity"));
}

/** Tells the owner how many people open the site without an account. Nothing personal is sent. */
export function VisitorCounter() {
  const { user, loading } = useAuth();
  const signedIn = Boolean(user);
  useEffect(() => {
    if (loading) return;
    void (async () => {
      try {
        const saved = localStorage.getItem(VISITOR_KEY);
        if (saved === HAS_ACCOUNT) return;
        if (signedIn) {
          if (!saved || await send({ visitor_id: saved, has_account: true })) localStorage.setItem(VISITOR_KEY, HAS_ACCOUNT);
          return;
        }
        if (navigator.webdriver || /bot|crawl|spider|headless/i.test(navigator.userAgent)) return;
        const day = new Date().toDateString();
        if (localStorage.getItem(DAY_KEY) === day) return;
        if (!saved && await hasSignedInBefore()) return;
        const visitor = localStorage.getItem(VISITOR_KEY) || crypto.randomUUID();
        if (visitor === HAS_ACCOUNT) return;
        localStorage.setItem(VISITOR_KEY, visitor);
        if (await send({ visitor_id: visitor })) localStorage.setItem(DAY_KEY, day);
      } catch {
        // Counting must never get in the visitor's way, for example when storage is blocked.
      }
    })();
  }, [loading, signedIn]);
  return null;
}
