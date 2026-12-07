"use client";

import Link from "next/link";
import { FiArrowLeft, FiArrowRight, FiCheck, FiRefreshCw, FiBookOpen, FiCloud, FiShield, FiUsers } from "react-icons/fi";
import { Brand, Field, icons } from "./ui";
import { apiRequest, ApiError } from "@/lib/api";
import { getOrCreateDeviceIdentity } from "@/lib/device-identity";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useUx } from "./ux-provider";
import { useAuth } from "./auth-provider";
import type { GoogleOnboardingResult } from "./auth-provider";
import { GoogleSignInButton } from "./google-sign-in-button";
import { SemesterPicker } from "./semester-picker";
import { authDestination, authLink } from "@/lib/auth-destination";
import "./connected-journey.css";
import "./public-flow-refinement.css";
import { AuthMotion } from "./auth-motion";
import { AuthJourneyContext, AuthAppearance } from "./auth-journey-context";
import { useLocale } from "./locale-provider";
import "./content-protection.css";


const registrationProof=[
  {Icon:FiShield,title:"Secure & Private",copy:"One-time email codes protect account activation"},
  {Icon:FiBookOpen,title:"For Medical Students",copy:"Built specially for your journey"},
  {Icon:FiCloud,title:"Device Protected",copy:"Your account stays bound to your approved browser"},
  {Icon:FiUsers,title:"Structured Learning",copy:"Courses, questions, notes, and review"},
];

const ARAB_COUNTRY_CODES=[
  {code:"+20",label:"Egypt",flag:"🇪🇬"},
  {code:"+966",label:"Saudi Arabia",flag:"🇸🇦"},
  {code:"+971",label:"UAE",flag:"🇦🇪"},
  {code:"+965",label:"Kuwait",flag:"🇰🇼"},
  {code:"+974",label:"Qatar",flag:"🇶🇦"},
  {code:"+973",label:"Bahrain",flag:"🇧🇭"},
  {code:"+968",label:"Oman",flag:"🇴🇲"},
  {code:"+962",label:"Jordan",flag:"🇯🇴"},
  {code:"+961",label:"Lebanon",flag:"🇱🇧"},
  {code:"+964",label:"Iraq",flag:"🇮🇶"},
  {code:"+963",label:"Syria",flag:"🇸🇾"},
  {code:"+970",label:"Palestine",flag:"🇵🇸"},
  {code:"+967",label:"Yemen",flag:"🇾🇪"},
  {code:"+212",label:"Morocco",flag:"🇲🇦"},
  {code:"+213",label:"Algeria",flag:"🇩🇿"},
  {code:"+216",label:"Tunisia",flag:"🇹🇳"},
  {code:"+218",label:"Libya",flag:"🇱🇾"},
  {code:"+249",label:"Sudan",flag:"🇸🇩"},
  {code:"+252",label:"Somalia",flag:"🇸🇴"},
  {code:"+253",label:"Djibouti",flag:"🇩🇯"},
  {code:"+269",label:"Comoros",flag:"🇰🇲"},
  {code:"+222",label:"Mauritania",flag:"🇲🇷"},
] as const;

const GOOGLE_ONBOARDING_KEY="mdp_google_onboarding";

function readGoogleOnboarding():GoogleOnboardingResult|null{
  try{
    const raw=sessionStorage.getItem(GOOGLE_ONBOARDING_KEY);
    if(!raw)return null;
    const parsed=JSON.parse(raw) as GoogleOnboardingResult;
    return parsed?.requires_onboarding===true&&Boolean(parsed.onboarding_token)&&Boolean(parsed.profile?.email)?parsed:null;
  }catch{return null;}
}

function normalizePhone(countryCode:string,localNumber:string):string|null{
  const nationalDigits=localNumber.replace(/\D/g,"").replace(/^0+/,"");
  const normalized=`${countryCode}${nationalDigits}`;
  return /^\+[1-9]\d{7,14}$/.test(normalized)?normalized:null;
}

export function RegisterPage() {
  const router=useRouter();
  const {startNavigation}=useUx();
  const [step,setStep]=useState(1);
  const [loginHref,setLoginHref]=useState("/login");
  const busyRef=useRef(false);
  const headingRef=useRef<HTMLHeadingElement>(null);
  const focusStepHeading=useRef(false);
  const {googleLogin,completeGoogleSignup,user,loading:authLoading}=useAuth();
  const {locale}=useLocale();
  const [form,setForm]=useState({full_name:"",email:"",password:"",confirm_password:"",current_semester:"1"});
  const [phoneCountry,setPhoneCountry]=useState("+20");
  const [phoneLocal,setPhoneLocal]=useState("");
  const [googleOnboarding,setGoogleOnboarding]=useState<GoogleOnboardingResult|null>(null);

  const resolveErrorMessage = useCallback((cause: unknown, fallback: string) => {
    if (cause instanceof ApiError && cause.status === 409 && cause.problem?.error === "ACTIVE_SESSION_EXISTS") {
      return locale === "ar"
        ? "أنت مسجّل الدخول بالفعل على جهاز آخر. سجّل الخروج من ذلك الجهاز للمتابعة، أو تواصل مع مسؤول النظام لتحرير جلستك."
        : "You are already signed in on another device. Sign out on that device to continue, or contact an administrator to release your session.";
    }
    if (cause instanceof Error) return cause.message;
    return fallback;
  }, [locale]);

  const [accepted,setAccepted]=useState(false);
  const [loading,setLoading]=useState(false);
  const [googleLoading,setGoogleLoading]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const update=(key:keyof typeof form)=>(event:React.ChangeEvent<HTMLInputElement>)=>{
    const raw=event.target.value;
    setForm(current=>({...current,[key]:key==="current_semester"?raw.replace(/\D/g,"").slice(0,1):raw}));
  };

  useEffect(()=>{
    if(!authLoading&&user){startNavigation();router.replace(authDestination(user.role));return;}
    setLoginHref(authLink("/login"));
    const selected=new URL(authLink("/register"),window.location.origin).searchParams.get("semester");
    if(selected&&/^[1-8]$/.test(selected))setForm(current=>({...current,current_semester:selected}));
    const stored=readGoogleOnboarding();
    if(stored){
      setGoogleOnboarding(stored);
      setStep(2);
      setForm(current=>({...current,full_name:stored.profile.full_name,email:stored.profile.email,password:"",confirm_password:""}));
    }
  },[authLoading,router,user,startNavigation]);

  async function submit(){
    if(busyRef.current||authLoading||user)return;
    setError(null);
    const phoneNumber=normalizePhone(phoneCountry,phoneLocal);
    const semester=Number.parseInt(form.current_semester,10);
    if(!phoneNumber){setError("Enter a valid phone number for the selected country.");return;}
    if(!Number.isInteger(semester)||semester<1||semester>8){setError("Current semester must be a number from 1 to 8.");return;}
    if(!accepted){setError("You must agree to the Terms of Service and Privacy Policy.");return;}
    if(!googleOnboarding&&form.password!==form.confirm_password){setError("Passwords do not match.");return;}
    busyRef.current=true;
    setLoading(true);
    try{
      if(googleOnboarding){
        const account=await completeGoogleSignup({
          onboarding_token:googleOnboarding.onboarding_token,
          phone_number:phoneNumber,
          current_semester:semester,
        });
        sessionStorage.removeItem(GOOGLE_ONBOARDING_KEY);
        startNavigation();router.replace(authDestination(account.role));
      }else{
        const identity=await getOrCreateDeviceIdentity();
        await apiRequest<{message:string}>("/auth/signup",{method:"POST",body:{
          full_name:form.full_name.trim(),
          email:form.email.trim(),
          phone_number:phoneNumber,
          password:form.password,
          role:"STUDENT",
          current_semester:semester,
          device_id:identity.deviceId,
          device_public_key_jwk:identity.publicKeyJwk,
          device_label:identity.deviceLabel,
          device_registration_signature:await identity.signRegistrationProof(),
        }});
        const target=authLink("/login");
        const next=new URLSearchParams(target.split("?")[1]||"").get("next");
        startNavigation();router.push(`/verify-email?email=${encodeURIComponent(form.email)}${next?`&next=${encodeURIComponent(next)}`:""}`);
      }
    }catch(cause){setError(resolveErrorMessage(cause, "Unable to create your account. Please try again."));}
    finally{busyRef.current=false;setLoading(false);}
  }

  const handleGoogleCredential=useCallback(async(credential:string)=>{
    if(authLoading||googleLoading)return;
    setGoogleLoading(true);setError(null);
    try{
      const result=await googleLogin(credential);
      if("requires_onboarding" in result){
        sessionStorage.setItem(GOOGLE_ONBOARDING_KEY,JSON.stringify(result));
        setGoogleOnboarding(result);
        setStep(2);
        setForm(current=>({...current,full_name:result.profile.full_name,email:result.profile.email,password:"",confirm_password:""}));
      }else{
        startNavigation();router.replace(authDestination(result.role));
      }
    }catch(cause){setError(resolveErrorMessage(cause, "Google sign-up could not be started."));}
    finally{setGoogleLoading(false);}
  },[authLoading,googleLoading,googleLogin,resolveErrorMessage,router,startNavigation]);

  const checks=[{label:"At least 8 characters",met:form.password.length>=8},{label:"Upper and lower case letters",met:/[A-Z]/.test(form.password)&&/[a-z]/.test(form.password)},{label:"At least one number",met:/\d/.test(form.password)}];
  useLayoutEffect(()=>{
    if(focusStepHeading.current){
      focusStepHeading.current=false;
      headingRef.current?.focus();
    }
  },[step]);
  function changeStep(next:number){focusStepHeading.current=true;setError(null);setStep(next);}
  function continueAccount(event:React.FormEvent<HTMLFormElement>){event.preventDefault();if(!name){setError("Enter your full name.");return;}if(!checks.every(check=>check.met)){setError("Use 8 or more characters with upper and lower case letters and a number.");return;}if(form.password!==form.confirm_password){setError("Passwords do not match.");return;}changeStep(2);}
  const name=form.full_name.trim();
  return <main className="registration-page reference-register auth-motion-page" data-auth-motion-root>
    <AuthMotion variant="register"/>
    <section className="registration-story auth-motion-story">
      <Brand prefetch={false}/>
      <figure className="auth-organ-visual lungs-story-image">
        <img src="/media/register-lungs-reference.webp" alt="Luminous respiratory system anatomy illustration" width={1122} height={1402} decoding="async" fetchPriority="low"/>
      </figure>
    </section>
    <section className="registration-form-side auth-motion-form">
      <div className="registration-card">
        <div className="registration-top"><Link prefetch={false} href="/"><FiArrowLeft/> Back to home</Link><AuthAppearance/><span>Already registered? <Link prefetch={false} href={loginHref}>Log in</Link></span></div>
        <div className="registration-content">
          <div className="journey-auth legacy-register-controls">
        <AuthJourneyContext/><ol className="journey-stepper" aria-label="Account setup"><li aria-current={step===1?"step":undefined}><span>{step===2?<FiCheck/>:1}</span> Account</li><li aria-current={step===2?"step":undefined}><span>2</span> Study profile</li></ol>
        <h1 ref={headingRef} tabIndex={-1}>{step===1?"Build your study space":`Make it yours${name?`, ${name.split(/\s+/)[0]}`:""}.`}</h1>
        <p className="journey-auth-description">{step===1?"Create your account. Then choose where your learning begins.":"Add your required phone number and select your current semester."}</p>
        {step===1?<>
          <GoogleSignInButton onCredential={handleGoogleCredential} disabled={authLoading||loading||googleLoading}/><div className="journey-or">or use email</div>
          <form className="journey-form" onSubmit={continueAccount} aria-busy={googleLoading}>
            <Field label="Full name" icon={icons.User} placeholder="Your full name" value={form.full_name} onChange={update("full_name")} required autoComplete="name"/>
            <Field label="Email address" icon={icons.Mail} placeholder="you@example.com" type="email" value={form.email} onChange={update("email")} required autoComplete="email"/>
            <Field label="Password" icon={icons.Lock} placeholder="Create a password" type="password" value={form.password} onChange={update("password")} required minLength={8} autoComplete="new-password"/>
            <ul className="journey-password-checks" aria-label="Password requirements">{checks.map(check=><li key={check.label} className={check.met?"met":""}><FiCheck/><span>{check.label}<span className="sr-only">{check.met?" — met":" — not met"}</span></span></li>)}</ul>
            <Field label="Confirm password" icon={icons.Lock} placeholder="Repeat your password" type="password" value={form.confirm_password} onChange={update("confirm_password")} required minLength={8} autoComplete="new-password"/>
            {error&&<p className="form-error" role="alert">{error}</p>}<button className="journey-button" disabled={authLoading||googleLoading}>Continue <FiArrowRight/></button><small>Next: phone number and semester</small>
          </form>
        </>:<form className="journey-form" onSubmit={event=>{event.preventDefault();void submit();}} aria-busy={loading}>
          <div className="journey-account-summary"><div><strong>{form.full_name}</strong><span>{form.email}</span>{googleOnboarding&&<small>Connected with Google</small>}</div>{!googleOnboarding&&<button type="button" onClick={()=>changeStep(1)}>Edit account</button>}</div>
          <label className="journey-phone"><span>Phone number <small>Required</small></span><div><select value={phoneCountry} onChange={event=>setPhoneCountry(event.target.value)} aria-label="Country calling code" disabled={loading}>{ARAB_COUNTRY_CODES.map(country=><option key={country.label} value={country.code}>{country.code} · {country.label}</option>)}</select><input type="tel" inputMode="tel" autoComplete="tel-national" aria-label="Local phone number" placeholder="Enter local number" value={phoneLocal} onChange={event=>setPhoneLocal(event.target.value)} required maxLength={22} disabled={loading}/></div><small>Choose your country code and enter your mobile number.</small></label>
          <SemesterPicker value={Number(form.current_semester)} onChange={semester=>setForm(current=>({...current,current_semester:String(semester)}))}/>
          <label className="journey-terms"><input type="checkbox" required checked={accepted} onChange={event=>setAccepted(event.target.checked)}/><span>I agree to the <Link prefetch={false} href="/terms" target="_blank" rel="noopener">Terms of Service</Link> and <Link prefetch={false} href="/privacy" target="_blank" rel="noopener">Privacy Policy</Link>.</span></label>
          {error&&<p className="form-error" role="alert">{error}</p>}<div className="journey-form-actions"><button className="journey-button" disabled={loading||authLoading||googleLoading}>{loading?<><FiRefreshCw className="journey-spin"/> Creating account…</>:<>Create account <FiArrowRight/></>}</button>{!googleOnboarding&&<button type="button" disabled={loading} onClick={()=>changeStep(1)}>Back</button>}</div>
        </form>}
        {googleLoading&&<p role="status">Verifying your Google account…</p>}
        <p className="journey-legal-note">Course content is for your personal study. <Link prefetch={false} href="/terms">View content-use terms</Link>.</p>

          </div>
          <footer className="registration-proof-strip auth-motion-footer">
            {registrationProof.map(({Icon,title,copy})=><div key={title}><Icon/><b>{title}</b><small>{copy}</small></div>)}
          </footer>
        </div>
      </div>
    </section>
  </main>;
}
