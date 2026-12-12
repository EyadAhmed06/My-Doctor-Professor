"use client";
import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { FiFolder, FiFileText } from "react-icons/fi";
import { useAuth } from "./auth-provider";
import type { ReviewCandidate } from "./essay-import-model";
import "./sheet-library.css";

export async function importCourses<T>(
  request: ReturnType<typeof useAuth>["request"],
) {
  type Page = { data: T[]; total_pages?: number };
  const base = "/academic/courses?limit=100";
  const first = await request<Page>(base);
  const courses = [...(first.data ?? [])];
  for (let page = 2; page <= (first.total_pages ?? 1); page++) {
    const next = await request<Page>(base + "&page=" + page);
    courses.push(...next.data);
  }
  return courses;
}

type Sheet = {
  id: string;
  courseId: string;
  name: string;
  kind: string;
  created: string;
  size: number;
};
const kinds = ["MCQ", "Essay", "Notes", "Other"];
function download(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export function QuestionExport({
  name,
  build,
}: {
  name: string;
  build: () => unknown;
}) {
  const [warning, setWarning] = useState("");
  return (
    <div className="sheet-export">
      <button
        type="button"
        onClick={() => {
          const blob = new Blob([JSON.stringify(build(), null, 2)], {
            type: "application/json",
          });
          setWarning(
            blob.size > 2 * 1024 * 1024
              ? "Split this file before importing it again. The JSON limit is 2 MB."
              : "",
          );
          download(blob, name.replace(/\.[^.]+$/, "") + ".json");
        }}
      >
        Download question JSON
      </button>
      <small>
        Includes all review rows, even incomplete ones. Check answers before
        importing.
      </small>
      {warning && <p role="status">{warning}</p>}
    </div>
  );
}
export function essaySections(items: ReviewCandidate[]) {
  const sections = new Map<
    string,
    {
      type: string;
      number: number;
      title: string;
      stem: string;
      questions: object[];
    }
  >();
  for (const row of items) {
    const type = row.block_type || "LECTURE";
    const key = JSON.stringify([
      type,
      row.case_number,
      row.section,
      row.case_stem,
    ]);
    if (!sections.has(key))
      sections.set(key, {
        type,
        number: row.case_number,
        title: row.section.replace(/^Lecture \d+: /, ""),
        stem: row.case_stem,
        questions: [],
      });
    sections.get(key)!.questions.push({
      question_number: row.question_number,
      question_text: row.question_text,
      model_answer: row.model_answer,
    });
  }
  return { sections: Array.from(sections.values()) };
}
export function SheetLibrary({
  courses,
  mode,
  onUse,
  disabled,
}: {
  courses: { id: string; courseName: string }[];
  mode: "MCQ" | "Essay";
  onUse: (file: File, course: string) => Promise<void>;
  disabled: boolean;
}) {
  const { request } = useAuth();
  const [open, setOpen] = useState(false),
    [sheets, setSheets] = useState<Sheet[]>([]),
    [course, setCourse] = useState(""),
    [kind, setKind] = useState(""),
    [query, setQuery] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const [preview, setPreview] = useState<{
    name: string;
    text: string;
    pages: number;
    empty: number;
  } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const lock = useRef(false);
  const names = new Map(courses.map((c) => [c.id, c.courseName]));
  const filtered = sheets.filter(
    (s) =>
      (!course || s.courseId === course) &&
      (!kind || s.kind === kind) &&
      (s.name + " " + (names.get(s.courseId) || ""))
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  async function run(label: string, action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(label);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not complete this action. Try again.",
      );
    } finally {
      lock.current = false;
      setBusy("");
    }
  }
  async function load() {
    setSheets(await request<Sheet[]>("/sheet-library"));
  }
  function show() {
    setOpen(true);
    void run("Loading sheets…", load);
  }
  useEffect(() => {
    if (new URLSearchParams(location.search).get("library") === "1")
      trigger.current?.click();
  }, []);
  async function retrieveSheet(s: Sheet, use: boolean) {
    const pdf = await request<Blob>("/sheet-library/" + s.id + "/file", {
      responseType: "blob",
    });
    if (!use) {
      download(pdf, s.name);
      return;
    }
    await onUse(
      new File([pdf], s.name, { type: "application/pdf" }),
      names.has(s.courseId) ? s.courseId : "",
    );
    setOpen(false);
    setPreview(null);
    setMessage(
      s.name +
        " selected. Check the destination and confirm permission below to inspect it.",
    );
    requestAnimationFrame(() => trigger.current?.focus());
  }
  return (
    <section className="sheet-library" id="sheet-library">
      <button
        type="button"
        ref={trigger}
        aria-expanded={open}
        disabled={disabled || !!busy}
        onClick={() => (open ? setOpen(false) : show())}
      >
        <FiFolder /> My PDF library{" "}
        <span>{open ? "Close" : "Browse or save sheets"}</span>
      </button>
      <div role="status">{busy || message}</div>
      {error && <p role="alert">{error}</p>}
      {open && (
        <fieldset disabled={disabled || !!busy}>
          <legend>Private to your account</legend>
          <p>
            Save originals here. Use a PDF in {mode} review to export question
            JSON, or extract plain text for reading. Nothing is published
            automatically.
          </p>
          <nav>
            <Link href="/instructor/questions/import?library=1">
              MCQ importer
            </Link>
            <Link href="/instructor/questions/import-essay?library=1">
              Essay importer
            </Link>
          </nav>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const body = new FormData(form);
              void run("Saving PDF…", async () => {
                const added = await request<Sheet>("/sheet-library", {
                  method: "POST",
                  body,
                });
                setSheets((prev) => [added, ...prev]);
                setQuery("");
                setCourse(added.courseId);
                setKind("");
                form.reset();
                setMessage("Saved " + added.name);
              });
            }}
          >
            <label>
              Save under
              <select name="courseId" required defaultValue="">
                <option disabled value="">
                  Choose course
                </option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.courseName}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Sheet type
              <select name="kind" defaultValue={mode}>
                {kinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              PDF · 50 MB max
              <input
                type="file"
                name="file"
                accept="application/pdf,.pdf"
                required
              />
            </label>
            <label>
              <input type="checkbox" name="rights" value="yes" required /> I
              have permission to store this PDF.
            </label>
            <button type="submit">Save PDF</button>
          </form>
          <div className="sheet-filters">
            <input
              type="search"
              aria-label="Find saved PDF"
              placeholder="Search by sheet or course"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              aria-label="Filter by course"
              value={course}
              onChange={(e) => setCourse(e.target.value)}
            >
              <option value="">All courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.courseName}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by sheet type"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="">All types</option>
              {kinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          {preview && (
            <div className="sheet-preview">
              <strong>
                {preview.name} · {preview.pages} pages
              </strong>
              <p>
                Review the extraction for misread characters.{" "}
                {preview.empty > 0 &&
                  preview.empty + " pages had no readable text."}
              </p>
              <textarea
                aria-label="Extracted text"
                readOnly
                rows={8}
                value={preview.text}
              />
              <button
                type="button"
                onClick={() =>
                  download(
                    new Blob([preview.text], {
                      type: "text/plain;charset=utf-8",
                    }),
                    preview.name.replace(/\.pdf$/i, ".txt"),
                  )
                }
              >
                Download TXT
              </button>
              <button type="button" onClick={() => setPreview(null)}>
                Close preview
              </button>
            </div>
          )}
          <p>
            {filtered.length} sheets ·{" "}
            {(sheets.reduce((sum, s) => sum + s.size, 0) / 1048576).toFixed(1)}{" "}
            MB of 5 GB used
          </p>
          {!busy && !filtered.length && (
            <p>
              {sheets.length
                ? "No matching sheets. Change the filters."
                : "Choose a course and save your first PDF above."}
            </p>
          )}
          {filtered.map((s) => (
            <article key={s.id}>
              <strong>
                <FiFileText /> {s.name}
              </strong>
              <p>
                {names.get(s.courseId) || "Archived course"} · {s.kind} ·{" "}
                {new Date(s.created).toLocaleDateString()}
              </p>
              <button
                type="button"
                onClick={() =>
                  void run("Selecting PDF…", () => retrieveSheet(s, true))
                }
              >
                Use for {mode} review
              </button>
              <button
                type="button"
                onClick={() =>
                  void run("Extracting text…", async () => {
                    setPreview(null);
                    const result = await request<{
                      text: string;
                      pages: number;
                      empty: number;
                    }>("/sheet-library/" + s.id + "/text", {
                      method: "POST",
                      signal: AbortSignal.timeout(300000),
                    });
                    setPreview({ ...result, name: s.name });
                    requestAnimationFrame(() =>
                      document
                        .querySelector<HTMLTextAreaElement>(
                          ".sheet-preview textarea",
                        )
                        ?.focus(),
                    );
                  })
                }
              >
                Extract text
              </button>
              <button
                type="button"
                onClick={() =>
                  void run("Downloading…", () => retrieveSheet(s, false))
                }
              >
                Download PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  const name = window.prompt(
                    "Sheet name",
                    s.name.replace(/\.pdf$/i, ""),
                  );
                  if (name?.trim())
                    void run("Renaming…", async () => {
                      await request("/sheet-library/" + s.id, {
                        method: "PATCH",
                        body: { name },
                      });
                      setPreview(null);
                      await load();
                    });
                }}
              >
                Rename
              </button>
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      "Delete " +
                        s.name +
                        " from your private library? Published questions will stay unchanged.",
                    )
                  )
                    void run("Deleting…", async () => {
                      await request("/sheet-library/" + s.id, {
                        method: "DELETE",
                      });
                      setPreview(null);
                      setSheets((prev) => prev.filter((x) => x.id !== s.id));
                    });
                }}
              >
                Delete
              </button>
            </article>
          ))}
        </fieldset>
      )}
    </section>
  );
}
