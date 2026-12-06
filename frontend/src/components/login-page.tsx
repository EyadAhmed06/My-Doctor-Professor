"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { FiArrowLeft } from "react-icons/fi";
import { Brand, Field, icons, SubmitForm } from "./ui";
import { useAuth } from "./auth-provider";
import { GoogleSignInButton } from "./google-sign-in-button";
import { useAuthLink } from "./use-auth-link";
import { authDestination, authLink } from "@/lib/auth-destination";
import "./connected-journey.css";
import "./public-flow-refinement.css";
import { AuthJourneyContext, AuthAppearance } from "./auth-journey-context";
import { useUx } from "./ux-provider";
import { ApiError } from "@/lib/api";
import { useLocale } from "./locale-provider";
import "./content-protection.css";

const GOOGLE_ONBOARDING_KEY="mdp_google_onboarding";

function resolveAuthErrorMessage(cause: unknown, locale: "en" | "ar"): string {
  if (cause instanceof ApiError && cause.status === 403 && cause.problem?.error === "DEVICE_NOT_AUTHORIZED") {
    return locale === "ar"
      ? "هذا الجهاز غير معتمد لهذا الحساب. تم إرسال طلب تغيير الجهاز إلى مسؤول النظام للمراجعة."
      : "This device is not approved for this account. A device-change request was sent to the system administrator for review.";
  }
  if (cause instanceof ApiError && cause.status === 409 && cause.problem?.error === "ACTIVE_SESSION_EXISTS") {
    return locale === "ar"
      ? "أنت مسجّل الدخول بالفعل على جهاز آخر. سجّل الخروج من ذلك الجهاز للمتابعة، أو تواصل مع مسؤول النظام لتحرير جلستك."
      : "You are already signed in on another device. Sign out on that device to continue, or contact an administrator to release your session.";
  }
  if (cause instanceof Error) return cause.message;
  return locale === "ar"
    ? "تعذر تسجيل الدخول. تحقق من اتصالك وحاول مجددًا."
    : "Unable to sign in. Check your connection and try again.";
}

export function LoginPage(){
  const router=useRouter();
  const {startNavigation}=useUx();
  const forgotHref=useAuthLink("/forgot-password");
  const {login,googleLogin,user,loading:authLoading}=useAuth();
  const {locale}=useLocale();
  const [email,setEmail]=useState("");
  const [registerHref,setRegisterHref]=useState("/register");
  const [focus,setFocus]=useState(false);
  const [password,setPassword]=useState("");
  const [remember,setRemember]=useState(true);
  const [loading,setLoading]=useState(false);
  const [googleLoading,setGoogleLoading]=useState(false);
  const [error,setError]=useState<string|null>(null);

  useEffect(()=>{
    setRegisterHref(authLink("/register"));
    if(!authLoading&&user) { startNavigation();router.replace(authDestination(user.role)); }
  },[authLoading,router,user,startNavigation]);

  async function submit(){
    if(authLoading||user||loading||googleLoading)return;
    setLoading(true);setError(null);
    try { const account=await login({email:email.trim(),password,remember}); startNavigation();router.replace(authDestination(account.role)); }
    catch (cause) { setError(resolveAuthErrorMessage(cause, locale)); }
    finally { setLoading(false); }
  }

  const handleGoogleCredential=useCallback(async(credential:string)=>{
    if(authLoading||googleLoading)return;
    setGoogleLoading(true);setError(null);
    try{
      const result=await googleLogin(credential);
      if("requires_onboarding" in result){
        sessionStorage.setItem(GOOGLE_ONBOARDING_KEY,JSON.stringify(result));
        const link=authLink("/register");
        startNavigation();router.push(link+(link.includes("?")?"&":"?")+"provider=google");
      }else{
        startNavigation();router.replace(authDestination(result.role));
      }
    }catch(cause){
      setError(resolveAuthErrorMessage(cause, locale));
    }finally{
      setGoogleLoading(false);
    }
  },[authLoading,googleLoading,googleLogin,locale,router,startNavigation]);

  return <main className={`journey-auth journey-login${focus?" has-input-focus":""}`}>
    <header className="journey-auth-header"><Brand prefetch={false}/><div className="auth-header-tools"><AuthAppearance/><Link prefetch={false} href="/"><FiArrowLeft/> Back to home</Link></div></header>
    <div className="journey-login-layout"><aside className="journey-login-art"><img className="journey-dark-image" src="/media/auth-heart-contour.webp" alt="Anatomical heart illustration" width="420" height="530"/><img className="journey-light-image" src="/media/login-heart-light.webp" alt="" width="420" height="530"/><div className="auth-story-copy"><span>UNDERSTAND. PRACTISE. CONNECT.</span><h2>Your next session<br/>starts here.</h2><p>Courses, questions and clinical cases,<br/>together in your study space.</p></div></aside>
    <section className="journey-login-form" onFocusCapture={()=>setFocus(true)} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget))setFocus(false);}}>
      <span className="journey-eyebrow">YOUR STUDY SPACE</span><h1>Welcome back</h1><p className="journey-auth-description">{authLoading?"Restoring your session…":"Log in and continue where you were headed."}</p>
      <AuthJourneyContext/><SubmitForm className="journey-form" buttonText="Log in" pendingText="Signing in…" onSubmit={submit} loading={loading||authLoading||googleLoading} error={error}>
        <Field label="Email address" icon={icons.Mail} placeholder="you@example.com" type="email" value={email} onChange={event=>setEmail(event.target.value)} required autoComplete="email"/>
        <Field label="Password" icon={icons.Lock} placeholder="Your password" type="password" value={password} onChange={event=>setPassword(event.target.value)} required autoComplete="current-password"/>
        <div className="journey-login-options"><label className="journey-terms"><input type="checkbox" checked={remember} onChange={event=>setRemember(event.target.checked)}/><span>Keep me signed in</span></label><Link prefetch={false} href={forgotHref}>Forgot password?</Link></div>
      </SubmitForm>
      <div className="journey-or">or</div><GoogleSignInButton onCredential={handleGoogleCredential} disabled={authLoading||loading||googleLoading}/>{googleLoading&&<p role="status">Verifying your Google account…</p>}
      <p className="journey-switch"><Link prefetch={false} href="/support?topic=LOGIN">Need help signing in or approving a device?</Link></p><p className="journey-switch">New here? <Link prefetch={false} href={registerHref}>Create an account</Link></p><p className="journey-legal-note">Course content is for your personal study. <Link prefetch={false} href="/terms">View content-use terms</Link>.</p>
    </section></div></main>;
}
