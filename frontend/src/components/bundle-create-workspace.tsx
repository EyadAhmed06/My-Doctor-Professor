"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { FiArrowLeft, FiArrowRight, FiBox, FiCalendar, FiCheck, FiLayers, FiLock } from "react-icons/fi";
import { useAuth } from "./auth-provider";
import { ProductShell } from "./product-shell";
import { emptyTeachingScope, scopedTeachingHref, useTeachingScope } from "./teaching-scope";
import { useUx } from "./ux-provider";
import "./instructor-refinement.css";

function slugFor(value: string) {
  return value.normalize("NFKC").toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 120);
}

export function BundleCreateWorkspace() {
  const { request } = useAuth();
  const { scope, semesters, updateScope } = useTeachingScope();
  const { notify } = useUx();
  const router = useRouter();
  const initialSemester = semesters.find(term => term.id === scope.semester_id)?.semesterNumber || 3;
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [customSlug, setCustomSlug] = useState(false);
  const [description, setDescription] = useState("");
  const [semester, setSemester] = useState(initialSemester);
  const [access, setAccess] = useState("FREE");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("EGP");
  const [expiry, setExpiry] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const resolvedSlug = customSlug ? slug : slugFor(title);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (access === "PAID" && (!Number.isFinite(Number(price)) || Number(price) <= 0)) { setError("Enter a price greater than zero for a paid bundle."); return; }
    setBusy(true); setError("");
    try {
      const result = await request<{ id: string }>("/bundles", { method: "POST", body: {
        title: title.trim(), slug: resolvedSlug, description: description.trim(), semester,
        academic_year: Math.ceil(semester / 2), access_mode: "PUBLIC", is_free: access === "FREE",
        ...(access === "PAID" ? { price_amount: Number(price), price_currency: currency.toUpperCase() } : { price_currency: "EGP" }),
        ...(expiry ? { available_until: new Date(expiry).toISOString() } : {}),
      } });
      const next = { ...emptyTeachingScope, bundle_id: result.id };
      updateScope(next);
      notify({ title: "Draft bundle created", description: "Choose its courses and weeks next.", tone: "success" });
      router.replace(scopedTeachingHref("/bundles?manage=1", next));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The draft could not be created. Your details are still here."); }
    finally { setBusy(false); }
  }

  return <ProductShell><main className="pp-page bundle-create-workspace">
    <Link className="teaching-back-link" href="/bundles"><FiArrowLeft /> All bundles</Link>
    <header className="teaching-workspace-heading"><div><p className="teaching-eyebrow">BUNDLE BUILDER</p><h1>Create a bundle</h1><p>Give your teaching a clear identity. Then choose the courses and weeks it includes.</p></div><span className="teaching-state"><FiLock /> Draft</span></header>
    <ol className="bundle-build-path" aria-label="Bundle setup"><li aria-current="step"><FiBox /><span><b>Identity & access</b><small>You are here</small></span></li><li><FiLayers /><span><b>Courses & weeks</b><small>Choose content next</small></span></li><li><FiCheck /><span><b>Review & publish</b><small>When you are ready</small></span></li></ol>
    <form onSubmit={create} className="bundle-builder-layout">
      <div className="bundle-builder-fields">
        <fieldset disabled={busy}><legend>Bundle identity</legend><p>A name students can recognise in their library.</p>
          <label>Title<input name="title" required minLength={3} maxLength={200} placeholder="e.g. Cardiovascular Medicine · Semester 3" value={title} onChange={e => setTitle(e.target.value)} /></label>
          <div className="bundle-builder-pair"><label>Semester<select name="semester" value={semester} onChange={e => setSemester(Number(e.target.value))}>{Array.from({ length: 8 }, (_, i) => i + 1).map(n => <option key={n} value={n}>Semester {n}</option>)}</select></label><div className="bundle-semester-note"><FiCalendar /><span>Academic year {Math.ceil(semester / 2)}<small>Based on the selected semester</small></span></div></div>
          <label>Description <small>Optional</small><textarea name="description" rows={3} maxLength={5000} placeholder="What will students find in this bundle?" value={description} onChange={e => setDescription(e.target.value)} /></label>
          <details className="bundle-link-settings"><summary>Customise bundle link</summary><label>Slug<input name="slug" aria-describedby="bundle-slug-help" minLength={3} maxLength={120} required value={resolvedSlug} onChange={e => { setCustomSlug(true); setSlug(e.target.value); }} /></label><small id="bundle-slug-help">Generated from your title. Use a unique, readable link.</small></details>
          <input type="hidden" value={resolvedSlug} readOnly />
        </fieldset>
        <fieldset disabled={busy}><legend>Access & availability</legend><p>Choose how students access this bundle.</p>
          <div className="bundle-access-options">{["FREE", "PAID"].map(value => <label key={value} className={access === value ? "selected" : ""}><input type="radio" name="access" value={value} checked={access === value} onChange={() => setAccess(value)} /><span><b>{value === "FREE" ? "Free access" : "Paid access"}</b><small>{value === "FREE" ? "No payment required" : "Set the full bundle price"}</small></span></label>)}</div>
          {access === "PAID" && <div className="bundle-builder-pair"><label>Price<input name="price" type="number" min="0.01" step="0.01" required value={price} onChange={e => setPrice(e.target.value)} /></label><label>Currency<input name="currency" minLength={3} maxLength={3} required value={currency} onChange={e => setCurrency(e.target.value)} /></label></div>}
          <label>Bundle expiry <small>Optional · leave empty for no expiry</small><input name="expiry" type="datetime-local" value={expiry} onChange={e => setExpiry(e.target.value)} /></label>
        </fieldset>
      </div>
      <aside className="bundle-builder-review" aria-label="Bundle preview"><p className="teaching-eyebrow">STUDENT LIBRARY PREVIEW</p><div className="bundle-preview-symbol"><FiBox /></div><span className="teaching-state">Semester {semester}</span><h2>{title.trim() || "Your bundle title"}</h2><p>{description.trim() || "Your description will appear here."}</p><dl><div><dt>Access</dt><dd>{access === "FREE" ? "Free" : `${currency.toUpperCase()} ${price || "—"}`}</dd></div><div><dt>Content</dt><dd>Choose after saving</dd></div><div><dt>Publication</dt><dd>Draft</dd></div></dl>
        <p className="bundle-next-step"><FiLayers /><span>Next, select existing courses and weeks. Nothing is published when you create this draft.</span></p>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button className="pp-button" type="submit" disabled={busy || title.trim().length < 3 || resolvedSlug.length < 3}>{busy ? "Creating…" : "Create draft"}<FiArrowRight /></button>
      </aside>
    </form>
  </main></ProductShell>;
}
