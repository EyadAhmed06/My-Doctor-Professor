"use client";
import {useEffect,useState} from "react";
import {authLink} from "@/lib/auth-destination";
/** Keep server and initial client markup identical; query continuity is added after mount. */
export function useAuthLink(path:string){
  const [href,setHref]=useState(path);
  useEffect(()=>{setHref(authLink(path));},[path]);
  return href;
}
