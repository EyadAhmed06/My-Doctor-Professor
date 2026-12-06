"use client";
import { useEffect, useState } from "react";
import { FiArrowRight, FiBookOpen } from "react-icons/fi";
import { safeAuthDestination } from "@/lib/auth-destination";
import { ThemeToggle } from "./app-theme";
import { useLocale } from "./locale-provider";

export function AuthAppearance() { return <ThemeToggle iconOnly/>; }

export function AuthJourneyContext() {
  const [context,setContext]=useState<string|null>(null);
  const {locale}=useLocale();
  useEffect(()=>{
    const params=new URLSearchParams(window.location.search);
    const next=safeAuthDestination(params.get("next"));
    const semester=params.get("semester") || (next ? new URL(next,window.location.origin).searchParams.get("semester") : null);
    if(semester&&/^[1-8]$/.test(semester))setContext(locale==="ar"?`الفصل الدراسي ${semester}`:`Semester ${semester}`);
    else if(next)setContext(locale==="ar"?"محتواك المختار":"Your selected learning");
  },[locale]);
  if(!context)return null;
  return <div className="auth-destination-note"><FiBookOpen aria-hidden="true"/><div><small>{locale==="ar"?"بعد تسجيل الدخول":"CONTINUE TO"}</small><b>{context}</b></div><FiArrowRight aria-hidden="true"/></div>;
}
