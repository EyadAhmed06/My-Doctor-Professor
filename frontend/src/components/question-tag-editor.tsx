"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "./auth-provider";
import { Modal } from "./content-modal";

type Tag = { id: string; tagName: string };
export function QuestionTagEditor({ questionId, linked, refresh }: {
  questionId?: string; linked?: string[]; refresh: () => Promise<void>;
}) {
  const { request } = useAuth();
  const [open, setOpen] = useState(false);
  const [tags, setTags] = useState<Tag[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    request<Tag[]>("/questions/tags/all").then(list => { if (active) setTags(list); })
      .catch(e => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [open, request]);
  async function mutate(path: string, method: "POST" | "PUT" | "DELETE", name?: string) {
    setBusy(true); setError("");
    try {
      await request(path, { method, ...(name ? { body: { tag_name: name } } : {}) });
      setTags(await request<Tag[]>("/questions/tags/all"));
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Tag change failed."); }
    finally { setBusy(false); }
  }
  function save(event: FormEvent<HTMLFormElement>, tag?: Tag) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") || "").trim();
    if (name) void mutate("/questions/tags" + (tag ? "/" + tag.id : ""), tag ? "PUT" : "POST", name);
  }
  return <><button type="button" className="pp-button secondary" onClick={() => setOpen(true)}>{questionId ? "Assign tags" : "Manage tags"}</button>
    {open && <Modal open title={questionId ? "Question tags" : "Manage tags"} onClose={() => setOpen(false)}>
      {error && <p role="alert">{error}</p>}
      {!questionId && <form onSubmit={save}><label>New tag <input name="name" required maxLength={100}/></label><button disabled={busy}>Create tag</button></form>}
      {tags.map(tag => questionId ? <p key={tag.id}>{tag.tagName} <button disabled={busy} onClick={() => void mutate(`/questions/${questionId}/tags/${tag.id}`, linked?.includes(tag.id) ? "DELETE" : "POST")}>{linked?.includes(tag.id) ? "Detach" : "Attach"}</button></p> :
        <form key={tag.id} onSubmit={e => save(e, tag)}><label>Tag <input name="name" defaultValue={tag.tagName} required maxLength={100}/></label>
          <button disabled={busy}>Rename</button> <button type="button" disabled={busy} onClick={() => { if (window.confirm(`Delete tag “${tag.tagName}”?`)) void mutate("/questions/tags/" + tag.id, "DELETE"); }}>Delete</button>
        </form>)}
    </Modal>}
  </>;
}
