"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { TeachingIdentity } from "./teaching-identity";
import { ResourceUploadPage } from "./resource-upload-page";
import "./instructor-refinement.css";
import { useCallback, useEffect, useState } from "react";
import {
  FiArrowLeft, FiArrowRight, FiBox, FiCalendar, FiCheckSquare, FiClipboard,
  FiEdit3, FiFileText, FiGrid, FiLayers, FiList, FiLock, FiMonitor, FiMoreHorizontal,
  FiPlus, FiRefreshCw, FiSearch, FiTarget, FiUnlock, FiX, FiChevronRight,
} from "react-icons/fi";
import { AcademicCreateDialog, type AcademicCreation } from "./academic-create-dialog";
import { ContentRecordActions } from "./content-record-actions";
import { BundleManagementPanel } from "./bundle-management-panel";
import { EmptyState, PageSkeleton } from "./async-state";
import "./role-workspace.css";
import { ProductShell } from "./product-shell";
import { useAuth } from "./auth-provider";
import { useUx } from "./ux-provider";
import {
  emptyTeachingScope, scopedTeachingHref, teachingDestinations, useTeachingScope,
  type TeachingCourse, type TeachingLecture, type TeachingScope, type TeachingWeek,
} from "./teaching-scope";

type Bundle = { id: string; title: string; slug?: string; description?: string | null; status: string; semesterNumber?: number; semester_number?: number };
type BundleContent = { courses: TeachingCourse[]; past_exams?: Array<{ id: string; title: string }> };
type WorkspaceView = "explore" | "index";

export function InstructorTeachingWorkspace({ bundlesMode = false }: { bundlesMode?: boolean }) {
  const { user, request } = useAuth();
  const query = useSearchParams();
  const [resourcesOpen, setResourcesOpen] = useState<boolean | null>(null);
  const selectedLectureId = query.get("lecture_id");
  useEffect(() => { setResourcesOpen(null); }, [selectedLectureId]);
  const { notify, confirm } = useUx();
  const { scope, ready, courses, semesters, course, loading, error, updateScope, refresh } = useTeachingScope();
  const [bundleDirectory, setBundleDirectory] = useState<{ owner: string; items: Bundle[] }>({ owner: "", items: [] });
  const bundles = bundleDirectory.owner === user?.id ? bundleDirectory.items : [];
  const [bundleContent, setBundleContent] = useState<BundleContent | null>(null);
  const [bundleLoading, setBundleLoading] = useState(false);
  const [bundleError, setBundleError] = useState("");
  const [manageBundle, setManageBundle] = useState(query.get("manage") === "1");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<WorkspaceView>("explore");
  const [action, setAction] = useState<AcademicCreation | null>(null);
  const [mutationBusy, setMutationBusy] = useState(false);
  const bundle = bundles.find(item => item.id === scope.bundle_id || item.slug === scope.bundle_id);
  const week = course?.weeks?.find(item => item.id === scope.week_id);
  const lecture = week?.lectures?.find(item => item.id === scope.lecture_id);
  const term = semesters.find(item => item.id === scope.semester_id);
  const needle = search.trim().toLowerCase();

  const loadBundles = useCallback(async () => {
    if (user?.role !== "INSTRUCTOR") return;
    setBundleLoading(true);
    setBundleError("");
    try { setBundleDirectory({ owner: user.id, items: await request<Bundle[]>("/bundles/managed") }); }
    catch (cause) { setBundleError(cause instanceof Error ? cause.message : "Unable to load bundles."); }
    finally { setBundleLoading(false); }
  }, [user, request]);

  useEffect(() => { void loadBundles(); }, [loadBundles]);
  useEffect(() => {
    if (!bundle) { setBundleContent(null); return; }
    let active = true;
    setBundleContent(null);
    setBundleLoading(true);
    setBundleError("");
    void request<BundleContent>(`/bundles/${bundle.id}/content`)
      .then(value => { if (active) setBundleContent(value); })
      .catch(cause => { if (active) setBundleError(cause instanceof Error ? cause.message : "Unable to load bundle contents."); })
      .finally(() => { if (active) setBundleLoading(false); });
    return () => { active = false; };
  }, [bundle, request]);

  useEffect(() => {
    if (!user) return;
    try { if (sessionStorage.getItem(`mdp:teaching-view:${user.id}`) === "index") setView("index"); } catch { /* View preference is optional. */ }
  }, [user]);
  function chooseView(next: WorkspaceView) {
    setView(next);
    try { sessionStorage.setItem(`mdp:teaching-view:${user?.id}`, next); } catch { /* The view still changes. */ }
  }
  function chooseCourse(item: TeachingCourse) {
    updateScope({ course_id: item.id, semester_id: item.semesterId || item.semester?.id || "" });
    setSearch("");
  }
  function chooseWeek(item: TeachingWeek) { updateScope({ week_id: item.id }); setSearch(""); }
  function chooseLecture(item: TeachingLecture, parent: TeachingWeek) {
    updateScope({ week_id: parent.id, lecture_id: item.id, topic_id: "" });
  }
  function lectureScope(item: TeachingLecture, parent: TeachingWeek): TeachingScope {
    return { ...scope, week_id: parent.id, lecture_id: item.id, topic_id: "" };
  }
  function afterCreated(kind: AcademicCreation["kind"], id: string) {
    refresh();
    if (kind === "semester") updateScope({ semester_id: id });
    if (kind === "course") updateScope({ course_id: id });
    if (kind === "week") updateScope({ week_id: id });
    if (kind === "lecture") updateScope({ lecture_id: id });
    if (kind === "topic") updateScope({ topic_id: id });
    notify({ title: `${kind[0].toUpperCase() + kind.slice(1)} created`, tone: "success" });
  }
  async function changeAccess(kind: "week" | "lecture" | "topic", id: string, locked: boolean) {
    if (mutationBusy) return;
    setMutationBusy(true);
    try {
      await request(`/academic/${kind}s/${id}`, { method: "PUT", body: { is_locked: !locked } });
      refresh();
      notify({ title: locked ? `${kind} opened` : `${kind} locked`, tone: "success" });
    } catch (cause) { notify({ title: "Access could not be changed", description: cause instanceof Error ? cause.message : undefined, tone: "error" }); }
    finally { setMutationBusy(false); }
  }
  async function publishLecture(item: TeachingLecture) {
    if (mutationBusy) return;
    setMutationBusy(true);
    try {
      await request(`/academic/lectures/${item.id}`, { method: "PUT", body: { is_published: !item.isPublished } });
      refresh();
      notify({ title: item.isPublished ? "Lecture returned to draft" : "Lecture published", tone: "success" });
    } catch (cause) { notify({ title: "Publication could not be changed", description: cause instanceof Error ? cause.message : undefined, tone: "error" }); }
    finally { setMutationBusy(false); }
  }
  async function removeWeek(item: TeachingWeek) {
    const accepted = await confirm({
      title: "Remove week from course?",
      description: `Remove ${item.title || `Week ${item.weekNumber}`}? Exam questions and student history are kept.`,
      confirmLabel: "Remove week", tone: "danger",
    });
    if (!accepted) return;
    try {
      await request(`/academic/weeks/${item.id}/archive`, { method: "POST" });
      updateScope({ week_id: "" });
      refresh();
      notify({ title: "Week removed", tone: "success" });
    } catch (cause) { notify({ title: "Week could not be removed", description: cause instanceof Error ? cause.message : undefined, tone: "error" }); }
  }

  const availableCourses = scope.bundle_id && bundleContent ? bundleContent.courses.map(item => ({ ...courses.find(value => value.id === item.id), ...item })) : courses;
  const visibleCourses = availableCourses.filter(item =>
    (!scope.semester_id || item.semesterId === scope.semester_id || item.semester?.id === scope.semester_id)
    && `${item.courseName} ${item.courseCode}`.toLowerCase().includes(needle));
  const visibleWeeks = (course?.weeks || []).filter(item =>
    !needle || `Week ${item.weekNumber} ${item.title || ""}`.toLowerCase().includes(needle)
    || item.lectures?.some(lesson => [lesson.title, ...(lesson.topics || []).map(topic => topic.topicName)].some(text => text.toLowerCase().includes(needle))));
  const contextName = bundlesMode ? bundle?.title || "Bundles" : course?.courseName || bundle?.title || "Your teaching";
  const scopeHref = (href: string, selected = scope) => scopedTeachingHref(href, selected);

  function entityLinks(selected: TeachingScope, parentWeek?: TeachingWeek, parentLecture?: TeachingLecture) {
    return <nav className="teaching-content-identities" aria-label="Related teaching content">
      {parentLecture && <button type="button" className="teaching-identity" onClick={() => document.getElementById("lecture-topics")?.focus()}><FiTarget /><strong>Topics</strong><small>{parentLecture.topics?.length || 0} in this lecture</small></button>}
      {teachingDestinations.filter(item => ["questions", "cases", "flashcards", "resources", "assessments"].includes(item.key)).map(({ key, label, href, Icon }) => {
        const target = key === "cases" ? { ...selected, lecture_id: "", topic_id: "" } : selected;
        if (key === "resources" && !parentLecture) return null;
        return <Link className="teaching-identity" key={key} href={scopeHref(href, target)} onClick={key === "resources" && parentLecture ? event => { event.preventDefault(); setResourcesOpen(true); } : undefined}>
          <Icon /><strong>{label}</strong><small>{key === "cases" ? parentWeek ? `Week ${parentWeek.weekNumber}` : "Course cases" : key === "resources" ? `${parentLecture?.resources?.length || 0} lecture files` : parentLecture ? "In this lecture" : parentWeek ? "In this week" : "In this course"}</small>
        </Link>;
      })}
    </nav>;
  }

  if (user && user.role !== "INSTRUCTOR") return <ProductShell><main className="pp-page"><h1>Instructor access required</h1></main></ProductShell>;

  return <ProductShell search="Find teaching content"><main className={lecture ? "pp-page teaching-workspace is-focused" : "pp-page teaching-workspace"}>
    <header className="teaching-workspace-heading"><div><p className="teaching-eyebrow">{bundlesMode ? "BUNDLE WORKSPACE" : "INSTRUCTOR WORKSPACE"}</p><h1>{contextName}</h1><p className="teaching-heading-description">{course ? "Follow the curriculum. Keep every teaching tool connected to its lecture." : bundlesMode ? "Package your curriculum and manage access." : "Your curriculum, connected. Choose a course to see its weeks and lectures."}</p></div>
      <div className="teaching-actions">
        <button className="teaching-quiet-button" onClick={() => { refresh(); void loadBundles(); }}><FiRefreshCw /><span>Refresh</span></button>
        {course && !bundlesMode ? <button className="pp-button" onClick={() => setAction({ kind: "week", parentId: course.id, parentName: course.courseName, number: Math.max(0, ...(course.weeks || []).map(item => item.weekNumber)) + 1 })}><FiPlus /> Add week</button>
          : !bundlesMode && <button className="pp-button" onClick={() => setAction({ kind: "course", parentId: term?.id, parentName: term ? `Semester ${term.semesterNumber}` : undefined })}><FiPlus /> New course</button>}
      </div>
    </header>
    {(error || bundleError) && <div className="teaching-error" role="alert"><p>{error || bundleError}</p><button onClick={() => { refresh(); void loadBundles(); }}>Try again</button></div>}
    <div className="teaching-workspace-toolbar">
      <label className="teaching-search"><FiSearch /><input aria-label="Search teaching workspace" placeholder={course ? "Find a week, lecture or topic" : bundlesMode ? "Find a bundle" : "Find a course"} value={search} onChange={event => setSearch(event.target.value)} /></label>
      {!bundlesMode && <div className="teaching-view-toggle" role="group" aria-label="Workspace display">
        <button aria-pressed={view === "explore"} onClick={() => chooseView("explore")}><FiGrid /> Explore</button>
        <button aria-pressed={view === "index"} onClick={() => chooseView("index")}><FiList /> Index</button>
      </div>}
    </div>

    {!ready || (loading && !scope.course_id && !bundlesMode) ? <PageSkeleton variant="workspace" label="Loading teaching workspace" /> : bundlesMode ? <>
      {bundle ? <>
        <div className="teaching-bundle-toolbar"><button className="teaching-quiet-button" onClick={() => { updateScope(emptyTeachingScope); setManageBundle(false); }}><FiArrowLeft /> All bundles</button>
          <div role="group" aria-label="Bundle view"><button className={manageBundle ? "teaching-quiet-button" : "teaching-quiet-button selected"} onClick={() => setManageBundle(false)}>Courses & weeks</button><button className={manageBundle ? "teaching-quiet-button selected" : "teaching-quiet-button"} onClick={() => setManageBundle(true)}>Access & settings</button></div>
        </div>
        {bundle.description && <p className="teaching-description">{bundle.description}</p>}
        {manageBundle ? <BundleManagementPanel bundleId={bundle.id} onChanged={loadBundles} onDeleted={async () => { updateScope(emptyTeachingScope); await loadBundles(); }} />
          : bundleLoading ? <PageSkeleton variant="list" label="Loading linked courses" /> : <section className="teaching-course-directory" aria-label="Bundle courses">
            {bundleContent?.courses.map(item => <Link key={item.id} className="teaching-course-object" href={scopedTeachingHref("/instructor/courses", { ...scope, course_id: item.id, semester_id: item.semesterId || "", week_id: "", lecture_id: "", topic_id: "" })}><TeachingIdentity name={item.courseName} /><strong>{item.courseName}</strong><small>{item.weeks?.length || 0} linked weeks</small><span>Open curriculum <FiArrowRight /></span></Link>)}
            {!bundleContent?.courses.length && !bundleError && <EmptyState title="No courses linked" description="Attach teaching content in Access & settings." />}
            {Boolean(bundleContent?.past_exams?.length) && <div className="teaching-linked-assessments"><h2>Linked assessments</h2>{bundleContent?.past_exams?.map(exam => <Link key={exam.id} href={scopeHref(`/instructor/assessments?assessment_id=${exam.id}`)}><FiClipboard />{exam.title}<FiArrowRight /></Link>)}</div>}
          </section>}
      </> : bundleLoading ? <PageSkeleton variant="list" label="Loading bundles" /> : <section className="teaching-course-directory" aria-label="Bundles">
        {bundles.filter(item => item.title.toLowerCase().includes(needle)).map(item => <button className="teaching-course-object" key={item.id} onClick={() => { updateScope({ ...emptyTeachingScope, bundle_id: item.id }); setSearch(""); setManageBundle(false); }}><FiBox /><strong>{item.title}</strong><small>{item.status.toLowerCase()}</small><span>Courses, weeks & access <FiArrowRight /></span></button>)}
        {!bundles.length && <EmptyState title="No bundles yet" description="Create a bundle to package your teaching content." />}
        <Link className="teaching-course-object teaching-create-bundle" href="/bundles?create=1"><FiPlus /><strong>Create bundle</strong><small>Set up content and access</small></Link>
      </section>}
    </> : !scope.course_id ? <>
      <div className="teaching-semester-strip" role="group" aria-label="Choose semester"><button aria-pressed={!scope.semester_id} onClick={() => updateScope({ semester_id: "" })}>All semesters</button>
        {semesters.map(item => <button key={item.id} aria-pressed={scope.semester_id === item.id} onClick={() => updateScope({ semester_id: item.id })}><FiCalendar /> Semester {item.semesterNumber}</button>)}
        <button onClick={() => setAction({ kind: "semester", number: Math.max(0, ...semesters.map(item => item.semesterNumber)) + 1 })}><FiPlus /> Semester</button>
      </div>
      {term && <div className="teaching-scope-settings"><ContentRecordActions kind="semester" name={term.title || `Semester ${term.semesterNumber}`} nameField="title" description={term.description || null} endpoint={`/academic/semesters/${term.id}`} afterChange={async () => { refresh(); }} removable /></div>}
      <section className={view === "index" ? "teaching-course-index" : "teaching-course-directory"} aria-label="Courses">
        {visibleCourses.map(item => <button className="teaching-course-object" key={item.id} onClick={() => chooseCourse(item)}><TeachingIdentity name={item.courseName} /><strong>{item.courseName}</strong><small>{item.courseCode}<span className="teaching-card-semester">Semester {item.semester?.semesterNumber ?? semesters.find(value => value.id === item.semesterId)?.semesterNumber ?? "—"}</span></small><span>Explore curriculum <FiArrowRight /></span></button>)}
        {!visibleCourses.length && !loading && <EmptyState title={needle ? "No courses match" : "No courses in this scope"} description="Choose another semester, clear the search, or create a course." />}
      </section>
      <nav className="teaching-content-identities teaching-global-library" aria-label="Teaching library">{teachingDestinations.filter(item => !["workspace", "curriculum"].includes(item.key)).map(({ key, label, href, Icon }) => <Link className="teaching-identity" key={key} href={scopeHref(href)}><Icon /><strong>{label}</strong></Link>)}</nav>
    </> : loading && !course ? <PageSkeleton variant="workspace" label="Loading course relationships" /> : course ? <>
      <div className="teaching-course-context"><button className="teaching-quiet-button" onClick={() => updateScope({ course_id: "" })}><FiArrowLeft /> Courses</button><span>{course.courseCode}</span>
        <details className="teaching-object-menu"><summary><FiMoreHorizontal /><span>Course actions</span></summary><div><ContentRecordActions kind="course" name={course.courseName} nameField="course_name" description={course.description || null} endpoint={`/academic/courses/${course.id}`} afterChange={removed => { if (removed) updateScope({ course_id: "" }); refresh(); return Promise.resolve(); }} removable /></div></details>
      </div>
      {view === "index" ? <div className="teaching-matrix-scroll"><table className="teaching-matrix"><caption>Lecture content in {course.courseName}</caption><thead><tr><th>Lectures</th><th><FiTarget /> Topics</th><th><FiCheckSquare /> MCQs & essays</th><th><FiLayers /> Flashcards</th><th><FiFileText /> Resources</th></tr></thead><tbody>
        {visibleWeeks.map(item => <WeekIndex key={item.id} week={item} scopeFor={lesson => lectureScope(lesson, item)} onSelect={lesson => { chooseLecture(lesson, item); chooseView("explore"); }} />)}
      </tbody></table></div> : <div className="teaching-curriculum-layout">
        <nav className="teaching-outline" aria-label="Course weeks">
          <header><TeachingIdentity name={course.courseName} compact /><div><small>COURSE OUTLINE</small><strong>{course.courseCode}</strong></div></header>
          <ol>{visibleWeeks.map(item => <li key={item.id} className={week?.id === item.id ? "selected" : ""}>
            <button className="teaching-outline-week" aria-current={week?.id === item.id ? "step" : undefined} onClick={() => chooseWeek(item)}><FiCalendar /><span><strong>Week {item.weekNumber}</strong><span>{item.title || "Untitled week"}</span><small>{item.isLocked ? "Locked" : `${item.lectures?.length || 0} lectures`}</small></span><FiChevronRight /></button>
            {week?.id === item.id && <ol className="teaching-outline-lectures">{(item.lectures || []).filter(lesson => !needle || [lesson.title, ...(lesson.topics || []).map(topic => topic.topicName)].some(text => text.toLowerCase().includes(needle))).map(lesson => <li key={lesson.id}><button aria-pressed={lecture?.id === lesson.id} onClick={() => chooseLecture(lesson, item)}><FiMonitor /><span><strong>{lesson.title}</strong><small>{lesson.isPublished ? "Published" : "Draft"}{lesson.isLocked ? " · Locked" : ""}</small></span></button></li>)}</ol>}
          </li>)}</ol>
        </nav><div className="teaching-curriculum-stage">
        {week ? <>
          <div className="teaching-section-heading"><div><p className="teaching-eyebrow">WEEK {week.weekNumber}</p><h2>{week.title || `Week ${week.weekNumber}`}</h2></div><div className="teaching-actions">
            <button className="pp-button" onClick={() => setAction({ kind: "lecture", parentId: week.id, parentName: week.title || `Week ${week.weekNumber}`, number: Math.max(0, ...(week.lectures || []).map(item => item.lectureNumber)) + 1 })}><FiPlus /> Add lecture</button>
            <details className="teaching-object-menu"><summary><FiMoreHorizontal /><span>Week actions</span></summary><div>
              <ContentRecordActions kind="week" name={week.title || `Week ${week.weekNumber}`} nameField="title" description={week.description || null} endpoint={`/academic/weeks/${week.id}`} afterChange={() => { refresh(); return Promise.resolve(); }} />
              <button disabled={mutationBusy} onClick={() => void changeAccess("week", week.id, Boolean(week.isLocked))}>{week.isLocked ? "Open week" : "Lock week"}</button>
              <button onClick={() => void removeWeek(week)}>Remove week from course</button>
            </div></details>
          </div></div>
          <div className="teaching-week-relations"><Link href={scopeHref("/instructor/essay-cases", { ...scope, lecture_id: "", topic_id: "" })}><FiEdit3 /> Week&apos;s essay cases <FiArrowRight /></Link><Link href={scopeHref("/instructor/flashcards", { ...scope, lecture_id: "", topic_id: "" })}><FiLayers /> Week&apos;s flashcard decks <FiArrowRight /></Link></div>
          {!lecture && Boolean(week.lectures?.length) && <section className="teaching-week-intro"><FiMonitor /><h3>Choose a lecture</h3><p>Select a lecture under Week {week.weekNumber} in the outline to work with its topics and related content.</p></section>}
          {!week.lectures?.length && <EmptyState title="No lectures in this week" description="Add a lecture to begin linking topics and files." />}
          {lecture && <section className="teaching-focus" aria-label="Lecture workspace">
            <header><div><p className="teaching-eyebrow">LECTURE · WEEK {week.weekNumber}</p><h2>{lecture.title}</h2></div><div className="teaching-actions"><button disabled={mutationBusy} className="pp-button secondary" onClick={() => void publishLecture(lecture)}>{lecture.isPublished ? "Return to draft" : "Publish lecture"}</button>
              <details className="teaching-object-menu"><summary><FiMoreHorizontal /><span>Lecture actions</span></summary><div><ContentRecordActions kind="lecture" name={lecture.title} nameField="title" description={lecture.description || null} endpoint={`/academic/lectures/${lecture.id}`} afterChange={removed => { if (removed) updateScope({ lecture_id: "" }); refresh(); return Promise.resolve(); }} removable /><button disabled={mutationBusy} onClick={() => void changeAccess("lecture", lecture.id, Boolean(lecture.isLocked))}>{lecture.isLocked ? "Open lecture" : "Lock lecture"}</button></div></details>
            </div></header>
            {lecture.description && <p className="teaching-description">{lecture.description}</p>}
            {entityLinks(scope, week, lecture)}
            {resourcesOpen !== null && <section hidden={!resourcesOpen} className="teaching-inline-resources" aria-label="Lecture resource manager"><header><div><p className="teaching-eyebrow">LECTURE FILES</p><h3>Resources for {lecture.title}</h3></div><button className="teaching-quiet-button" type="button" aria-label="Close lecture resources" onClick={() => setResourcesOpen(false)}><FiX /></button></header><ResourceUploadPage embedded /></section>}
            <div className="teaching-section-heading"><h3 id="lecture-topics" tabIndex={-1}><FiTarget /> Topics in this lecture</h3><button className="pp-button secondary" onClick={() => setAction({ kind: "topic", parentId: lecture.id, parentName: lecture.title })}><FiPlus /> Add topic</button></div>
            <div className="teaching-topic-rows">{lecture.topics?.map((topic, index) => <div className="teaching-topic-row" key={topic.id}><span className="teaching-topic-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><div><small>TOPIC {index + 1}</small><strong>{topic.topicName}</strong>{topic.description && <p>{topic.description}</p>}</div><Link href={scopeHref("/instructor/questions", { ...scope, topic_id: topic.id })}><FiCheckSquare /> Questions</Link><button disabled={mutationBusy} aria-label={`${topic.isLocked ? "Open" : "Lock"} topic ${topic.topicName}`} onClick={() => void changeAccess("topic", topic.id, Boolean(topic.isLocked))}>{topic.isLocked ? <FiLock /> : <FiUnlock />}<span>{topic.isLocked ? "Locked" : "Open"}</span></button><details className="teaching-object-menu"><summary><FiMoreHorizontal /><span>Topic actions</span></summary><div><ContentRecordActions kind="topic" name={topic.topicName} nameField="topic_name" description={topic.description || null} endpoint={`/academic/topics/${topic.id}`} afterChange={removed => { if (removed && scope.topic_id === topic.id) updateScope({ topic_id: "" }); refresh(); return Promise.resolve(); }} removable /></div></details></div>)}</div>
            {!lecture.topics?.length && <p className="teaching-empty-inline">No topics yet. Add a topic before creating its questions.</p>}
          </section>}
        </> : <section className="teaching-course-overview"><TeachingIdentity name={course.courseName} /><p className="teaching-eyebrow">CURRICULUM AT A GLANCE</p><h2>Your course outline</h2><p>Select a week in the outline to reveal its lectures. Each lecture connects its topics, questions, resources and assessments.</p><dl><div><dt>Weeks</dt><dd>{course.weeks?.length || 0}</dd></div><div><dt>Lectures</dt><dd>{course.weeks?.reduce((sum, item) => sum + (item.lectures?.length || 0), 0) || 0}</dd></div></dl>{entityLinks(scope)}</section>}
        </div></div>}
      {!visibleWeeks.length && <EmptyState title={needle ? "No matching curriculum" : "No weeks yet"} description={needle ? "Try a lecture or topic name, or clear your search." : "Add a week to organize this course."} />}
    </> : !error && <EmptyState title="Course unavailable" description="Clear the teaching context or try refreshing." />}
    <AcademicCreateDialog key={action ? action.kind + (action.parentId || "") : "closed"} action={action} onClose={() => setAction(null)} onCreated={afterCreated} />
  </main></ProductShell>;
}

function WeekIndex({ week, scopeFor, onSelect }: { week: TeachingWeek; scopeFor: (lecture: TeachingLecture) => TeachingScope; onSelect: (lecture: TeachingLecture) => void }) {
  const weekScope = scopeFor({ id: "", title: "", lectureNumber: 0 });
  return <>
    <tr className="teaching-matrix-week"><th colSpan={5}><span>Week {week.weekNumber}</span> {week.title}<small>{week.isLocked ? "Locked" : "Open"}</small><Link href={scopedTeachingHref("/instructor/essay-cases", weekScope)}>Week&apos;s essay cases <FiArrowRight /></Link></th></tr>
    {week.lectures?.map(lecture => <tr key={lecture.id}><th><button onClick={() => onSelect(lecture)}><FiMonitor /><span>{lecture.title}<small>{lecture.isPublished ? "Published" : "Draft"}</small></span></button></th>
      <td><button onClick={() => onSelect(lecture)}>{lecture.topics?.length || 0}<span className="teaching-sr-only"> topics in {lecture.title}</span></button></td>
      <td><Link href={scopedTeachingHref("/instructor/questions", scopeFor(lecture))}>Open<span className="teaching-sr-only"> questions for {lecture.title}</span></Link></td>
      <td><Link href={scopedTeachingHref("/instructor/flashcards", scopeFor(lecture))}>Open<span className="teaching-sr-only"> flashcards for {lecture.title}</span></Link></td>
      <td><Link href={scopedTeachingHref("/resources/upload", scopeFor(lecture))}>{lecture.resources?.length || 0}<span className="teaching-sr-only"> files for {lecture.title}</span></Link></td>
    </tr>)}
  </>;
}
