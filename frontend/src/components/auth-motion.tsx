"use client";
export type AuthMotionVariant = "login" | "register" | "verify" | "forgot" | "reset";
/** Entry motion lives in CSS and never blocks interaction or waits for window.load. */
export function AuthMotion({variant}:{variant:AuthMotionVariant}) { void variant; return null; }
