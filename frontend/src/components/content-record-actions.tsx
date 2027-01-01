"use client";

import { useState, type FormEvent } from "react";
import { useAuth } from "./auth-provider";
import { Modal } from "./content-modal";
import { WeekNumberChoice } from "./week-number-choice";

type Props = {
  kind: string;
  name: string;
  description: string | null;
  endpoint: string;
  nameField: string;
  /** Weeks only: the name may be empty, and "Week N" can be shown or left out. */
  weekNumber?: { value: number; shown: boolean };
  removable?: boolean;
  afterChange: (removed: boolean) => Promise<void>;
};

export function ContentRecordActions(props: Props) {
  const { request } = useAuth();
  const [action, setAction] = useState<"edit" | "delete" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !action) return;
    const fields = new FormData(event.currentTarget);
    const removing = action === "delete";
    const name = String(fields.get("name") || "").trim();
    if (!removing && !name && !props.weekNumber) { setError("Enter a name."); return; }
    setBusy(true);
    setError("");
    try {
      await request(props.endpoint, removing ? { method: "DELETE" } : {
        method: "PUT",
        body: { [props.nameField]: name, description: String(fields.get("description") || "").trim(), ...(props.weekNumber ? { show_number: fields.get("show_number") === "on" } : {}) },
      });
      setAction(null);
      await props.afterChange(removing);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save this change.");
    } finally {
      setBusy(false);
    }
  }

  function open(next: "edit" | "delete") { setError(""); setAction(next); }

  return <>
    <button className="pp-button secondary" type="button" onClick={() => open("edit")}>Edit {props.kind}</button>
    {props.removable && <button className="pp-button secondary" type="button" onClick={() => open("delete")}>Delete {props.kind}</button>}
    {action && <Modal open title={action === "edit" ? `Edit ${props.kind}` : `Delete ${props.kind}?`} onClose={() => { if (!busy) setAction(null); }}>
      <form className="role-form" onSubmit={submit}>
        {action === "edit" ? <>
          <label>Name<input name="name" required={!props.weekNumber} defaultValue={props.name} /></label>
          {props.weekNumber && <WeekNumberChoice number={props.weekNumber.value} shown={props.weekNumber.shown} />}
          <label>Description<textarea name="description" defaultValue={props.description || ""} /></label>
        </> : <p>Permanently delete “{props.name}”?</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
        <button className="pp-button" disabled={busy}>{action === "edit" ? "Save changes" : "Confirm deletion"}</button>
      </form>
    </Modal>}
  </>;
}
