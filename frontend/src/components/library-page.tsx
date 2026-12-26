"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { FiArrowLeft, FiChevronDown, FiChevronRight, FiExternalLink, FiPlayCircle } from "react-icons/fi";
import { useAuth } from "./auth-provider";
import { EmptyState, ErrorState, PageSkeleton } from "./async-state";
import { libraryText, type LibraryLecture, type LibraryList, type LibraryVideo } from "./library-model";
import { VideoList } from "./library-videos";
import { useLocale } from "./locale-provider";
import { ProductShell } from "./product-shell";
import { useUx } from "./ux-provider";

type Say = (value: string, values?: Record<string, string | number>) => string;
const messageOf = (cause: unknown) => cause instanceof Error ? cause.message : "Something went wrong. Try again.";

export function LibraryPage() {
  const { locale } = useLocale();
  const selected = useSearchParams().get("lecture");
  const say = useCallback<Say>((value, values) => libraryText(locale, value, values), [locale]);
  return <ProductShell>
    <main className="pp-page library">
      {selected ? <LectureView key={selected} id={selected} say={say} /> : <LibraryHome say={say} />}
    </main>
  </ProductShell>;
}

function LibraryHome({ say }: { say: Say }) {
  const { request } = useAuth();
  const [list, setList] = useState<LibraryList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [missing, setMissing] = useState(false);
  const load = useCallback(async () => {
    try { setList(await request<LibraryList>("/library")); setError(null); }
    catch (cause) { setError(messageOf(cause)); }
  }, [request]);
  useEffect(() => { void load(); }, [load]);

  const needle = query.trim().toLowerCase();
  const courses = (list?.courses ?? []).map(course => ({
    ...course,
    lectures: course.lectures.filter(lecture => (!missing || !lecture.video_count)
      && (!needle || `${course.name} ${lecture.title}`.toLowerCase().includes(needle))),
  })).filter(course => course.lectures.length);

  return <>
    <header className="lib-hero"><span className="lib-badge">{say("Free for every student")}</span><h1 translate="no">MyDoctor Library</h1><p>{say("Good YouTube videos for every lecture, in one place.")}</p></header>
    {error ? <ErrorState title={say("The library could not load")} description={say(error)} onRetry={() => void load()} />
      : !list ? <PageSkeleton variant="list" label={say("Loading the library")} />
      : !list.courses.length ? <EmptyState title={say("No videos yet")} description={say(list.can_edit ? "There are no lectures you can add videos to yet." : "Videos will appear here as they are added.")} />
      : <>
        <input className="lib-search" type="search" value={query} onChange={event => setQuery(event.target.value)} aria-label={say("Search lectures")} placeholder={say("Search lectures")} />
        {list.can_edit && <label className="lib-check"><input type="checkbox" checked={missing} onChange={event => setMissing(event.target.checked)} />{say("Only lectures without videos")}</label>}
        {!courses.length && <p className="lib-muted">{say("No lecture matches this search.")}</p>}
        {courses.map((course, index) => <details key={`${course.id}-${needle ? "found" : "all"}`} className="lib-course" open={Boolean(needle) || index === 0}>
          <summary><b dir="auto">{course.name}</b><small>{course.lectures.length === 1 ? say("1 lecture") : say("{n} lectures", { n: course.lectures.length })}</small><FiChevronDown aria-hidden="true" /></summary>
          <ul>{course.lectures.map(lecture => <li key={lecture.id}><Link prefetch={false} href={`/library?lecture=${lecture.id}`}>
            <FiPlayCircle aria-hidden="true" className={lecture.video_count ? "" : "none"} />
            <span><b dir="auto">{lecture.title}</b><small>{say("Week {n}", { n: lecture.week_number })} · {lecture.video_count === 0 ? say("No videos yet") : lecture.video_count === 1 ? say("1 video") : say("{n} videos", { n: lecture.video_count })}</small></span>
            <FiChevronRight aria-hidden="true" className="lib-forward" />
          </Link></li>)}</ul>
        </details>)}
      </>}
  </>;
}

function LectureView({ id, say }: { id: string; say: Say }) {
  const { request } = useAuth();
  const { confirm } = useUx();
  const [lecture, setLecture] = useState<LibraryLecture | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setLecture(await request<LibraryLecture>(`/library/lectures/${encodeURIComponent(id)}`)); setError(null); }
    catch (cause) { setError(messageOf(cause)); }
  }, [id, request]);
  useEffect(() => { void load(); }, [load]);

  async function remove(video: LibraryVideo) {
    if (!await confirm({ title: say("Remove this video?"), description: say("Students will no longer see it on this lecture."), confirmLabel: say("Remove"), tone: "danger" })) return;
    try { await request(`/library/videos/${video.id}`, { method: "DELETE" }); await load(); }
    catch (cause) { setError(messageOf(cause)); }
  }

  const back = <Link className="lib-back" prefetch={false} href="/library"><FiArrowLeft aria-hidden="true" />{say("All lectures")}</Link>;
  if (error) return <>{back}<ErrorState title={say("The library could not load")} description={say(error)} onRetry={() => void load()} /></>;
  if (!lecture) return <>{back}<PageSkeleton variant="list" label={say("Loading the library")} /></>;
  return <>
    {back}
    <header className="lib-hero"><small className="lib-muted"><bdi>{lecture.course_name}</bdi> · {say("Week {n}", { n: lecture.week_number })}</small><h1 dir="auto">{lecture.title}</h1></header>
    {lecture.can_edit && <AddVideo lecture={lecture} say={say} onAdded={load} />}
    {lecture.videos.length ? <VideoList videos={lecture.videos} onRemove={lecture.can_edit ? video => void remove(video) : undefined} />
      : <EmptyState title={say("No videos yet")} description={say("Videos will appear here as they are added.")} />}
  </>;
}

function AddVideo({ lecture, say, onAdded }: { lecture: LibraryLecture; say: Say; onAdded: () => Promise<void> }) {
  const { request } = useAuth();
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [askTitle, setAskTitle] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function add(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await request(`/library/lectures/${lecture.id}/videos`, { method: "POST", body: { url, title: askTitle && title.trim() ? title : undefined } });
      setUrl(""); setTitle(""); setAskTitle(false);
      await onAdded();
    } catch (cause) {
      const message = messageOf(cause);
      if (message.startsWith("YouTube did not answer")) setAskTitle(true);
      setError(message);
    } finally { setBusy(false); }
  }
  return <form className="lib-add" onSubmit={event => void add(event)}>
    <h2>{say("Add a video")}</h2>
    <label>{say("YouTube link")}<input dir="ltr" inputMode="url" value={url} onChange={event => setUrl(event.target.value)} placeholder="https://youtu.be/…" required maxLength={500} /></label>
    {askTitle && <label>{say("Title, only if YouTube does not answer")}<input value={title} onChange={event => setTitle(event.target.value)} maxLength={200} /></label>}
    {error && <p className="lib-error" role="alert">{say(error)}</p>}
    <div><button className="pp-button" type="submit" disabled={busy || !url.trim()}>{say(busy ? "Adding…" : "Add")}</button>
      <a className="pp-button secondary" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(lecture.title)}`} target="_blank" rel="noopener noreferrer">{say("Find videos on YouTube")}<FiExternalLink aria-hidden="true" /></a></div>
  </form>;
}
