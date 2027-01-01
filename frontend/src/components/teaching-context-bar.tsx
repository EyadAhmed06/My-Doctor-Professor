"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { FiArrowLeft, FiBox, FiChevronRight, FiX, FiChevronDown } from "react-icons/fi";
import { emptyTeachingScope, scopedTeachingHref, teachingIdentities, teachingDestinations, useTeachingScope } from "./teaching-scope";
import { weekHeading, weekLabel } from "@/lib/week-label";

export function TeachingContextBar() {
  const pathname = usePathname();
  const { scope, course, courses, semesters, updateScope, loading, error, refresh } = useTeachingScope();
  const panelRef=useRef<HTMLDetailsElement>(null);
  const [courseSearch,setCourseSearch]=useState("");
  useEffect(()=>{
    function close(event:MouseEvent){if(panelRef.current&&!panelRef.current.contains(event.target as Node))panelRef.current.open=false;}
    function escape(event:KeyboardEvent){if(event.key==="Escape"&&panelRef.current?.open){panelRef.current.open=false;panelRef.current.querySelector("summary")?.focus();}}
    document.addEventListener("click",close);document.addEventListener("keydown",escape);
    return()=>{document.removeEventListener("click",close);document.removeEventListener("keydown",escape);};
  },[]);
  const semester = semesters.find(term => term.id === scope.semester_id);
  const week = course?.weeks?.find(item => item.id === scope.week_id);
  const lecture = week?.lectures?.find(item => item.id === scope.lecture_id)
    || course?.weeks?.flatMap(item => item.lectures || []).find(item => item.id === scope.lecture_id);
  const topic = lecture?.topics?.find(item => item.id === scope.topic_id);
  const crumbs = [
    ...(scope.bundle_id ? [{ label: "Bundle", Icon: FiBox, patch: { ...emptyTeachingScope, bundle_id: scope.bundle_id }, path: "/bundles" }] : []),
    ...(semester ? [{ label: `Semester ${semester.semesterNumber}`, Icon: teachingIdentities.semester, patch: { ...emptyTeachingScope, semester_id: semester.id }, path: "/instructor/courses" }] : []),
    ...(scope.course_id ? [{ label: course?.courseName || "Course", Icon: teachingIdentities.course, patch: { ...scope, week_id: "", lecture_id: "", topic_id: "" }, path: "/instructor/courses" }] : []),
    ...(week ? [{ label: weekLabel(week), Icon: teachingIdentities.week, patch: { ...scope, lecture_id: "", topic_id: "" }, path: "/instructor/courses" }] : []),
    ...(lecture ? [{ label: lecture.title, Icon: teachingIdentities.lecture, patch: { ...scope, topic_id: "" }, path: "/instructor/courses" }] : []),
    ...(topic ? [{ label: topic.topicName, Icon: teachingIdentities.topic, patch: scope, path: "/instructor/courses" }] : []),
  ];
  return <div className="journey-teaching-context"><section className="teaching-context-bar" aria-label="Current teaching context">
    <Link className="teaching-return" href={scopedTeachingHref("/instructor/courses", scope)}><FiArrowLeft /><span>Workspace</span></Link>
    <nav aria-label="Teaching location">{crumbs.map(({ label, Icon, patch, path }, index) =>
      <span key={label + index}>{index > 0 && <FiChevronRight aria-hidden="true" />}<Link href={scopedTeachingHref(path, patch)} onClick={event => { if (pathname === path) { event.preventDefault(); updateScope(patch); } }}><Icon aria-hidden="true" />{label}</Link></span>,
    )}</nav>
    {!crumbs.length&&<span className="journey-context-empty">All teaching content</span>}
    <details className="journey-context-switcher" ref={panelRef}><summary>Change context <FiChevronDown/></summary><div>
      <label>Find a course<input type="search" aria-label="Filter teaching destinations" value={courseSearch} onChange={event=>setCourseSearch(event.target.value)} placeholder="Course name or code"/></label>
      <label>Course<select aria-label="Teaching destination" value={scope.course_id} onChange={event=>updateScope({course_id:event.target.value,semester_id:courses.find(item=>item.id===event.target.value)?.semesterId||""})}><option value="">All courses</option>{courses.filter(item=>item.id===scope.course_id||`${item.courseName} ${item.courseCode}`.toLowerCase().includes(courseSearch.toLowerCase())).map(item=><option key={item.id} value={item.id}>{item.courseCode} · {item.courseName}</option>)}</select></label>
      {!courses.some(item=>`${item.courseName} ${item.courseCode}`.toLowerCase().includes(courseSearch.toLowerCase()))&&courseSearch&&<p>No courses match that search.</p>}
      <label>Week<select aria-label="Week scope" disabled={!scope.course_id||loading} value={scope.week_id} onChange={event=>updateScope({week_id:event.target.value})}><option value="">All weeks</option>{course?.weeks?.map(item=><option key={item.id} value={item.id}>{weekHeading(item)}</option>)}</select></label>
      <label>Lecture<select aria-label="Lecture scope" disabled={!scope.week_id||loading} value={scope.lecture_id} onChange={event=>updateScope({lecture_id:event.target.value})}><option value="">All lectures</option>{week?.lectures?.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
      <label>Topic<select aria-label="Topic scope" disabled={!scope.lecture_id||loading} value={scope.topic_id} onChange={event=>updateScope({topic_id:event.target.value})}><option value="">All topics</option>{lecture?.topics?.map(item=><option key={item.id} value={item.id}>{item.topicName}</option>)}</select></label>
      {loading&&<p role="status">Loading curriculum…</p>}{error&&<p role="alert">{error} <button onClick={refresh}>Retry</button></p>}
      <button className="pp-button" type="button" onClick={()=>{if(panelRef.current)panelRef.current.open=false;}}>Done</button>
    </div></details>
    {Object.values(scope).some(Boolean)&&<button type="button" onClick={() => updateScope(emptyTeachingScope)} aria-label="Clear teaching context"><FiX /><span>All courses</span></button>}
  </section>
  <nav className="journey-teaching-types" aria-label="Teaching content types">{teachingDestinations.filter(item=>["questions","cases","flashcards","resources"].includes(item.key)).map(({key,label,href,Icon})=><Link key={key} href={scopedTeachingHref(href,scope)} aria-current={pathname.startsWith(href)?"page":undefined}><Icon/><span>{key==="questions"?"Question bank":label}</span></Link>)}</nav>
  </div>;
}
