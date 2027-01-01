"use client";

import { useAuth } from "./auth-provider";
import { Panel, ProductShell } from "./product-shell";
import { useEffect, useState } from "react";
import { FiArrowRight, FiBookOpen, FiClipboard } from "react-icons/fi";
import { useRouter } from "next/navigation";
import "./product-pages.css";
import "./academic-selector.css";
import "./student-questions.css";
import { PracticeNameField } from "./practice-name-field";
import { TeachingIdentity } from "./teaching-identity";
import "./student-experience.css";
import { weekLabel, weekSubtitle } from "@/lib/week-label";

type Bundle={id:string;slug?:string;title:string;accessible?:boolean;read_only?:boolean};
type Course={id:string;courseName:string;weeks:Week[];locked_weeks?:Array<{week_number:number;title?:string;showNumber?:boolean}>};
type PastExam={id:string;title:string;description:string|null;durationMinutes:number|null;totalMarks:string|null;testType:string;availableFrom:string|null;availableUntil:string|null};
type BundleContent={bundle:Bundle;courses:Course[];past_exams:PastExam[]};
type Topic={id:string;topicName:string;mcq_count:number;isLocked?:boolean};
type Lecture={isLocked?:boolean;id:string;title:string;lectureNumber:number;mcq_count:number;topics?:Topic[]};
type Week={isLocked?:boolean;id:string;title:string|null;weekNumber:number;showNumber?:boolean;lectures:Lecture[]};
type Generated={test:{id:string};attempt:{id:string};question_count:number};

function selectableTopics(lecture: Lecture) {
  return (lecture.topics ?? []).filter(topic => !topic.isLocked && topic.mcq_count > 0);
}

export function ConnectedAssessmentsPage(){
 const {request,user}=useAuth();const router=useRouter();
 const [bundles,setBundles]=useState<Bundle[]>([]),[bundleId,setBundleId]=useState(""),[bundleContent,setBundleContent]=useState<BundleContent|null>(null);
 const [practiceName,setPracticeName]=useState("");
 const [courseId,setCourseId]=useState("");
 const [selected,setSelected]=useState<string[]>([]),[selectedTopics,setSelectedTopics]=useState<string[]>([]),[difficulty,setDifficulty]=useState(""),[mode,setMode]=useState("TUTOR");
 const [loading,setLoading]=useState(true),[generating,setGenerating]=useState(false),[error,setError]=useState<string|null>(null),[tab,setTab]=useState<"bank"|"past"|"final">("bank");
 const bundleStorageKey = `mdp:last-bundle:${user?.id || "anonymous"}`;

 useEffect(() => {
   let active = true;
   void request<Bundle[]>("/bundles/mine").then(result => {
     if (!active) return;
     let remembered: string | null = null;
     try { remembered = localStorage.getItem(bundleStorageKey); } catch { /* best-effort */ }
     const canPractice = (bundle: Bundle) => bundle.accessible !== false && !bundle.read_only;
     const initial = result.find(bundle => canPractice(bundle) && (bundle.id === remembered || bundle.slug === remembered))
       ?? result.find(canPractice)
       ?? result.find(bundle => bundle.accessible !== false);
     setBundles(result);
     setBundleId(initial?.id ?? "");
     if (!initial) setLoading(false);
   }).catch(cause => {
     if (!active) return;
     setError(cause instanceof Error ? cause.message : "Unable to load your bundles.");
     setLoading(false);
   });
   return () => { active = false; };
 }, [bundleStorageKey, request]);

 useEffect(() => {
   if (!bundleId) return;
   let active = true;
   setLoading(true);
   setError(null);
   void request<BundleContent>(`/bundles/${bundleId}/content`).then(result => {
     if (!active) return;
     setBundleContent(result);
     setCourseId(result.courses[0]?.id ?? "");
   }).catch(cause => {
     if (active) setError(cause instanceof Error ? cause.message : "Unable to load bundle content.");
   }).finally(() => {
     if (active) setLoading(false);
   });
   return () => { active = false; };
 }, [bundleId, request]);

 function clearSelection() {
   setSelected([]);
   setSelectedTopics([]);
 }

 function changeBundle(id: string) {
   setLoading(true);
   setBundleContent(null);
   setCourseId("");
   clearSelection();
   setBundleId(id);
   try { localStorage.setItem(bundleStorageKey, id); } catch { /* best-effort */ }
 }

 const courses = bundleContent?.courses ?? [];
 const course = courses.find(item => item.id === courseId);
 const lockedWeeks: Week[] = (course?.locked_weeks ?? []).map(({ week_number, title, showNumber }) => ({
     id: `locked-${week_number}`, weekNumber: week_number, title: title ?? null, showNumber, isLocked: true, lectures: [],
 }));
 const weeks = [...(course?.weeks ?? []), ...lockedWeeks].sort((a, b) => a.weekNumber - b.weekNumber);
 const lectures = weeks.flatMap(week => week.lectures.map(lecture => ({ week, lecture })));
 const finalCoursePools = courses.map(course => {
   const eligible = course.weeks.filter(week => !week.isLocked).flatMap(week => week.lectures)
     .filter(lecture => !lecture.isLocked && lecture.mcq_count > 0);
   return { id: course.id, name: course.courseName, lectures: eligible, count: eligible.reduce((sum, lecture) => sum + lecture.mcq_count, 0) };
 });
 const finalLectures = finalCoursePools.flatMap(pool => pool.lectures);
 const finalReady=finalCoursePools.length===5&&finalCoursePools.every(course=>course.count>=40);
 const chosen = lectures.filter(({ week, lecture }) => !week.isLocked && !lecture.isLocked && selected.includes(lecture.id));
 const available = chosen.reduce((sum, { lecture }) => {
   const topics = selectableTopics(lecture);
   return sum + (topics.length
     ? topics.filter(topic => selectedTopics.includes(topic.id)).reduce((count, topic) => count + topic.mcq_count, 0)
     : lecture.mcq_count);
 }, 0);
 const totalAvailable = lectures.reduce((sum, { week, lecture }) =>
   sum + (week.isLocked || lecture.isLocked ? 0 : lecture.mcq_count), 0);
 const pastExamCount = bundleContent?.past_exams.length ?? 0;
 const weekCount = course?.weeks.length ?? 0;

 function lectureSelected(lecture: Lecture) {
   return selected.includes(lecture.id) && selectableTopics(lecture).every(topic => selectedTopics.includes(topic.id));
 }

 function updateSelection(scope: Lecture[], include: boolean) {
   const ids = scope.map(lecture => lecture.id);
   const topicIds = scope.flatMap(lecture => selectableTopics(lecture).map(topic => topic.id));
   setSelected(current => include ? [...new Set([...current, ...ids])] : current.filter(id => !ids.includes(id)));
   setSelectedTopics(current => include ? [...new Set([...current, ...topicIds])] : current.filter(id => !topicIds.includes(id)));
 }

 function toggleTopic(lecture: Lecture, topicId: string) {
   const remaining = selectedTopics.includes(topicId)
     ? selectedTopics.filter(id => id !== topicId)
     : [...selectedTopics, topicId];
   setSelectedTopics(remaining);
   setSelected(current => selectableTopics(lecture).some(topic => remaining.includes(topic.id))
     ? [...new Set([...current, lecture.id])]
     : current.filter(id => id !== lecture.id));
 }

 async function startPastExam(test:PastExam){setGenerating(true);setError(null);try{const attempt=await request<{id:string}>(`/tests/${test.id}/attempts`,{method:"POST",body:{test_mode:test.durationMinutes?"TIMED":"TUTOR"}});router.push(`/mock-exam/session?attempt=${attempt.id}&test=${test.id}&source=past-exams`);}catch(cause){setError(cause instanceof Error?cause.message:"Unable to start this past exam.");}finally{setGenerating(false);}}
 async function generate(final=false){const lectureIds=final?finalLectures.map(item=>item.id):chosen.map(({ lecture }) => lecture.id);const questionCount=final?200:Math.min(available,200);if(!lectureIds.length){setError("Select at least one lecture that contains questions.");return;}if(final&&!finalReady){setError("A final requires exactly five courses with at least 40 eligible five-option MCQs in each course.");return;}if(!final&&questionCount<1){setError("Select a lecture with eligible MCQs.");return;}setGenerating(true);setError(null);try{const result=await request<Generated>("/tests/practice/generate",{method:"POST",body:{title:(practiceName.trim() || `${chosen.length === 1 ? chosen[0].lecture.title : course?.courseName || "My practice"} · ${final ? "Final" : mode === "TUTOR" ? "Tutor practice" : "Timed practice"}`).slice(0,160),bundle_id:bundleId,lecture_ids:lectureIds,topic_ids:final?undefined:selectedTopics.length?selectedTopics:undefined,question_count:questionCount,difficulty:final?undefined:difficulty||undefined,test_mode:final?"TIMED":mode,duration_minutes:final?300:mode==="TIMED"?Math.ceil(questionCount*1.5):undefined}});router.push(`/mock-exam/session?attempt=${result.attempt.id}&test=${result.test.id}`);}catch(cause){setError(cause instanceof Error?cause.message:"Unable to generate this assessment.");}finally{setGenerating(false);}}
 return <ProductShell search="Search courses, weeks, or lectures"><main className="pp-page assessment-reference-page student-questions"><header className="assessment-reference-header"><div><span className="student-step-label">PRACTICE WORKSPACE</span><h1>Questions</h1><p>Open a week, select lectures or individual topics, then review your quiz settings.</p></div>{!loading && bundleId && <p className="question-inventory">{totalAvailable} available questions · {weekCount} published weeks · {pastExamCount} past exams</p>}</header>
  <div className="assessment-tabs"><button className={tab==="bank"?"active":""} onClick={()=>setTab("bank")}>Question Banks</button><button className={tab==="past"?"active":""} onClick={()=>setTab("past")}>Past Exams</button><button className={tab==="final"?"active":""} onClick={()=>setTab("final")}>Final Exam</button></div>
  {error&&<p className="form-error" role="alert">{error}</p>}{!loading&&!bundleId?<Panel title="No bundle access"><p>Join or receive a bundle before opening its question bank.</p></Panel>:loading?<div className="product-auth-loading">Loading your curriculum…</div>:tab==="past"?<div className="real-exams-layout"><div className="exam-grid">{bundleContent?.past_exams.length?bundleContent.past_exams.map(test=><Panel key={test.id} className="real-exam-card" title={test.title}><span className="pp-chip">{test.testType === "CUSTOM" ? test.durationMinutes ? "Timed practice" : "Tutor practice" : "Instructor exam"}</span><p>{test.description||"No description has been published."}</p><dl><div><dt>Duration</dt><dd>{test.durationMinutes?`${test.durationMinutes} minutes`:"Tutor mode"}</dd></div><div><dt>Total marks</dt><dd>{test.totalMarks||"Calculated from questions"}</dd></div></dl><button className="pp-button" disabled={generating||Boolean(bundleContent?.bundle.read_only)} onClick={()=>void startPastExam(test)}>{generating?"Starting…":test.testType === "CUSTOM" ? "Start practice" : "Start exam"}<FiArrowRight/></button></Panel>):<Panel title="No past exams published"><p>This bundle does not have a published past exam yet.</p></Panel>}</div><Panel title="Bundle access"><p>Only exams explicitly assigned to <b>{bundleContent?.bundle.title}</b> appear here. Expired bundles remain visible but cannot start new attempts.</p></Panel></div>:tab==="final"?<div className="final-questions-page"><Panel className="final-exam-hero"><span><FiClipboard/></span><div><small>COMPLETE SEMESTER ASSESSMENT</small><h1>Make a Final Exam</h1><p>Generate 200 questions: 40 from each of the five courses in this semester bundle.</p></div><aside><b>200</b><small>questions · 200 minutes</small><button disabled={generating||!finalReady||Boolean(bundleContent?.bundle.read_only)} className="pp-button" onClick={()=>void generate(true)}>{generating?"Generating…":"Start final exam"}<FiArrowRight/></button></aside></Panel>{!finalReady&&<Panel title="Final exam requirements"><p>A final needs exactly five courses with at least 40 eligible five-option MCQs in every course.</p>{finalCoursePools.map(course=><p key={course.id}><b>{course.name}:</b> {course.count} / 40 eligible MCQs</p>)}</Panel>}</div>:
  <div className="question-bank-layout"><aside className="academic-filter" id="practice-material" tabIndex={-1}><div className="filter-title"><span>1 · Choose your scope</span><button onClick={clearSelection}>Clear</button></div><label>Bundle<select value={bundleId} onChange={event=>changeBundle(event.target.value)}>{bundles.map(bundle=><option value={bundle.id} key={bundle.id} disabled={bundle.accessible === false}>{bundle.title}{bundle.read_only?" · read-only":""}</option>)}</select></label><label>Course<select value={courseId} onChange={event=>{setCourseId(event.target.value);clearSelection();}}>{courses.map(course=><option value={course.id} key={course.id}>{course.courseName}</option>)}</select></label><div className="practice-guide">
     <span role="status">{available ? `${Math.min(available,200)} MCQs · ${chosen.length} ${chosen.length===1?"lecture":"lectures"}` : "Open a week to choose questions"}</span>
     {available>0&&<a href="#practice-settings">Review setup <FiArrowRight/></a>}
   </div><div className="structure-tree academic-selection-tree">{course&&weeks.length===0&&<p>No available questions in this course.</p>}{weeks.map(week => {
      const eligible = week.isLocked ? [] : week.lectures.filter(lecture => !lecture.isLocked && lecture.mcq_count > 0);
      const checked = eligible.length > 0 && eligible.every(lectureSelected);
      const count = eligible.reduce((sum, lecture) => sum + lecture.mcq_count, 0);
      const selectedInWeek=eligible.filter(item=>selected.includes(item.id)).length;
      return <details className="academic-week" key={week.id}>
        <summary><span><b>{weekLabel(week)}</b>{weekSubtitle(week) && <small>{weekSubtitle(week)}</small>}</span><em>{week.isLocked ? "🔒 Locked" : selectedInWeek ? `${selectedInWeek} of ${eligible.length} lectures selected` : `${count} MCQs`}</em></summary>
        <label className="academic-select-all">
          <input type="checkbox" disabled={!eligible.length} checked={checked} onChange={() => updateSelection(eligible, !checked)} />
          Select all in this week
        </label>
        <div className="academic-lectures">
          {week.lectures.map(lecture => {
            const locked = week.isLocked || lecture.isLocked;
            const full = lectureSelected(lecture);
            return <div className="academic-lecture" key={lecture.id}>
              <label className="academic-choice academic-lecture-choice">
                <input type="checkbox" disabled={locked || !lecture.mcq_count} checked={full} onChange={() => updateSelection([lecture], !full)} />
                <span><b>{lecture.title}</b><small>Lecture {lecture.lectureNumber} · {locked ? "🔒 Locked" : `${lecture.mcq_count} MCQs`}</small></span>
              </label>
              <div className="academic-topics">
                {(lecture.topics ?? []).map(topic => <label className={`academic-choice ${topic.mcq_count ? "" : "academic-empty"}`} key={topic.id}>
                  <input type="checkbox" disabled={locked || topic.isLocked || !topic.mcq_count} checked={selectedTopics.includes(topic.id)} onChange={() => toggleTopic(lecture, topic.id)} />
                  <span><b>{topic.topicName}</b><small>{locked || topic.isLocked ? "🔒 Locked" : `${topic.mcq_count} MCQs`}</small></span>
                </label>)}
              </div>
            </div>;
          })}
        </div>
      </details>;
   })}</div></aside>
   <Panel id="practice-settings" className="quiz-builder" title="2 · Set up your practice">
     <a className="practice-back" href="#practice-material">{available?"Edit selection":"Choose material"}</a>{course && <div className="student-practice-context"><TeachingIdentity name={course.courseName} compact /><b>{course.courseName}</b></div>}{chosen.length > 0 && <div className="selected-scope">{chosen.map(({week,lecture})=><article key={lecture.id}><span><FiBookOpen/></span><div><small>{weekLabel(week)}</small><b>{lecture.title}</b><em>{selectableTopics(lecture).length ? selectableTopics(lecture).filter(t=>selectedTopics.includes(t.id)).reduce((sum,t)=>sum+t.mcq_count,0) : lecture.mcq_count} selected MCQs</em></div><button aria-label={`Remove ${lecture.title}`} onClick={() => updateSelection([lecture], false)}>×</button></article>)}</div>}<p>{available ? `${Math.min(available,200)} questions in this quiz · ${chosen.length} lectures selected` : "Select a lecture or topic to enable practice."}</p><PracticeNameField value={practiceName} onChange={setPracticeName} suggestion={`${chosen.length === 1 ? chosen[0].lecture.title : course?.courseName || "My practice"} · ${mode === "TUTOR" ? "Tutor" : "Timed"} practice`}/><label>Difficulty<select value={difficulty} onChange={event=>setDifficulty(event.target.value)}><option value="">Mixed</option><option>EASY</option><option>MEDIUM</option><option>HARD</option></select></label><label>Mode<select value={mode} onChange={event=>setMode(event.target.value)}><option value="TUTOR">Tutor</option><option value="TIMED">Timed</option></select></label><p className="mode-help">{mode==="TUTOR"?"See explanations after each answer.":"See results after you submit."}</p><button className="pp-button" disabled={generating||!course||!chosen.length||available<1||Boolean(bundleContent?.bundle.read_only)} onClick={()=>void generate()}>{generating?"Generating…":"Generate practice quiz"}<FiArrowRight/></button></Panel></div>}</main></ProductShell>;
}
