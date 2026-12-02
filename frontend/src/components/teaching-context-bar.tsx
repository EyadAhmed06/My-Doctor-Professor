"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FiArrowLeft, FiBox, FiChevronRight, FiX } from "react-icons/fi";
import { emptyTeachingScope, scopedTeachingHref, teachingIdentities, useTeachingScope } from "./teaching-scope";

export function TeachingContextBar() {
  const pathname = usePathname();
  const { scope, course, semesters, updateScope } = useTeachingScope();
  if (!Object.values(scope).some(Boolean)) return null;
  const semester = semesters.find(term => term.id === scope.semester_id);
  const week = course?.weeks?.find(item => item.id === scope.week_id);
  const lecture = week?.lectures?.find(item => item.id === scope.lecture_id)
    || course?.weeks?.flatMap(item => item.lectures || []).find(item => item.id === scope.lecture_id);
  const topic = lecture?.topics?.find(item => item.id === scope.topic_id);
  const crumbs = [
    ...(scope.bundle_id ? [{ label: "Bundle", Icon: FiBox, patch: { ...emptyTeachingScope, bundle_id: scope.bundle_id }, path: "/bundles" }] : []),
    ...(semester ? [{ label: `Semester ${semester.semesterNumber}`, Icon: teachingIdentities.semester, patch: { ...emptyTeachingScope, semester_id: semester.id }, path: "/instructor/courses" }] : []),
    ...(scope.course_id ? [{ label: course?.courseName || "Course", Icon: teachingIdentities.course, patch: { ...scope, week_id: "", lecture_id: "", topic_id: "" }, path: "/instructor/courses" }] : []),
    ...(week ? [{ label: `Week ${week.weekNumber}`, Icon: teachingIdentities.week, patch: { ...scope, lecture_id: "", topic_id: "" }, path: "/instructor/courses" }] : []),
    ...(lecture ? [{ label: lecture.title, Icon: teachingIdentities.lecture, patch: { ...scope, topic_id: "" }, path: "/instructor/courses" }] : []),
    ...(topic ? [{ label: topic.topicName, Icon: teachingIdentities.topic, patch: scope, path: "/instructor/courses" }] : []),
  ];
  return <section className="teaching-context-bar" aria-label="Current teaching context">
    <Link className="teaching-return" href={scopedTeachingHref("/instructor/courses", scope)}><FiArrowLeft /><span>Workspace</span></Link>
    <nav aria-label="Teaching location">{crumbs.map(({ label, Icon, patch, path }, index) =>
      <span key={label + index}>{index > 0 && <FiChevronRight aria-hidden="true" />}<Link href={scopedTeachingHref(path, patch)} onClick={event => { if (pathname === path) { event.preventDefault(); updateScope(patch); } }}><Icon aria-hidden="true" />{label}</Link></span>,
    )}</nav>
    <button type="button" onClick={() => updateScope(emptyTeachingScope)} aria-label="Clear teaching context"><FiX /><span>All teaching</span></button>
  </section>;
}
