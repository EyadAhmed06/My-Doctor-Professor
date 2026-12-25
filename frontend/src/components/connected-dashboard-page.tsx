"use client";
import Link from 'next/link';
import {DashboardPearlPreview} from './dashboard-pearl-preview';
import {useCallback,useEffect,useState} from 'react';
import {FiArrowRight,FiBookOpen,FiCalendar,FiCheckSquare,FiLayers,FiStar} from 'react-icons/fi';
import {useAuth} from './auth-provider';
import {useLocale} from './locale-provider';
import {ErrorState,PageSkeleton} from './async-state';
import {TeachingIdentity} from './teaching-identity';
import {StudyFlame} from './study-flame';
import {bundleHref,dateKey,sessionHref,sessionTitle,type LearningBundle,type StudyCalendar,type StudySession} from './student-learning-model';

export function ConnectedDashboardPage(){
 const {user,request}=useAuth();const {translate,locale}=useLocale();
 const [bundles,setBundles]=useState<LearningBundle[]>([]),[sessions,setSessions]=useState<StudySession[]>([]),[resume,setResume]=useState<LearningBundle|null>(null);
 const [loading,setLoading]=useState(true),[error,setError]=useState<string|null>(null),[planError,setPlanError]=useState(false);
 const load=useCallback(async()=>{
  if(!user)return;setLoading(true);setError(null);setPlanError(false);
  const results=await Promise.allSettled([request<LearningBundle[]>('/bundles/mine'),request<StudyCalendar>(`/study-plan/calendar?from=${dateKey()}&to=${dateKey()}`)]);
  const [learning,plan]=results;
  if(learning.status==='fulfilled'){
   const rows=learning.value.filter(b=>b.status!=='ARCHIVED');setBundles(rows);
   let last:string|null=null;try{last=localStorage.getItem(`mdp:last-bundle:${user.id}`);}catch{}
   setResume(rows.find(b=>b.accessible!==false&&!b.read_only&&(b.id===last||b.slug===last))||rows.find(b=>b.accessible!==false&&!b.read_only)||null);
  }else setError(learning.reason instanceof Error?learning.reason.message:'Unable to load your learning.');
  if(plan.status==='fulfilled')setSessions(plan.value.data||[]);else setPlanError(true);
  setLoading(false);
 },[request,user]);
 useEffect(()=>{void load();},[load]);
 const firstName=(user?.fullName||user?.full_name||'').split(/\s+/)[0];
 const planned=sessions.filter(s=>s.status==='PLANNED');
 return <main className="student-home student-surface">
  <header className="student-page-title"><div><span className="student-kicker">{new Date().toLocaleDateString(locale==='ar'?'ar-EG':undefined,{weekday:'long',month:'long',day:'numeric'})}</span><h1>{translate('Your study desk')}{firstName?<span>, {firstName}</span>:null}</h1><p>{translate('One place to learn, practise, and pick up where you left off.')}</p></div><StudyFlame/></header>
  {error&&<ErrorState title={translate('Your learning could not load')} description={error} onRetry={()=>void load()}/>}
  {loading?<PageSkeleton variant="cards" label={translate('Loading your learning')}/>:<>
   <div className="student-home-lead">
    <section className="student-continue" aria-label={translate('Continue learning')}><span className="student-kicker">{translate('PICK UP YOUR LEARNING')}</span><TeachingIdentity name={resume?.title||'Curriculum'}/><h2>{resume?.title||translate('Find your next course')}</h2><p>{resume?.description||translate('Your courses, lectures, questions and resources stay together inside My Learning.')}</p><Link className="student-primary" href={resume?bundleHref(resume):'/bundles'}>{translate(resume?'Continue learning':'Open My Learning')}<FiArrowRight/></Link></section>
    <section className="student-today" aria-label={translate('Today’s plan')}><header><div><FiCalendar/><h2>{translate('Today’s plan')}</h2></div><Link href="/study-plan">{translate('View plan')}<FiArrowRight/></Link></header>
     {planError?<p>{translate('Your plan is unavailable right now.')} <Link href="/study-plan">{translate('Try again')}</Link></p>:planned.length?planned.slice(0,3).map(item=><div className="student-today-item" key={item.id}><span className="student-session-symbol">{item.itemType==='LECTURE'?<FiBookOpen/>:item.itemType==='QUESTIONS'?<FiCheckSquare/>:<FiLayers/>}</span><div><b>{translate(sessionTitle(item))}</b><small>{item.itemType==='REST'?translate('Time off is part of your plan'):`${item.durationMinutes} ${translate('min')}`}</small></div>{item.itemType!=='REST'&&<Link href={sessionHref(item)} aria-label={`${translate('Open')} ${sessionTitle(item)}`}><FiArrowRight/></Link>}</div>):<div className="student-plan-empty"><p>{translate('No sessions planned for today.')}</p><span>{translate('Choose your study days and time. We’ll turn them into a schedule you can adjust.')}</span><Link href="/study-plan">{translate('Set up my plan')}<FiArrowRight/></Link></div>}
    </section>
   </div>
   <section className="student-start-points" aria-label={translate('Study tools')}>{[{href:'/assessments',Icon:FiCheckSquare,title:'Build a practice session',detail:'Pick the lectures or topics you want to work on.'},{href:'/studio',Icon:FiStar,title:'Revisit saved questions',detail:'Return to questions you flagged or found difficult.'},{href:'/flashcards',Icon:FiLayers,title:'Review your flashcards',detail:'Work through your own review queue.'}].map(({href,Icon,title,detail})=><Link href={href} key={href}><Icon/><div><h3>{translate(title)}</h3><p>{translate(detail)}</p></div><FiArrowRight/></Link>)}</section>
   <DashboardPearlPreview/>
   <section className="student-learning-library" aria-label={translate('My Learning')}><header><div><span className="student-kicker">{translate('YOUR LIBRARY')}</span><h2>{translate('My Learning')}</h2></div><Link href="/bundles">{translate('View all')}<FiArrowRight/></Link></header>
    {bundles.length?<div className="student-learning-grid">{bundles.slice(0,6).map(bundle=><Link className="student-learning-tile" href={bundleHref(bundle)} key={bundle.id}><TeachingIdentity name={bundle.title}/><small>{translate('Semester')} {bundle.semesterNumber||bundle.semester_number||'—'}{bundle.accessible===false?` · ${translate('Access required')}`:bundle.read_only?` · ${translate('Read-only')}`:''}</small><h3>{bundle.title}</h3><span>{translate('Open learning')}<FiArrowRight/></span></Link>)}</div>:<p className="student-empty-state">{translate('Your bundles will appear here when you join or receive access to them.')} <Link href="/bundles">{translate('Explore bundles')}</Link></p>}
   </section>
  </>}
 </main>;
}
