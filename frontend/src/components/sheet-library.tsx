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

type Output = {
  id: string;
  format: "TXT" | "MCQ" | "Essay" | "Document";
  created: string;
  size: number;
  source: "conversion" | "upload";
  warning?: string;
};
async function attachFile(
  request: ReturnType<typeof useAuth>["request"],
  sheetId: string,
  file: File,
) {
  const body = new FormData();
  body.set("file", file);
  return request<Output>("/sheet-library/" + sheetId + "/outputs", {
    method: "POST",
    body,
  });
}
function SheetFiles({
  sheet,
  mode,
  run,
  refresh,
  review,
}: {
  sheet: Sheet;
  mode: "MCQ" | "Essay" | "Library";
  run: (status: string, act: () => Promise<void>) => Promise<void>;
  refresh: () => Promise<void>;
  review: (file: File) => Promise<void>;
}) {
  const { request } = useAuth();
  const [format, setFormat] = useState(
    sheet.kind === "Notes" || sheet.kind === "Other" ? "Document" : sheet.kind,
  );
  const [preview, setPreview] = useState<{ id: string; text: string } | null>(
    null,
  );
  const [notice, setNotice] = useState("");
  const base = "/sheet-library/" + sheet.id;
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="sheet-files">
      <div className="sheet-convert">
        <select
          aria-label={"JSON format for " + sheet.name}
          value={format}
          onChange={(e) => setFormat(e.target.value)}
        >
          <option value="MCQ">MCQ questions</option>
          <option value="Essay">Essay questions</option>
          <option value="Document">Page text</option>
        </select>
        <button
          type="button"
          onClick={() => {
            if (
              !window.confirm(
                "Confirm you have permission to convert " +
                  sheet.name +
                  ". A private JSON draft will be saved for review.",
              )
            )
              return;
            void run("Converting PDF…", async () => {
              const output = await request<Output>(base + "/convert", {
                method: "POST",
                body: { format, rights: true },
                signal: AbortSignal.timeout(300000),
              });
              await refresh();
              setNotice(
                output.format + " JSON saved. Review it against the PDF.",
              );
            });
          }}
        >
          Convert to JSON
        </button>
        <input
          ref={picker}
          hidden
          type="file"
          accept=".txt,.json"
          aria-label="Choose an existing equivalent"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file)
              void run("Saving file…", async () => {
                await attachFile(request, sheet.id, file);
                await refresh();
                setNotice("File saved with " + sheet.name);
              });
          }}
        />
        <button type="button" onClick={() => picker.current?.click()}>
          Attach JSON or TXT
        </button>
      </div>
      <div role="status">{notice}</div>
      {sheet.outputs?.length ? (
        <div className="sheet-versions">
          <strong>Saved with this PDF · {sheet.outputs.length}</strong>
          {sheet.outputs.map((o) => {
            const ext = o.format === "TXT" ? "txt" : "json";
            const name =
              sheet.name.replace(/\.pdf$/i, "") +
              "-" +
              o.format +
              "-" +
              o.id.slice(0, 8) +
              "." +
              ext;
            const url = base + "/outputs/" + o.id;
            const get = () => request<Blob>(url, { responseType: "blob" });
            return (
              <div className="sheet-version" key={o.id}>
                <div>
                  <b>{o.format === "TXT" ? "TXT" : o.format + " JSON"}</b> ·{" "}
                  {o.source === "upload" ? "Saved copy" : "Converted draft"} ·{" "}
                  {new Date(o.created).toLocaleString()} ·{" "}
                  {Math.ceil(o.size / 1024)} KB
                </div>
                {o.warning && <p>{o.warning}</p>}
                {ext === "json" && o.size > 2097152 && (
                  <p>
                    Split this JSON before importing. The importer accepts up to
                    2 MB.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (preview?.id === o.id) setPreview(null);
                    else
                      void run("Opening…", async () => {
                        const text = await (await get()).text();
                        setPreview({ id: o.id, text });
                      });
                  }}
                >
                  {preview?.id === o.id ? "Close file" : "Preview"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void run("Downloading…", async () =>
                      download(await get(), name),
                    )
                  }
                >
                  Download {ext.toUpperCase()}
                </button>
                {o.format === mode && o.size <= 2097152 && (
                  <button
                    type="button"
                    onClick={() =>
                      void run("Selecting JSON…", async () =>
                        review(
                          new File([await get()], name, {
                            type: "application/json",
                          }),
                        ),
                      )
                    }
                  >
                    Use JSON for review
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Delete this saved copy? The original PDF will stay in the library.",
                      )
                    )
                      void run("Deleting copy…", async () => {
                        await request(url, { method: "DELETE" });
                        setNotice("Copy deleted.");
                        await refresh();
                      });
                  }}
                >
                  Delete copy
                </button>
                {preview?.id === o.id && (
                  <textarea
                    aria-label="Saved file preview"
                    readOnly
                    rows={9}
                    value={preview.text}
                  />
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p>
          No saved copies yet. Convert this PDF or attach your existing files.
        </p>
      )}
    </div>
  );
}

type Sheet = {
  outputs?: Output[];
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
  sheetId,
  build,
}: {
  name: string;
  sheetId?: string;
  build: () => unknown;
}) {
  const { request } = useAuth();
  const [saving, setSaving] = useState(false);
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
      {sheetId && (
        <button
          type="button"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await attachFile(
                request,
                sheetId,
                new File([JSON.stringify(build(), null, 2)], "review.json", {
                  type: "application/json",
                }),
              );
              setWarning("Saved a new JSON copy with the original PDF.");
            } catch (e) {
              setWarning(
                e instanceof Error ? e.message : "Could not save this copy.",
              );
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? "Saving…" : "Save JSON with PDF"}
        </button>
      )}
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
  mode: "MCQ" | "Essay" | "Library";
  onUse?: (file: File, course: string, sheetId: string) => Promise<void>;
  disabled: boolean;
}) {
  const { request } = useAuth();
  const standalone = mode === "Library";
  const [focusId, setFocusId] = useState("");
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
      (!focusId || s.id === focusId) &&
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
    const params = new URLSearchParams(location.search);
    if (standalone || params.get("library") === "1") {
      const timer = setTimeout(() => {
        setFocusId(params.get("source") || "");
        trigger.current?.click();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [standalone]);
  async function retrieveSheet(s: Sheet, use: boolean) {
    const pdf = await request<Blob>("/sheet-library/" + s.id + "/file", {
      responseType: "blob",
    });
    if (!use) {
      download(pdf, s.name);
      return;
    }
    await selectSource(s, new File([pdf], s.name, { type: "application/pdf" }));
  }
  async function selectSource(s: Sheet, file: File) {
    if (!onUse) return;
    await onUse(file, names.has(s.courseId) ? s.courseId : "", s.id);
    setOpen(false);
    setPreview(null);
    setMessage(
      file.name +
        " selected. Check the destination and confirm permission below to inspect it.",
    );
    requestAnimationFrame(() => trigger.current?.focus());
  }
  return (
    <section className="sheet-library" id="sheet-library">
      <button
        type="button"
        hidden={standalone}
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
            Save a PDF once. Each conversion or attachment stays with the
            original. Check draft answers before importing. Only publishing
            makes questions visible to students.
          </p>
          <nav>
            {!standalone && (
              <Link href="/instructor/library">Open full library</Link>
            )}
            <Link href="/instructor/questions/import?library=1">
              MCQ importer
            </Link>
            <Link href="/instructor/questions/import-essay?library=1">
              Essay importer
            </Link>
          </nav>
          <details className="sheet-upload">
            <summary>+ Save a PDF</summary>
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
                  setFocusId("");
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
                <select name="kind" defaultValue={standalone ? "MCQ" : mode}>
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
          </details>
          {focusId && (
            <button type="button" onClick={() => setFocusId("")}>
              Show all sheets
            </button>
          )}
          {standalone && (
            <nav className="sheet-folders" aria-label="Course folders">
              <button
                type="button"
                aria-pressed={!course}
                onClick={() => setCourse("")}
              >
                <FiFolder /> All courses
              </button>
              {courses
                .filter((c) => sheets.some((s) => s.courseId === c.id))
                .map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    aria-pressed={course === c.id}
                    onClick={() => setCourse(c.id)}
                  >
                    <FiFolder />
                    {c.courseName} ·{" "}
                    {sheets.filter((s) => s.courseId === c.id).length}
                  </button>
                ))}
            </nav>
          )}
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
            {(
              sheets.reduce(
                (sum, s) =>
                  sum +
                  s.size +
                  (s.outputs ?? []).reduce((n, o) => n + o.size, 0),
                0,
              ) / 1048576
            ).toFixed(1)}{" "}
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
              <details open={focusId === s.id || filtered.length === 1}>
                <summary>
                  <strong>
                    <FiFileText /> {s.name}
                  </strong>
                  <p>
                    {names.get(s.courseId) || "Archived course"} · {s.kind} ·{" "}
                    {new Date(s.created).toLocaleDateString()} ·{" "}
                    {s.outputs?.length || 0} saved copies
                  </p>
                </summary>
                {standalone ? (
                  <nav>
                    <Link
                      href={
                        "/instructor/questions/import?library=1&source=" + s.id
                      }
                    >
                      Review MCQs
                    </Link>
                    <Link
                      href={
                        "/instructor/questions/import-essay?library=1&source=" +
                        s.id
                      }
                    >
                      Review essays
                    </Link>
                  </nav>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      void run("Selecting PDF…", () => retrieveSheet(s, true))
                    }
                  >
                    Use for {mode} review
                  </button>
                )}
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
                      await load();
                      setMessage("TXT saved with " + s.name);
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
                          " and all its saved TXT and JSON copies? Published questions will stay unchanged.",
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
                <SheetFiles
                  sheet={s}
                  mode={mode}
                  run={run}
                  refresh={load}
                  review={(file) => selectSource(s, file)}
                />
              </details>
            </article>
          ))}
        </fieldset>
      )}
    </section>
  );
}
