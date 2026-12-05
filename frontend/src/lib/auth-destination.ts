/** Keep only local destinations; never send credentials or users to an external redirect. */
export function safeAuthDestination(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\x00-\x20]/.test(value)) return null;
  try {
    const url = new URL(value, "https://mdp.local");
    if (url.origin !== "https://mdp.local" || /^\/(login|register|verify-email|forgot-password|reset-password)(\/|$)/.test(url.pathname)) return null;
    return url.pathname + url.search + url.hash;
  } catch { return null; }
}
export function authDestination(role?: string): string {
  const query = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("next");
  return safeAuthDestination(query) || (role === "INSTRUCTOR" ? "/instructor" : role === "SYSTEM_ADMIN" ? "/admin" : "/dashboard");
}
export function authLink(path: string): string {
  if (typeof window === "undefined") return path;
  const query = new URLSearchParams(window.location.search);
  const next = safeAuthDestination(query.get("next"));
  const semester = query.get("semester") || (next ? new URL(next, "https://mdp.local").searchParams.get("semester") : null);
  const params = new URLSearchParams();
  if (next) params.set("next", next);
  if (semester && /^[1-8]$/.test(semester)) params.set("semester", semester);
  return path + (params.size ? `?${params}` : "");
}
