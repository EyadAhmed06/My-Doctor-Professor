"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "./auth-provider";
import { Modal } from "./content-modal";

type Reference = { id: string; slug: string; name: string; category: string; drugClass: string; content: Record<string, unknown>; isPublished: boolean };
type Result = { data: Reference[]; total_pages: number };

export function DrugReferenceManager() {
  const { request } = useAuth();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Result>({ data: [], total_pages: 0 });
  const [edit, setEdit] = useState<Reference | "new" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const next = await request<Result>(`/drug-references?page=${page}&limit=20`);
    if (page > Math.max(1, next.total_pages)) setPage(Math.max(1, next.total_pages));
    else setResult(next);
  }, [page, request]);
  useEffect(() => { if (open) void load().catch(e => setError(String(e))); }, [open, load]);
  const current = edit && edit !== "new" ? edit : null;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError("");
    try {
      const content: unknown = JSON.parse(String(fields.content));
      if (!content || typeof content !== "object" || Array.isArray(content)) throw new Error("Content must be a JSON object.");
      await request(current ? "/drug-references/" + current.id : "/drug-references", {
        method: current ? "PUT" : "POST",
        body: { ...fields, content, is_published: fields.is_published === "on" },
      });
      setEdit(null); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save reference."); }
    finally { setBusy(false); }
  }
  async function remove(item: Reference) {
    if (!window.confirm(`Delete reference “${item.name}”?`)) return;
    setBusy(true); setError("");
    try { await request("/drug-references/" + item.id, { method: "DELETE" }); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete reference."); }
    finally { setBusy(false); }
  }
  return <><button className="pp-button secondary" onClick={() => setOpen(true)}>Drug references</button>
    {open && <Modal open wide title="Drug references" onClose={() => { if (!busy) { setEdit(null); setOpen(false); } }}>
      {error && <p role="alert">{error}</p>}
      {edit ? <form className="role-form" onSubmit={save}>
        <label>Name<input name="name" required defaultValue={current?.name}/></label>
        <label>Slug<input name="slug" required defaultValue={current?.slug}/></label>
        <label>Category<input name="category" required defaultValue={current?.category}/></label>
        <label>Drug class<input name="drug_class" required defaultValue={current?.drugClass}/></label>
        <label>Reference content (JSON object)<textarea name="content" required rows={8} defaultValue={JSON.stringify(current?.content || {}, null, 2)}/></label>
        <label><input type="checkbox" name="is_published" defaultChecked={current?.isPublished}/> Published</label>
        <button disabled={busy}>Save reference</button><button type="button" disabled={busy} onClick={() => setEdit(null)}>Cancel</button>
      </form> : <>
        <button onClick={() => setEdit("new")}>Create reference</button>
        {result.data.map(item => <article key={item.id}><strong>{item.name}</strong> · {item.category} · {item.isPublished ? "Published" : "Draft"} <button onClick={() => setEdit(item)}>View / edit</button> <button disabled={busy} onClick={() => void remove(item)}>Delete</button></article>)}
        <button disabled={busy || page <= 1} onClick={() => setPage(page - 1)}>Previous</button> Page {page} <button disabled={busy || page >= result.total_pages} onClick={() => setPage(page + 1)}>Next</button>
      </>}
    </Modal>}
  </>;
}
