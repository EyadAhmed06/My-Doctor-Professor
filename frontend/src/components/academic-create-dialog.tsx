"use client";

import { useState, type FormEvent } from "react";
import { Modal } from "./content-modal";
import { useAuth } from "./auth-provider";
import { useTeachingScope } from "./teaching-scope";

export type AcademicCreation = { kind: "semester" | "course" | "week" | "lecture" | "topic"; parentId?: string; parentName?: string; number?: number };
const fields = {
  semester: [{ name: "semester_number", label: "Semester number", type: "number", required: true }, { name: "title", label: "Title", type: "text" }],
  course: [{ name: "course_name", label: "Course name", type: "text", required: true }, { name: "course_code", label: "Course code", type: "text", required: true }, { name: "slug", label: "URL name", type: "text", required: true }],
  week: [{ name: "week_number", label: "Week number", type: "number", required: true }, { name: "title", label: "Week title", type: "text" }],
  lecture: [{ name: "title", label: "Lecture title", type: "text", required: true }, { name: "lecture_number", label: "Lecture number", type: "number", required: true }, { name: "estimated_duration_minutes", label: "Duration in minutes", type: "number" }],
  topic: [{ name: "topic_name", label: "Topic name", type: "text", required: true }],
} satisfies Record<AcademicCreation["kind"], Array<{ name: string; label: string; type: string; required?: boolean }>>;

export function AcademicCreateDialog({ action, onClose, onCreated }: {
  action: AcademicCreation | null; onClose: () => void;
  onCreated: (kind: AcademicCreation["kind"], id: string) => void;
}) {
  const { request } = useAuth();
  const { semesters } = useTeachingScope();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!action) return null;
  const current = action;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    const body: Record<string, string | number> = {};
    for (const field of fields[current.kind]) {
      const value = String(data.get(field.name) || "").trim();
      if (value) body[field.name] = field.type === "number" ? Number(value) : value;
    }
    if (data.get("description")) body.description = String(data.get("description")).trim();
    const parentId = current.parentId || String(data.get("semester_id") || "");
    const endpoints = {
      semester: "/academic/semesters",
      course: `/academic/semesters/${parentId}/courses`,
      week: `/academic/courses/${parentId}/weeks`,
      lecture: `/academic/weeks/${parentId}/lectures`,
      topic: `/academic/lectures/${parentId}/topics`,
    };
    try {
      const created = await request<{ id: string }>(endpoints[current.kind], { method: "POST", body });
      onCreated(current.kind, created.id);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save this item.");
    } finally { setBusy(false); }
  }

  return <Modal open title={`New ${action.kind}`} onClose={() => { if (!busy) onClose(); }}>
    <form className="role-form teaching-create-form" onSubmit={submit} key={action.kind + (action.parentId || "")}>
      {action.parentName && <p className="teaching-form-context">In {action.parentName}</p>}
      {action.kind === "course" && !action.parentId && <label>Semester<select name="semester_id" required defaultValue="">
        <option value="" disabled>Choose a semester</option>{semesters.map(term => <option key={term.id} value={term.id}>Semester {term.semesterNumber}</option>)}
      </select></label>}
      {fields[action.kind].map(field => <label key={field.name}>{field.label}<input name={field.name} type={field.type} required={"required" in field && field.required} min={field.type === "number" ? 1 : undefined} defaultValue={field.name.endsWith("_number") ? action.number : undefined} pattern={field.name === "slug" ? "[a-z0-9]+(-[a-z0-9]+)*" : undefined} placeholder={field.name === "slug" ? "e.g. clinical-anatomy" : undefined} /></label>)}
      <label>Description<textarea name="description" rows={3} /></label>
      {error && <p role="alert" className="form-error">{error}</p>}
      <footer><button type="button" className="pp-button secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="pp-button" disabled={busy}>{busy ? "Saving…" : `Create ${action.kind}`}</button></footer>
    </form>
  </Modal>;
}
