"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
} from "react";
import {
  FiArrowLeft,
  FiArrowRight,
  FiCheck,
  FiEdit3,
  FiHelpCircle,
  FiInbox,
  FiLock,
  FiMessageSquare,
  FiPlus,
  FiRefreshCw,
  FiSend,
  FiTrash2,
} from "react-icons/fi";
import { apiRequest, type RequestOptions } from "@/lib/api";
import { useAuth } from "./auth-provider";
import { useLocale } from "./locale-provider";
import { ProductShell } from "./product-shell";
import { ProtectedRoute } from "./protected-route";
import { BrandLockup } from "./brand";
import { ThemeToggle } from "./app-theme";
import {
  FeedbackAttachment,
  FeedbackFilePicker,
  appendFeedbackFiles,
  type FeedbackTransport,
} from "./feedback-files";
import {
  feedbackAreas,
  feedbackKinds,
  feedbackStatuses,
  feedbackText,
  safeFeedbackPath,
  supportCategories,
  supportImpacts,
  type FeedbackChannel,
  type FeedbackKind,
  type FeedbackArea,
  type FeedbackStatus,
  type FeedbackTicket,
  type FeedbackList,
  type FeedbackMessage,
  type SupportCategory,
  type SupportImpact,
} from "./feedback-model";
import "./feedback-workspace.css";

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Please try again";
const emptyList: FeedbackList = {
  data: [],
  total: 0,
  page: 1,
  total_pages: 0,
  summary: { total: 0, open: 0, needs_info: 0, resolved: 0 },
};
function useText() {
  const { locale } = useLocale();
  return { locale, t: (value: string) => feedbackText(locale, value) };
}
function Status({ value }: { value: FeedbackStatus }) {
  const { t } = useText();
  return (
    <span className={`feedback-status status-${value.toLowerCase()}`}>
      {t(feedbackStatuses[value])}
    </span>
  );
}
function privateKey() {
  return btoa(
    String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))),
  )
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}
function checkedCode(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.[A-Za-z0-9_-]{43}$/i.test(
    value,
  );
}

function RequestForm({
  channel,
  transport,
  base,
  guest = false,
  onSaved,
  onCancel,
  initial,
  draftKey,
}: {
  channel: FeedbackChannel;
  transport: FeedbackTransport;
  base: string;
  guest?: boolean;
  onSaved: (ticket: FeedbackTicket) => void;
  onCancel: () => void;
  initial?: FeedbackTicket;
  draftKey?: string;
}) {
  const { locale, t } = useText();
  const search = useSearchParams();
  const [kind, setKind] = useState<FeedbackKind>(
    initial?.kind || "IMPROVEMENT",
  );
  const [area, setArea] = useState<FeedbackArea>(initial?.area || "GENERAL");
  const [category, setCategory] = useState<SupportCategory>(
    initial?.category ||
      ((search.get("topic") || "") in supportCategories
        ? (search.get("topic") as SupportCategory)
        : "OTHER"),
  );
  const [impact, setImpact] = useState<SupportImpact>(
    initial?.impact || "LIMITED",
  );
  const [title, setTitle] = useState(initial?.title || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [steps, setSteps] = useState(initial?.steps || "");
  const [expected, setExpected] = useState(initial?.expected || "");
  const [reference, setReference] = useState(initial?.reference || "");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [source, setSource] = useState(
    initial?.source_path || safeFeedbackPath(search.get("from")),
  );
  const [diagnostics, setDiagnostics] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [restored, setRestored] = useState(false);
  const clientId = useRef("");
  const heading = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  const support = channel === "SUPPORT";
  useEffect(() => {
    heading.current?.focus();
  }, []);
  useEffect(() => {
    if (draftKey && !initial) {
      try {
        const raw = sessionStorage.getItem(draftKey);
        if (raw) {
          const draft = JSON.parse(raw);
          if (typeof draft.title === "string") setTitle(draft.title);
          if (typeof draft.description === "string")
            setDescription(draft.description);
          if (draft.kind in feedbackKinds) setKind(draft.kind);
          if (draft.area in feedbackAreas) setArea(draft.area);
          if (draft.category in supportCategories) setCategory(draft.category);
          if (draft.impact in supportImpacts) setImpact(draft.impact);
          if (typeof draft.steps === "string") setSteps(draft.steps);
          if (typeof draft.expected === "string") setExpected(draft.expected);
          if (typeof draft.reference === "string")
            setReference(draft.reference);
        }
      } catch {}
    }
    setRestored(true);
  }, [draftKey, initial]);
  useEffect(() => {
    if (draftKey && restored && !initial) {
      try {
        sessionStorage.setItem(
          draftKey,
          JSON.stringify({
            title,
            description,
            kind,
            area,
            category,
            impact,
            steps,
            expected,
            reference,
          }),
        );
      } catch {}
    }
  }, [
    draftKey,
    restored,
    initial,
    title,
    description,
    kind,
    area,
    category,
    impact,
    steps,
    expected,
    reference,
  ]);
  function paste(event: ClipboardEvent) {
    const added = Array.from(event.clipboardData.files);
    if (!added.length) return;
    event.preventDefault();
    try {
      setFiles(appendFeedbackFiles(files, added, t, guest));
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (source && !safeFeedbackPath(source)) {
      setError(t("Use an internal page path, such as /bundles."));
      return;
    }
    if (
      guest &&
      (files.length > 2 || files.some((file) => file.size > 3 * 1024 * 1024))
    ) {
      setError(
        t("For signed-out support, attach up to two files of 3 MB each."),
      );
      return;
    }
    setBusy(true);
    const fields = {
      kind: support ? "BUG" : kind,
      area: support ? "HOME_AUTH" : area,
      channel,
      title: title.trim(),
      description: description.trim(),
      steps,
      expected,
      ...(support ? { category, impact, reference } : {}),
    };
    try {
      let ticket: FeedbackTicket;
      if (initial)
        ticket = await transport<FeedbackTicket>(`${base}/${initial.id}`, {
          method: "PUT",
          body: { ...fields, version: initial.version },
        });
      else {
        if (!clientId.current) clientId.current = crypto.randomUUID();
        const body = new FormData();
        Object.entries({
          ...fields,
          client_id: clientId.current,
          source_path: source,
          ...(guest
            ? { contact_name: name.trim(), contact_email: email.trim() }
            : {}),
          ...(diagnostics
            ? {
                user_agent: navigator.userAgent,
                viewport_width: window.innerWidth,
                viewport_height: window.innerHeight,
                locale,
              }
            : {}),
        }).forEach(([key, value]) => {
          if (value !== "") body.set(key, String(value));
        });
        files.forEach((file) => body.append("attachments", file));
        ticket = await transport<FeedbackTicket>(base, {
          method: "POST",
          body,
        });
      }
      if (draftKey) {
        try {
          sessionStorage.removeItem(draftKey);
        } catch {}
      }
      onSaved(ticket);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="feedback-composer">
      <button className="feedback-back" type="button" onClick={onCancel}>
        <FiArrowLeft />
        {t("Back")}
      </button>
      <header>
        <span className="feedback-eyebrow">
          <FiLock />
          {t("Private to you and admins")}
        </span>
        <h2 tabIndex={-1} ref={heading}>
          {t(
            initial
              ? "Edit details"
              : support
                ? "New support request"
                : "What would you like to share?",
          )}
        </h2>
        <p>
          {t(
            support
              ? "Tell us what is stopping you. Track the reply in your private conversation."
              : "Your feedback helps us choose what to improve. Every request is reviewed; an idea is not a promise to build it.",
          )}
        </p>
      </header>
      <form onSubmit={(event) => void submit(event)} onPaste={paste}>
        {support ? (
          <>
            <fieldset>
              <legend>{t("What do you need help with?")}</legend>
              <div className="feedback-choice-grid">
                {Object.entries(supportCategories).map(([key, label]) => (
                  <label
                    key={key}
                    className={category === key ? "selected" : ""}
                  >
                    <input
                      type="radio"
                      name="support-topic"
                      value={key}
                      checked={category === key}
                      onChange={() => setCategory(key as SupportCategory)}
                    />
                    <span>{t(label)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label>
              {t("How does this affect you?")}
              <select
                value={impact}
                onChange={(event) =>
                  setImpact(event.target.value as SupportImpact)
                }
              >
                {Object.entries(supportImpacts).map(([key, label]) => (
                  <option value={key} key={key}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <>
            <fieldset>
              <legend>{t("What would you like to share?")}</legend>
              <div className="feedback-choice-grid">
                {Object.entries(feedbackKinds).map(([key, label]) => (
                  <label key={key} className={kind === key ? "selected" : ""}>
                    <input
                      type="radio"
                      name="feedback-kind"
                      checked={kind === key}
                      onChange={() => setKind(key as FeedbackKind)}
                    />
                    <span>{t(label)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label>
              {t("Which part of the site?")}
              <select
                value={area}
                onChange={(event) =>
                  setArea(event.target.value as FeedbackArea)
                }
              >
                {Object.entries(feedbackAreas).map(([key, label]) => (
                  <option key={key} value={key}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {guest && (
          <div className="feedback-form-columns">
            <label>
              {t("Your name")}
              <input
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                minLength={2}
                maxLength={100}
              />
            </label>
            <label>
              {t("Contact email")}
              <input
                autoComplete="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                maxLength={254}
              />
            </label>
          </div>
        )}
        <label>
          {t("Give it a clear title")}
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            minLength={5}
            maxLength={160}
            required
          />
        </label>
        <label>
          {t("Tell us what happened or what you would change")}
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            minLength={10}
            maxLength={8000}
            rows={5}
            required
            aria-describedby="feedback-privacy-note"
          />
        </label>
        <p id="feedback-privacy-note" className="feedback-hint">
          {t("Leave out passwords, codes and full payment-card details.")}
        </p>
        {support && (
          <label>
            {t("Reference (optional)")}
            <input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              maxLength={200}
            />
            <span className="feedback-hint">
              {t(
                "Course name, transaction reference or device request ID. Never include card details, passwords or verification codes.",
              )}
            </span>
          </label>
        )}
        <details>
          <summary>{t("Optional details")}</summary>
          <div className="feedback-optional">
            <label>
              {t("What did you do before the issue appeared?")}
              <textarea
                rows={3}
                maxLength={3000}
                value={steps}
                onChange={(event) => setSteps(event.target.value)}
              />
            </label>
            <label>
              {t("What did you expect to happen?")}
              <textarea
                rows={2}
                maxLength={2000}
                value={expected}
                onChange={(event) => setExpected(event.target.value)}
              />
            </label>
            {!initial && (
              <>
                <label>
                  {t("Related page (optional)")}
                  <input
                    value={source}
                    onChange={(event) => setSource(event.target.value)}
                    maxLength={500}
                    placeholder="/bundles"
                  />
                </label>
                <label className="feedback-check">
                  <input
                    type="checkbox"
                    checked={diagnostics}
                    onChange={(event) => setDiagnostics(event.target.checked)}
                  />
                  <span>{t("Include browser and screen details")}</span>
                </label>
                <p className="feedback-hint">
                  {t(
                    "Helps diagnose layout and device issues. No passwords or answers are collected automatically.",
                  )}
                </p>
              </>
            )}
          </div>
        </details>
        {!initial && (
          <>
            <FeedbackFilePicker
              guest={guest}
              files={files}
              onFiles={setFiles}
              disabled={busy}
            />
            {guest && (
              <p className="feedback-hint">{t("Up to 2 files · 3 MB each")}</p>
            )}
          </>
        )}
        {error && (
          <p
            ref={errorRef}
            tabIndex={-1}
            className="feedback-error"
            role="alert"
          >
            {error}
          </p>
        )}
        <div className="feedback-form-actions">
          <button
            className="feedback-button"
            type="submit"
            disabled={busy}
            aria-busy={busy}
          >
            <FiSend />
            {t(
              busy
                ? "Sending…"
                : initial
                  ? "Save"
                  : support
                    ? "Send support request"
                    : "Send feedback",
            )}
          </button>
          <button
            className="feedback-button secondary"
            type="button"
            disabled={busy}
            onClick={onCancel}
          >
            {t("Cancel")}
          </button>
          {draftKey && (
            <span className="feedback-hint">
              {t("Draft saved on this device")}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}

function Conversation({
  ticket,
  setTicket,
  transport,
  base = "/feedback",
  admin = false,
  guest = false,
  onDelete,
  onEdit,
  onRefresh,
}: {
  ticket: FeedbackTicket;
  setTicket: (ticket: FeedbackTicket) => void;
  transport: FeedbackTransport;
  base?: string;
  admin?: boolean;
  guest?: boolean;
  onDelete: () => void;
  onEdit?: () => void;
  onRefresh?: () => void;
}) {
  const { user } = useAuth();
  const { t, locale } = useText();
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [status, setStatus] = useState(ticket.status);
  const [editing, setEditing] = useState<FeedbackMessage | null>(null);
  const [editBody, setEditBody] = useState("");
  const clientId = useRef("");
  const terminal = ["CLOSED", "RESOLVED"].includes(ticket.status);
  const date = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  useEffect(() => {
    setStatus(ticket.status);
  }, [ticket.status]);
  async function mutate(
    path: string,
    options: RequestOptions,
    message = "Changes saved",
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await transport<FeedbackTicket>(
        `${base}/${ticket.id}${path}`,
        options,
      );
      if (saved) setTicket(saved);
      else setTicket(await transport<FeedbackTicket>(`${base}/${ticket.id}`));
      setNotice(t(message));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  async function reply(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (
      guest &&
      (files.length > 2 || files.some((file) => file.size > 3 * 1024 * 1024))
    ) {
      setError(
        t("For signed-out support, attach up to two files of 3 MB each."),
      );
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (!clientId.current) clientId.current = crypto.randomUUID();
      const form = new FormData();
      form.set("client_id", clientId.current);
      form.set("body", body);
      if (admin) form.set("status", status);
      files.forEach((file) => form.append("attachments", file));
      setTicket(
        await transport<FeedbackTicket>(`${base}/${ticket.id}/messages`, {
          method: "POST",
          body: form,
        }),
      );
      setBody("");
      setFiles([]);
      clientId.current = "";
      setNotice(t("Reply sent"));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (
      !window.confirm(
        `${t("Delete this request and its attachments?")} ${t("This permanently removes the private conversation.")}`,
      )
    )
      return;
    setBusy(true);
    try {
      await transport(`${base}/${ticket.id}`, { method: "DELETE" });
      onDelete();
    } catch (cause) {
      setError(errorMessage(cause));
      setBusy(false);
    }
  }
  function fileGrid(attachments: FeedbackTicket["attachments"]) {
    return (
      <div className="feedback-attachments">
        {attachments.map((file) => (
          <FeedbackAttachment
            key={file.id}
            file={file}
            ticketId={ticket.id}
            transport={transport}
            base={base}
            onRemove={
              !guest && (admin || file.uploaded_by === user?.id)
                ? () => {
                    if (window.confirm(t("Remove this attachment?")))
                      void mutate(`/attachments/${file.id}`, {
                        method: "DELETE",
                      });
                  }
                : undefined
            }
          />
        ))}
      </div>
    );
  }
  return (
    <article className="feedback-thread" aria-label={t("Private conversation")}>
      <header className="feedback-thread-header">
        <div>
          <span className="feedback-eyebrow">
            {t(
              ticket.channel === "SUPPORT"
                ? "Help & support"
                : "Feedback & ideas",
            )}{" "}
            · {ticket.id.slice(0, 8)}
          </span>
          <h2>{ticket.title}</h2>
        </div>
        <div className="feedback-thread-header-tools">
          <Status value={ticket.status} />
          {onRefresh && (
            <button
              type="button"
              className="feedback-icon-button"
              aria-label={t("Refresh")}
              onClick={onRefresh}
            >
              <FiRefreshCw />
            </button>
          )}
        </div>
      </header>
      <div className="feedback-thread-meta">
        <span>
          {t(
            ticket.channel === "SUPPORT" && ticket.category
              ? supportCategories[ticket.category]
              : feedbackAreas[ticket.area],
          )}
        </span>
        <span>{date(ticket.created_at)}</span>
        {ticket.impact && (
          <span
            className={ticket.impact === "BLOCKED" ? "feedback-blocked" : ""}
          >
            {t(supportImpacts[ticket.impact])}
          </span>
        )}
      </div>
      {admin && (
        <section className="feedback-admin-context">
          <strong>{ticket.owner_name}</strong>
          <span>{ticket.owner_email}</span>
          {!ticket.owner_id && (
            <p>
              <FiLock /> {t("Unverified contact")} —{" "}
              {t(
                "Contact details are unverified. Staff must verify identity before changing account access.",
              )}
            </p>
          )}
          <div>
            <span>
              {t(
                !ticket.assigned_to
                  ? "Unassigned"
                  : ticket.assigned_to === user?.id
                    ? "Assigned to you"
                    : "Assigned to a team member",
              )}
            </span>
            <button
              type="button"
              className="feedback-button secondary"
              disabled={busy}
              onClick={() =>
                void mutate("/assignment", {
                  method: "PUT",
                  body: {
                    version: ticket.version,
                    assigned_to:
                      ticket.assigned_to === user?.id ? null : user?.id,
                  },
                })
              }
            >
              {t(
                ticket.assigned_to === user?.id
                  ? "Return to team"
                  : "Take ownership",
              )}
            </button>
          </div>
        </section>
      )}
      <section className="feedback-request-body">
        <p>{ticket.description}</p>
        {ticket.reference && (
          <p>
            <strong>{t("Reference")}: </strong>
            {ticket.reference}
          </p>
        )}
        {ticket.steps && (
          <div>
            <h3>{t("Steps to reproduce")}</h3>
            <p>{ticket.steps}</p>
          </div>
        )}
        {ticket.expected && (
          <div>
            <h3>{t("Expected result")}</h3>
            <p>{ticket.expected}</p>
          </div>
        )}
        {ticket.source_path && (
          <p>
            {t("Reported from")}: <code>{ticket.source_path}</code>
          </p>
        )}
        {ticket.context?.user_agent && (
          <details>
            <summary>{t("Device details")}</summary>
            <p>
              {ticket.context.user_agent} · {ticket.context.viewport_width} ×{" "}
              {ticket.context.viewport_height}
            </p>
          </details>
        )}
        {fileGrid(ticket.attachments)}
      </section>
      <div className="feedback-thread-actions">
        {onEdit && (
          <button type="button" disabled={busy} onClick={onEdit}>
            <FiEdit3 />
            {t("Edit details")}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void mutate("/status", {
              method: "PUT",
              body: {
                status: terminal ? "OPEN" : "CLOSED",
                version: ticket.version,
              },
            })
          }
        >
          {t(terminal ? "Reopen request" : "Close request")}
        </button>
        <button
          type="button"
          disabled={busy}
          className="feedback-danger"
          onClick={() => void remove()}
        >
          <FiTrash2 />
          {t("Delete request")}
        </button>
      </div>
      {!admin && ticket.status === "RESOLVED" && (
        <section className="feedback-resolution">
          <FiCheck />
          <div>
            <h3>{t("Was the problem solved?")}</h3>
            <div>
              <button
                type="button"
                disabled={busy}
                className="feedback-button"
                onClick={() =>
                  void mutate("/status", {
                    method: "PUT",
                    body: { status: "CLOSED", version: ticket.version },
                  })
                }
              >
                {t("Yes, everything works")}
              </button>
              <button
                type="button"
                disabled={busy}
                className="feedback-button secondary"
                onClick={() =>
                  void mutate("/status", {
                    method: "PUT",
                    body: { status: "OPEN", version: ticket.version },
                  })
                }
              >
                {t("I still need help")}
              </button>
            </div>
          </div>
        </section>
      )}
      <section className="feedback-conversation">
        <h3>
          <FiMessageSquare />
          {t("Conversation")}
        </h3>
        {ticket.has_more && (
          <button
            type="button"
            className="feedback-button secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const older = await transport<{
                  messages: FeedbackMessage[];
                  has_more: boolean;
                }>(
                  `${base}/${ticket.id}/messages?before=${ticket.messages[0].id}`,
                );
                setTicket({
                  ...ticket,
                  messages: [...older.messages, ...ticket.messages],
                  has_more: older.has_more,
                });
              } catch (cause) {
                setError(errorMessage(cause));
              } finally {
                setBusy(false);
              }
            }}
          >
            {t("Load earlier replies")}
          </button>
        )}
        <div className="feedback-timeline">
          <p className="feedback-event">
            <FiInbox />
            {t("Request received")} · {date(ticket.created_at)}
          </p>
          {ticket.messages.map((message) =>
            message.kind !== "COMMENT" ? (
              <p className="feedback-event" key={message.id}>
                {message.kind === "STATUS" && message.new_status ? (
                  <>
                    <FiCheck />
                    {t(feedbackStatuses[message.new_status])}
                  </>
                ) : (
                  t(message.body)
                )}{" "}
                · {date(message.created_at)}
              </p>
            ) : (
              <section
                className={`feedback-message ${message.author_role === "SYSTEM_ADMIN" ? "from-admin" : ""}`}
                key={message.id}
              >
                <header>
                  <strong>
                    {t(
                      message.author_role === "SYSTEM_ADMIN"
                        ? "Admin team"
                        : guest || message.author_id === user?.id
                          ? "You"
                          : "Student",
                    )}
                  </strong>
                  <time dateTime={message.created_at}>
                    {date(message.created_at)}
                  </time>
                </header>
                {message.deleted_at ? (
                  <p className="feedback-hint">{t("Reply removed")}</p>
                ) : (
                  <>
                    <p>{message.body}</p>
                    {fileGrid(message.attachments)}
                    {message.edited_at && (
                      <span className="feedback-hint">{t("edited")}</span>
                    )}
                    {!guest && (admin || message.author_id === user?.id) && (
                      <footer>
                        {message.author_id === user?.id && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setEditing(message);
                              setEditBody(message.body);
                            }}
                          >
                            {t("Edit reply")}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm(t("Remove this reply?")))
                              void mutate(`/messages/${message.id}`, {
                                method: "DELETE",
                              });
                          }}
                        >
                          {t("Remove reply")}
                        </button>
                      </footer>
                    )}
                  </>
                )}
              </section>
            ),
          )}
        </div>
        {editing && (
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              await mutate(`/messages/${editing.id}`, {
                method: "PUT",
                body: { body: editBody, version: editing.version },
              });
              setEditing(null);
            }}
          >
            <label>
              {t("Edit reply")}
              <textarea
                required
                minLength={1}
                maxLength={8000}
                value={editBody}
                onChange={(event) => setEditBody(event.target.value)}
              />
            </label>
            <button type="submit" disabled={busy} className="feedback-button">
              {t("Save")}
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="feedback-button secondary"
            >
              {t("Cancel")}
            </button>
          </form>
        )}
        <form
          className="feedback-reply-form"
          onSubmit={(event) => void reply(event)}
          onPaste={(event) => {
            const added = Array.from(event.clipboardData.files);
            if (added.length) {
              event.preventDefault();
              try {
                setFiles(appendFeedbackFiles(files, added, t, guest));
              } catch (cause) {
                setError(errorMessage(cause));
              }
            }
          }}
        >
          <label>
            {t("Write a reply")}
            <textarea
              rows={3}
              maxLength={8000}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder={t("Add a reply or attach a file.")}
            />
          </label>
          <FeedbackFilePicker
            guest={guest}
            files={files}
            onFiles={setFiles}
            disabled={busy}
          />
          {guest && (
            <p className="feedback-hint">{t("Up to 2 files · 3 MB each")}</p>
          )}
          {admin && (
            <label>
              {t("Current status")}
              <select
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as FeedbackStatus)
                }
              >
                {Object.entries(feedbackStatuses)
                  .filter(
                    ([key]) =>
                      ticket.channel !== "SUPPORT" || key !== "PLANNED",
                  )
                  .map(([key, label]) => (
                    <option value={key} key={key}>
                      {t(label)}
                    </option>
                  ))}
              </select>
              <button
                className="feedback-button secondary"
                type="button"
                disabled={busy || status === ticket.status}
                onClick={() =>
                  void mutate("/status", {
                    method: "PUT",
                    body: { status, version: ticket.version },
                  })
                }
              >
                {t("Apply status")}
              </button>
            </label>
          )}
          <button
            type="submit"
            className="feedback-button"
            disabled={busy || (!body.trim() && !files.length)}
            aria-busy={busy}
          >
            <FiSend />
            {t(
              busy
                ? "Sending…"
                : terminal && !admin
                  ? "Reply and reopen"
                  : "Send reply",
            )}
          </button>
        </form>
      </section>
      {error && (
        <p className="feedback-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="feedback-success" role="status">
          {notice}
        </p>
      )}
    </article>
  );
}

function Workspace({
  admin = false,
  initialChannel = "FEEDBACK",
}: {
  admin?: boolean;
  initialChannel?: FeedbackChannel;
}) {
  const { request, user } = useAuth();
  const { t, locale } = useText();
  const search = useSearchParams();
  const [channel, setChannel] = useState<FeedbackChannel>(initialChannel);
  const [list, setList] = useState(emptyList);
  const [ticket, setTicket] = useState<FeedbackTicket | null>(null);
  const [selected, setSelected] = useState(search.get("request") || "");
  const [creating, setCreating] = useState(search.get("new") === "1");
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useState("");
  // Administrators start with the conversations nobody on the team has answered.
  const [waitingOnly, setWaitingOnly] = useState(admin);
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState("");
  const selection = useRef(0);
  useEffect(() => {
    const value = search.get("request");
    if (search.get("new") === "1") {
      setCreating(true);
      setEditing(false);
    }
    if (value) {
      setSelected(value);
      setCreating(false);
    }
  }, [search]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => {
        setLoading(true);
        const params = new URLSearchParams({ page: String(page), limit: "20" });
        if (waitingOnly) params.set("waiting", "true");
        else params.set("channel", channel);
        if (filter) params.set("status", filter);
        if (term.trim()) params.set("search", term.trim());
        void request<FeedbackList>(`/feedback?${params}`, {
          signal: controller.signal,
        })
          .then((result) => {
            setList(result);
            setError("");
            if (admin) window.dispatchEvent(new Event("mdp:messages-changed"));
          })
          .catch((cause) => {
            if (!controller.signal.aborted) setError(errorMessage(cause));
          })
          .finally(() => {
            if (!controller.signal.aborted) setLoading(false);
          });
      },
      term ? 250 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [request, channel, filter, term, page, revision, waitingOnly, admin]);
  useEffect(() => {
    if (!selected) {
      setTicket(null);
      return;
    }
    const controller = new AbortController();
    const current = ++selection.current;
    setDetailLoading(true);
    void request<FeedbackTicket>(`/feedback/${encodeURIComponent(selected)}`, {
      signal: controller.signal,
    })
      .then((result) => {
        if (selection.current === current) {
          setTicket(result);
          setChannel(result.channel);
          setList((value) => ({
            ...value,
            data: value.data.map((item) =>
              item.id === selected ? { ...item, unread: false } : item,
            ),
          }));
        }
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setDetailLoading(false);
      });
    return () => controller.abort();
  }, [selected, request, revision]);
  // Poll only the visible workspace; the same in-app conversation is the delivery channel.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible" && !creating && !editing)
        setRevision((value) => value + 1);
    }, 60000);
    return () => window.clearInterval(id);
  }, [creating, editing]);
  const saved = (value: FeedbackTicket) => {
    setCreating(false);
    setEditing(false);
    setSelected(value.id);
    setTicket(value);
    setRevision((current) => current + 1);
  };
  const support = channel === "SUPPORT";
  return (
    <ProductShell>
      <main className={`feedback-workspace ${admin ? "adm-messages" : ""} ${selected ? "has-selection" : ""}`}>
        <header className="feedback-page-header">
          <div>
            {!admin && (
              <span className="feedback-eyebrow">
                <FiLock />
                {t("Private to you and admins")}
              </span>
            )}
            <h1>
              {t(
                admin
                  ? "Messages"
                  : support
                    ? "Help with what matters now."
                    : "Your voice, a better study space.",
              )}
            </h1>
            {!admin && (
              <p>
                {t(
                  support
                    ? "Tell us what is stopping you. Track the reply in your private conversation."
                    : "Share an issue, request or idea. Follow the conversation here.",
                )}
              </p>
            )}
          </div>
          {!admin && (
            <button
              className="feedback-button"
              type="button"
              onClick={() => {
                setCreating(true);
                setEditing(false);
              }}
            >
              <FiPlus />
              {t(support ? "New support request" : "Share feedback")}
            </button>
          )}
        </header>
        {admin ? (
          <nav className="feedback-channel-tabs adm-chips" aria-label={t("All requests")}>
            {(["WAITING", "SUPPORT", "FEEDBACK"] as const).map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={
                  value === "WAITING"
                    ? waitingOnly
                    : !waitingOnly && channel === value
                }
                onClick={() => {
                  setWaitingOnly(value === "WAITING");
                  if (value !== "WAITING") setChannel(value);
                  setSelected("");
                  setPage(1);
                  setFilter("");
                }}
              >
                {t(
                  value === "WAITING"
                    ? "Waiting for you"
                    : value === "SUPPORT"
                      ? "Help requests"
                      : "Ideas and feedback",
                )}
              </button>
            ))}
          </nav>
        ) : (
          <Link
            className="feedback-route-card"
            href={support ? "/feedback" : "/support"}
            onNavigate={() => {
              setChannel(support ? "FEEDBACK" : "SUPPORT");
              setSelected("");
              setTicket(null);
              setCreating(false);
              setEditing(false);
              setPage(1);
              setFilter("");
            }}
          >
            {support ? <FiMessageSquare /> : <FiHelpCircle />}
            <span>
              <strong>
                {t(support ? "Feedback & ideas" : "Need help now?")}
              </strong>
              <span>
                {t(
                  support
                    ? "Your feedback helps us choose what to improve. Every request is reviewed; an idea is not a promise to build it."
                    : "Payment, access, devices or sign-in problems belong in support.",
                )}
              </span>
            </span>
            <FiArrowRight />
          </Link>
        )}
        {creating || editing ? (
          <RequestForm
            channel={editing && ticket ? ticket.channel : channel}
            transport={request}
            base="/feedback"
            initial={editing && ticket ? ticket : undefined}
            draftKey={
              editing ? undefined : `mdp:feedback-draft:${user?.id}:${channel}`
            }
            onSaved={saved}
            onCancel={() => {
              setCreating(false);
              setEditing(false);
            }}
          />
        ) : (
          <div className="feedback-inbox-layout">
            <aside
              className="feedback-request-list"
              aria-label={t(admin ? "Student requests" : "My requests")}
            >
              <div className="feedback-list-tools">
                <label className="feedback-sr-only" htmlFor="feedback-search">
                  {t("Search requests")}
                </label>
                <input
                  id="feedback-search"
                  type="search"
                  placeholder={t("Search requests")}
                  value={term}
                  maxLength={120}
                  onChange={(event) => {
                    setTerm(event.target.value);
                    setPage(1);
                  }}
                />
                <div hidden={waitingOnly}>
                  <label
                    className="feedback-sr-only"
                    htmlFor="feedback-status-filter"
                  >
                    {t("All statuses")}
                  </label>
                  <select
                    id="feedback-status-filter"
                    value={filter}
                    onChange={(event) => {
                      setFilter(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">{t("All statuses")}</option>
                    {Object.entries(feedbackStatuses)
                      .filter(([key]) => !support || key !== "PLANNED")
                      .map(([key, label]) => (
                        <option key={key} value={key}>
                          {t(label)}
                        </option>
                      ))}
                  </select>
                  <button
                    className="feedback-icon-button"
                    aria-label={t("Refresh")}
                    type="button"
                    onClick={() => setRevision((value) => value + 1)}
                  >
                    <FiRefreshCw />
                  </button>
                </div>
                {!admin && (
                  <p>
                    {list.total} {t("My requests")}
                  </p>
                )}
              </div>
              {loading && (
                <p className="feedback-loading" role="status">
                  {t("Loading…")}
                </p>
              )}
              {!loading && !list.data.length && (
                <div className="feedback-empty">
                  <FiInbox />
                  <h2>
                    {t(
                      term || filter
                        ? "Nothing matches these filters"
                        : waitingOnly
                          ? "Everyone has an answer"
                          : "No requests yet",
                    )}
                  </h2>
                  {!admin && (
                    <p>{t("Your next idea or issue can start here.")}</p>
                  )}
                </div>
              )}
              {list.data.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={`feedback-request-row ${selected === item.id ? "selected" : ""}`}
                  aria-current={selected === item.id ? "true" : undefined}
                  onClick={() => {
                    setSelected(item.id);
                    setTicket(null);
                  }}
                >
                  <span className="feedback-row-top">
                    <Status value={item.status} />
                    {item.unread && (
                      <span className="feedback-unread">
                        {t("New activity")}
                      </span>
                    )}
                  </span>
                  <strong>{item.title}</strong>
                  <span className="feedback-row-preview">{item.preview}</span>
                  <span className="feedback-row-bottom">
                    {admin && <span>{item.owner_name}</span>}
                    <span>
                      {new Intl.DateTimeFormat(locale, {
                        dateStyle: "medium",
                      }).format(new Date(item.updated_at))}
                    </span>
                    <span>
                      <FiMessageSquare /> {item.reply_count}
                    </span>
                  </span>
                  {item.impact === "BLOCKED" && (
                    <span className="feedback-blocked">
                      {t("I cannot continue")}
                    </span>
                  )}
                </button>
              ))}
              {list.total_pages > 1 && (
                <div className="feedback-pagination">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((value) => value - 1)}
                  >
                    {t("Back")}
                  </button>
                  <span>
                    {page} / {list.total_pages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= list.total_pages}
                    onClick={() => setPage((value) => value + 1)}
                  >
                    {t("Load more")}
                  </button>
                </div>
              )}
            </aside>
            <div className="feedback-detail">
              <button
                className="feedback-back feedback-mobile-back"
                type="button"
                onClick={() => {
                  setSelected("");
                  setTicket(null);
                }}
              >
                <FiArrowLeft />
                {t("Back to requests")}
              </button>
              {detailLoading && !ticket ? (
                <p role="status" className="feedback-loading">
                  {t("Loading…")}
                </p>
              ) : ticket ? (
                <Conversation
                  key={ticket.id}
                  ticket={ticket}
                  setTicket={setTicket}
                  transport={request}
                  admin={admin}
                  onRefresh={() => setRevision((value) => value + 1)}
                  onDelete={() => {
                    setSelected("");
                    setTicket(null);
                    setRevision((value) => value + 1);
                  }}
                  onEdit={!admin ? () => setEditing(true) : undefined}
                />
              ) : (
                <div className="feedback-empty feedback-empty-detail">
                  <FiMessageSquare />
                  <h2>{t("Choose a request")}</h2>
                  <p>
                    {t("Read the details, add a reply, and follow its status.")}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
        {error && (
          <p className="feedback-error" role="alert">
            {error}
          </p>
        )}
      </main>
    </ProductShell>
  );
}

export function FeedbackWorkspace({
  admin = false,
  support = false,
}: {
  admin?: boolean;
  support?: boolean;
}) {
  return (
    <ProtectedRoute roles={admin ? ["SYSTEM_ADMIN"] : ["STUDENT"]}>
      <Workspace
        admin={admin}
        initialChannel={support || admin ? "SUPPORT" : "FEEDBACK"}
      />
    </ProtectedRoute>
  );
}

function PublicSupport() {
  const { t } = useText();
  const key = useRef("");
  const [ticket, setTicket] = useState<FeedbackTicket | null>(null);
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const transport = useCallback(
    <T,>(path: string, options: RequestOptions = {}) => {
      if (!key.current) key.current = privateKey();
      return apiRequest<T>(path, {
        ...options,
        headers: {
          ...Object.fromEntries(new Headers(options.headers)),
          "X-Support-Key": key.current,
        },
      });
    },
    [],
  );
  async function track(value: string) {
    const trimmed = value.trim();
    if (!checkedCode(trimmed)) {
      setError(t("Tracking code is invalid"));
      return;
    }
    setBusy(true);
    setError("");
    const [id, secret] = trimmed.split(".");
    key.current = secret;
    try {
      const found = await transport<FeedbackTicket>(`/support/public/${id}`);
      setTicket(found);
      setCreating(false);
      setCode(trimmed);
    } catch (cause) {
      setTicket(null);
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    // Remove credentials saved by pre-release builds; tracking keys now stay in memory.
    try {
      sessionStorage.removeItem("mdp:support-case");
    } catch {}
  }, []);
  return (
    <main className="feedback-public">
      <header className="feedback-public-header">
        <BrandLockup />
        <div>
          <ThemeToggle compact />
          <Link href="/login">{t("Sign in")}</Link>
        </div>
      </header>
      <div className="feedback-public-body">
        <header className="feedback-page-header">
          <div>
            <span className="feedback-eyebrow">
              <FiLock />
              {t("Signed-out support")}
            </span>
            <h1>{t("Help with what matters now.")}</h1>
            <p>
              {t(
                "Tell us what is stopping you. Track the reply in your private conversation.",
              )}
            </p>
          </div>
        </header>
        {!creating && !ticket && (
          <div className="feedback-public-options">
            <section>
              <FiHelpCircle />
              <h2>{t("New support request")}</h2>
              <p>
                {t(
                  "Payment, access, devices or sign-in problems belong in support.",
                )}
              </p>
              <button
                type="button"
                className="feedback-button"
                onClick={() => {
                  key.current = privateKey();
                  setCreating(true);
                  setError("");
                }}
              >
                <FiPlus />
                {t("New support request")}
              </button>
            </section>
            <section>
              <FiMessageSquare />
              <h2>{t("Track a request")}</h2>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void track(code);
                }}
              >
                <label>
                  {t("Private tracking code")}
                  <input
                    value={code}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(event) => setCode(event.target.value)}
                    required
                  />
                </label>
                <button
                  className="feedback-button secondary"
                  type="submit"
                  disabled={busy}
                >
                  {t("Open conversation")}
                </button>
              </form>
            </section>
          </div>
        )}
        {creating && (
          <RequestForm
            channel="SUPPORT"
            transport={transport}
            base="/support/public"
            guest
            onCancel={() => setCreating(false)}
            onSaved={(value) => {
              const next = `${value.id}.${key.current}`;
              setCode(next);
              setTicket(value);
              setCreating(false);
            }}
          />
        )}
        {ticket && (
          <>
            <section className="feedback-tracking">
              <FiLock />
              <div>
                <strong>{t("Private tracking code")}</strong>
                <p>
                  {t(
                    "Copy this code before leaving. For privacy, this website does not save it. Reopen your case by pasting the code. Replies appear here.",
                  )}
                </p>
                <input
                  aria-label={t("Private tracking code")}
                  value={code}
                  readOnly
                  autoComplete="off"
                />
                <p>
                  {t(
                    "Keep this code private. Anyone with it can read and reply to this case. It expires after 90 days.",
                  )}
                </p>
                <div>
                  <button
                    type="button"
                    className="feedback-button secondary"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          `${ticket.id}.${key.current}`,
                        );
                        setCopied(true);
                      } catch {
                        setError(t("Please try again"));
                      }
                    }}
                  >
                    {t(copied ? "Copied" : "Copy tracking code")}
                  </button>
                  <button
                    type="button"
                    className="feedback-button secondary"
                    disabled={busy}
                    onClick={() => void track(`${ticket.id}.${key.current}`)}
                  >
                    <FiRefreshCw />
                    {t("Refresh")}
                  </button>
                  <button
                    type="button"
                    className="feedback-button secondary"
                    onClick={() => {
                      setTicket(null);
                      setCreating(false);
                      key.current = "";
                      setCode("");
                      try {
                        sessionStorage.removeItem("mdp:support-case");
                      } catch {}
                    }}
                  >
                    {t("Back")}
                  </button>
                </div>
              </div>
            </section>
            <Conversation
              key={ticket.id}
              ticket={ticket}
              setTicket={setTicket}
              transport={transport}
              base="/support/public"
              guest
              onDelete={() => {
                setTicket(null);
                setCode("");
                key.current = "";
                try {
                  sessionStorage.removeItem("mdp:support-case");
                } catch {}
              }}
            />
          </>
        )}
        {error && (
          <p className="feedback-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
export function SupportPage() {
  const { user, loading } = useAuth();
  if (loading)
    return (
      <main className="feedback-public">
        <p role="status">Loading…</p>
      </main>
    );
  if (user?.role === "STUDENT") return <FeedbackWorkspace support />;
  if (user?.role === "SYSTEM_ADMIN") return <FeedbackWorkspace admin support />;
  return <PublicSupport />;
}
