"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { FiArrowLeft, FiChevronRight, FiFileText, FiSend, FiTrash2, FiUploadCloud } from "react-icons/fi";
import { ApiError } from "@/lib/api";
import { useAuth } from "./auth-provider";
import { EmptyState, ErrorState, PageSkeleton } from "./async-state";
import { Modal } from "./content-modal";
import {
  failureText, helperText, MAX_LECTURE_BYTES,
  type HelperAccess, type HelperSettings, type Lecture, type LectureCard, type LectureList, type LectureQuestion,
} from "./lecture-helper-model";
import { useLocale } from "./locale-provider";
import { ProductShell } from "./product-shell";
import { useUx } from "./ux-provider";
import "./role-workspace.css";
import "./lecture-helper.css";

type Say = (value: string, values?: Record<string, string | number>) => string;
const messageOf = (cause: unknown) => cause instanceof Error ? cause.message : "Something went wrong. Try again.";
const POLL_MS = 4000;

export function LectureHelperPage() {
  const { user } = useAuth();
  const { locale } = useLocale();
  const selected = useSearchParams().get("lecture");
  const say = useCallback<Say>((value, values) => helperText(locale, value, values), [locale]);
  return <ProductShell>
    <main className="pp-page lecture-helper">
      {selected ? <LectureView key={selected} id={selected} say={say} /> : <LectureHome say={say} admin={user?.role === "SYSTEM_ADMIN"} />}
    </main>
  </ProductShell>;
}

function LectureHome({ say, admin }: { say: Say; admin: boolean }) {
  const { request } = useAuth();
  const [list, setList] = useState<LectureList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);

  const load = useCallback(async () => {
    try {
      setList(await request<LectureList>("/lecture-helper/lectures"));
      setClosed(false);
      setError(null);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) { setClosed(true); setList(null); }
      else setError(messageOf(cause));
    }
  }, [request]);
  useEffect(() => { void load(); }, [load]);

  const working = list?.data.some(item => item.status === "PROCESSING");
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [working, load]);

  return <>
    <header className="lh-hero">
      <span className="lh-badge">{say("Free for every student")}</span>
      <h1>{say("My lecture helper")}</h1>
      <p>{say("Add your slides. Get notes, flashcards and a clear explanation.")}</p>
    </header>
    {admin && <HelperSettingsPanel onSaved={() => void load()} />}
    {error && !list && <ErrorState title={say("The lecture helper could not load")} description={error} onRetry={() => void load()} />}
    {closed && <EmptyState title={say("The lecture helper is not open yet")} description={say("It is still being tried out. It will appear in your menu when it opens.")} />}
    {!list && !error && !closed && <PageSkeleton variant="list" label={say("My lecture helper")} />}
    {list && <div className="lh-columns">
      <UploadForm say={say} left={list.left_today} />
      <section aria-labelledby="lh-list">
        <h2 id="lh-list">{say("Your lectures")}</h2>
        {!list.data.length && <p className="lh-muted">{say("No lectures yet. Your first one will appear here.")}</p>}
        <ul className="lh-list">
          {list.data.map(item => <li key={item.id}><Link href={`/lecture-helper?lecture=${item.id}`} prefetch={false}>
            <FiFileText aria-hidden="true" />
            <span><b data-academic-content dir="auto">{item.title}</b><small>{
              item.status === "READY" ? say("{n} slides · {m} cards", { n: item.slide_count, m: item.card_count })
                : say(item.status === "PROCESSING" ? "Being prepared…" : "Could not be made")
            }</small></span>
            <FiChevronRight aria-hidden="true" className="lh-forward" />
          </Link></li>)}
        </ul>
      </section>
    </div>}
  </>;
}

function UploadForm({ say, left }: { say: Say; left: number }) {
  const { request } = useAuth();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  function choose(next: File | undefined) {
    if (!next || busy) return;
    if (next.type !== "application/pdf" && !/\.pdf$/i.test(next.name)) return setError("Choose the lecture as a PDF file.");
    if (next.size > MAX_LECTURE_BYTES) return setError("This file is larger than 30 MB.");
    setError(null);
    setFile(next);
    setTitle(next.name.replace(/\.pdf$/i, "").replaceAll("_", " ").trim().slice(0, 200));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!file) return setError("Choose the lecture as a PDF file.");
    if (words.length > 120_000) return setError("The doctor’s words are too long. Paste one lecture only.");
    setBusy(true);
    setError(null);
    const body = new FormData();
    body.append("title", title);
    body.append("words", words);
    body.append("file", file);
    try {
      const { id } = await request<{ id: string }>("/lecture-helper/lectures", { method: "POST", body });
      router.push(`/lecture-helper?lecture=${id}`);
    } catch (cause) {
      setError(messageOf(cause));
      setBusy(false);
    }
  }

  return <form className="lh-upload" onSubmit={submit}>
    <label className={`lh-drop ${dragging ? "dragging" : ""}`}
      onDragOver={event => { event.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files[0]); }}>
      <input type="file" accept="application/pdf,.pdf" aria-label={say("Lecture slides")} disabled={busy}
        onChange={event => { choose(event.target.files?.[0]); event.target.value = ""; }} />
      <FiUploadCloud aria-hidden="true" />
      <b data-academic-content={file ? true : undefined} dir="auto">{file ? file.name : say("Choose your lecture")}</b>
      <small>{say(file ? "Tap to choose another file" : "PDF, up to 30 MB")}</small>
    </label>
    {file && <label className="lh-field"><span>{say("Name")}</span><input value={title} maxLength={200} disabled={busy} dir="auto" onChange={event => setTitle(event.target.value)} /></label>}
    <details className="lh-words">
      <summary>{say("Add the doctor’s words")} <small>{say("Optional")}</small></summary>
      <textarea value={words} rows={7} disabled={busy} dir="auto" aria-label={say("Add the doctor’s words")} onChange={event => setWords(event.target.value)} />
      <p className="lh-muted">{say("Paste what the doctor said. Times such as 12:05 are kept.")}</p>
    </details>
    {error && <p className="lh-error" role="alert">{say(error)}</p>}
    <button className="pp-button" type="submit" disabled={busy || left < 1}>{say(busy ? "Uploading…" : "Make my notes")}</button>
    <p className="lh-muted lh-left">{say("{n} left today", { n: left })}</p>
    <p className="lh-muted">{say("Only you can see your lectures. The slides’ text is sent to an AI service to write the notes; the PDF itself is not kept.")}</p>
  </form>;
}

type Tab = "Notes" | "Flashcards" | "Ask";
const TABS: Tab[] = ["Notes", "Flashcards", "Ask"];

function LectureView({ id, say }: { id: string; say: Say }) {
  const { request } = useAuth();
  const { confirm, notify } = useUx();
  const router = useRouter();
  const [lecture, setLecture] = useState<Lecture | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("Notes");
  const [slide, setSlide] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [askError, setAskError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(async () => {
    try {
      setLecture(await request<Lecture>(`/lecture-helper/lectures/${id}`));
      setError(null);
    } catch (cause) { setError(messageOf(cause)); }
  }, [id, request]);
  useEffect(() => { void load(); }, [load]);
  const working = lecture?.status === "PROCESSING";
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [working, load]);

  async function ask(question: string) {
    const value = question.trim();
    if (value.length < 2 || asking) return;
    setTab("Ask");
    setAsking(value);
    setAskError(null);
    try {
      const answer = await request<LectureQuestion>(`/lecture-helper/lectures/${id}/questions`, { method: "POST", body: { question: value } });
      setLecture(current => current && { ...current, questions: [...current.questions, answer] });
      setDraft("");
    } catch (cause) {
      setAskError(messageOf(cause));
      setDraft(value);
    } finally { setAsking(null); }
  }

  async function retry() {
    setRetrying(true);
    try {
      await request(`/lecture-helper/lectures/${id}/retry`, { method: "POST" });
      await load();
    } catch (cause) { notify({ title: messageOf(cause), tone: "error" }); }
    finally { setRetrying(false); }
  }

  async function remove() {
    if (!await confirm({
      title: say("Delete this lecture?"), description: say("Its notes, cards and questions will be removed for good."),
      confirmLabel: say("Delete"), cancelLabel: say("Keep it"), tone: "danger",
    })) return;
    try {
      await request(`/lecture-helper/lectures/${id}`, { method: "DELETE" });
      router.replace("/lecture-helper");
    } catch (cause) { notify({ title: messageOf(cause), tone: "error" }); }
  }

  const back = <Link className="lh-back" href="/lecture-helper" prefetch={false}><FiArrowLeft aria-hidden="true" /> {say("All lectures")}</Link>;
  if (!lecture) return <>{back}{error
    ? <ErrorState title={say("The lecture helper could not load")} description={error} onRetry={() => void load()} />
    : <PageSkeleton variant="workspace" label={say("Your lectures")} />}</>;

  const slideText = lecture.pages?.find(page => page.page === slide)?.text;
  const sources = { say, openSlide: setSlide };
  return <>
    {/* The page asks in its own words, so the site-wide "are you sure" step is skipped. */}
    <div className="lh-bar">{back}<button type="button" className="lh-icon" data-phase5-confirmed="true" aria-label={say("Delete lecture")} onClick={() => void remove()}><FiTrash2 aria-hidden="true" /></button></div>
    <header className="lh-title"><p className="lh-muted">{say("Your lecture · only you can see it")}</p><h1 data-academic-content dir="auto">{lecture.title}</h1></header>

    {lecture.status === "PROCESSING" && <section className="lh-box lh-working" role="status">
      <i aria-hidden="true" /><h2>{say("Reading your slides and writing your notes")}</h2>
      <p className="lh-muted">{say("This can take a few minutes. You can leave this page and come back.")}</p>
    </section>}
    {lecture.status === "FAILED" && <section className="lh-box" role="alert">
      <h2>{say("Could not be made")}</h2><p>{say(failureText(lecture.failure))}</p>
      {lecture.can_retry && <button className="pp-button" type="button" disabled={retrying} onClick={() => void retry()}>{say("Try again")}</button>}
    </section>}

    {lecture.status === "READY" && lecture.notes && <>
      <div className="lh-tabs" role="tablist" aria-label={lecture.title}>
        {TABS.map((name, index) => <button key={name} type="button" role="tab" id={`lh-tab-${name}`} aria-controls="lh-panel" aria-selected={tab === name} tabIndex={tab === name ? 0 : -1}
          onClick={() => setTab(name)}
          onKeyDown={event => {
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
            const step = (event.key === "ArrowRight") === (document.documentElement.dir !== "rtl") ? 1 : -1;
            const next = TABS[(index + step + TABS.length) % TABS.length];
            setTab(next);
            document.getElementById(`lh-tab-${next}`)?.focus();
          }}>{say(name)}</button>)}
      </div>
      <div id="lh-panel" role="tabpanel" aria-labelledby={`lh-tab-${tab}`}>
        {tab === "Notes" && <Notes lecture={lecture} {...sources} onExplain={title => void ask(say("Explain “{title}” to me simply.", { title }))} busy={Boolean(asking)} />}
        {/* Kept mounted so that a half-finished round survives a look at the notes. */}
        <div hidden={tab !== "Flashcards"}><Cards cards={lecture.notes.cards} {...sources} /></div>
        {tab === "Ask" && <Ask lecture={lecture} {...sources} asking={asking} error={askError} draft={draft} setDraft={setDraft} onAsk={value => void ask(value)} />}
      </div>
    </>}
    <Modal open={slide !== null} title={say("Slide {n}", { n: slide ?? "" })} onClose={() => setSlide(null)}>
      <p className="lh-slide" data-academic-content dir="auto">{slideText}</p>
    </Modal>
  </>;
}

type Sources = { say: Say; openSlide: (slide: number) => void };

function Slides({ slides, check, say, openSlide }: Sources & { slides: number[]; check?: boolean }) {
  return <span className="lh-refs">
    {slides.map(slide => <button key={slide} type="button" className="lh-ref" onClick={() => openSlide(slide)}>{say("Slide {n}", { n: slide })}</button>)}
    {check && <em>{say("Check this number on the slide")}</em>}
  </span>;
}

function Notes({ lecture, onExplain, busy, ...sources }: Sources & { lecture: Lecture; onExplain: (title: string) => void; busy: boolean }) {
  const { say } = sources;
  const notes = lecture.notes!;
  const words = new Map(lecture.words.map(part => [part.id, part]));
  return <div className="lh-notes">
    {notes.sections.map((section, index) => <section key={index}>
      <div className="lh-box">
        <h2 data-academic-content dir="auto">{section.title}</h2>
        <ul>{section.points.map((point, key) => <li key={key}><span data-academic-content dir="auto">{point.text}</span> <Slides slides={point.slides} check={point.check} {...sources} /></li>)}</ul>
        <button type="button" className="lh-explain" disabled={busy} onClick={() => onExplain(section.title)}>{say("Explain this to me")}</button>
      </div>
      {section.words.map(word => {
        const part = words.get(word);
        return part && <blockquote key={word} className="lh-doctor"><small>{say("The doctor said")}{part.time && ` · ${part.time}`}</small><p data-academic-content dir="auto">{part.text}</p></blockquote>;
      })}
    </section>)}
    <footer className="lh-muted">
      <p>{say("Made by AI from your lecture. Check it against your slides.")}</p>
      {notes.unused_slides.length > 0 && <p>{say("Not in the notes: slides {n}", { n: notes.unused_slides.join(", ") })}</p>}
      {notes.picture_slides.length > 0 && <p>{say("Pictures only, look at the original: slides {n}", { n: notes.picture_slides.join(", ") })}</p>}
    </footer>
  </div>;
}

function Cards({ cards, ...sources }: Sources & { cards: LectureCard[] }) {
  const { say } = sources;
  const [queue, setQueue] = useState(() => cards.map((_, index) => index));
  const [turned, setTurned] = useState(false);
  const card = cards[queue[0]];
  if (!card) return <section className="lh-box lh-done"><h2>{say("You knew every card.")}</h2><button type="button" className="pp-button" onClick={() => setQueue(cards.map((_, index) => index))}>{say("Start over")}</button></section>;
  const next = (knew: boolean) => { setTurned(false); setQueue(([first, ...rest]) => knew ? rest : [...rest, first]); };
  return <div className="lh-cards">
    <p className="lh-muted" role="status">{say("Card {n} of {m}", { n: cards.length - queue.length + 1, m: cards.length })}</p>
    {/* A new card starts face up at once, so its answer never shows while turning back. */}
    <button key={`${queue.length}-${queue[0]}`} type="button" className={`lh-card ${turned ? "turned" : ""}`} aria-pressed={turned} onClick={() => setTurned(value => !value)}>
      <span className="lh-face" aria-hidden={turned}><b data-academic-content dir="auto">{card.front}</b><small>{say("Tap to turn")}</small></span>
      <span className="lh-face lh-backface" aria-hidden={!turned}><b data-academic-content dir="auto">{card.back}</b></span>
    </button>
    <div className="lh-card-source">{turned && <Slides slides={card.slides} check={card.check} {...sources} />}</div>
    <div className="lh-rate"><button type="button" disabled={!turned} onClick={() => next(false)}>{say("Again")}</button><button type="button" disabled={!turned} className="knew" onClick={() => next(true)}>{say("I knew it")}</button></div>
  </div>;
}

function Ask({ lecture, asking, error, draft, setDraft, onAsk, ...sources }: Sources & {
  lecture: Lecture; asking: string | null; error: string | null; draft: string; setDraft: (value: string) => void; onAsk: (value: string) => void;
}) {
  const { say } = sources;
  const words = new Map(lecture.words.map(part => [part.id, part]));
  const latest = useRef<HTMLParagraphElement>(null);
  const count = lecture.questions.length;
  useEffect(() => { if (count || asking) latest.current?.scrollIntoView({ block: "start" }); }, [count, asking]);
  return <div className="lh-ask">
    <div aria-live="polite">
      {lecture.questions.map(({ id, question, answer }, index) => <article key={id}>
        <p ref={index === count - 1 && !asking ? latest : undefined} className="lh-me" data-academic-content dir="auto">{question}</p>
        <div className="lh-box">
          {answer.found ? <p className="lh-answer" data-academic-content dir="auto">{answer.text}</p> : <p>{say("This is not in your lecture, so I will not guess.")}</p>}
          {answer.found && <Slides slides={answer.slides} check={answer.check} {...sources} />}
          {answer.words.map(word => {
            const part = words.get(word);
            return part && <details key={word} className="lh-quote"><summary>{say("Doctor")}{part.time && ` · ${part.time}`}</summary><p data-academic-content dir="auto">{part.text}</p></details>;
          })}
        </div>
      </article>)}
      {asking && <article><p ref={latest} className="lh-me" data-academic-content dir="auto">{asking}</p><p className="lh-muted">{say("Thinking…")}</p></article>}
    </div>
    {error && <p className="lh-error" role="alert">{error}</p>}
    <form onSubmit={event => { event.preventDefault(); onAsk(draft); }}>
      <textarea rows={2} maxLength={1000} value={draft} dir="auto" placeholder={say("Ask about this lecture")} aria-label={say("Ask about this lecture")} onChange={event => setDraft(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); onAsk(draft); } }} />
      <button type="submit" className="pp-button" aria-label={say("Send")} disabled={Boolean(asking) || draft.trim().length < 2}><FiSend aria-hidden="true" /></button>
    </form>
    <p className="lh-muted">{say("Answers come from this lecture only.")} {say("Made by AI from your lecture. Check it against your slides.")}</p>
  </div>;
}

const ACCESS: [HelperAccess, string][] = [
  ["OFF", "Nobody"], ["ADMIN", "Only administrators"], ["STAFF", "Administrators and instructors"], ["STUDENTS", "Everyone, students too"],
];

function HelperSettingsPanel({ onSaved }: { onSaved: () => void }) {
  const { request } = useAuth();
  const { notify } = useUx();
  const [value, setValue] = useState<HelperSettings | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { request<HelperSettings>("/lecture-helper/settings").then(setValue).catch(cause => notify({ title: messageOf(cause), tone: "error" })); }, [request, notify]);
  if (!value) return null;
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!value) return;
    setBusy(true);
    try {
      const { access, daily_lectures, monthly_budget_usd } = value;
      setValue(await request<HelperSettings>("/lecture-helper/settings", { method: "PUT", body: { access, daily_lectures, monthly_budget_usd } }));
      notify({ title: "Saved", tone: "success" });
      onSaved();
    } catch (cause) { notify({ title: messageOf(cause), tone: "error" }); }
    finally { setBusy(false); }
  }
  return <form className="lh-box lh-settings" onSubmit={save} aria-label="Helper settings">
    <label className="lh-field"><span>Who can use it</span><select value={value.access} onChange={event => setValue({ ...value, access: event.target.value as HelperAccess })}>{ACCESS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <label className="lh-field"><span>Lectures a day for each person</span><input type="number" min={1} max={50} required value={value.daily_lectures} onChange={event => setValue({ ...value, daily_lectures: event.target.valueAsNumber })} /></label>
    <label className="lh-field"><span>Most to spend in a month ($)</span><input type="number" min={0} max={1000} step="0.01" required value={value.monthly_budget_usd} onChange={event => setValue({ ...value, monthly_budget_usd: event.target.valueAsNumber })} /></label>
    <button className="pp-button" type="submit" disabled={busy}>Save</button>
    <p className="lh-muted">This month: ${value.month.spent_usd.toFixed(2)} spent, {value.month.lectures} lectures, {value.month.questions} questions.</p>
    {!value.configured && <p className="lh-error">The AI key is missing on the server, so the helper is closed.</p>}
  </form>;
}
