"use client";

import { useEffect, useRef, useState } from "react";
import {
  FiDownload,
  FiFileText,
  FiImage,
  FiPaperclip,
  FiPlay,
  FiTrash2,
  FiX,
} from "react-icons/fi";
import type { RequestOptions } from "@/lib/api";
import { useAuth } from "./auth-provider";
import { useLocale } from "./locale-provider";
import {
  feedbackFileAccept,
  feedbackFileTypes,
  feedbackText,
  type FeedbackFile,
} from "./feedback-model";

export const fileSize = (size: number) =>
  size >= 1024 * 1024
    ? `${(size / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1024))} KB`;
export function appendFeedbackFiles(
  current: File[],
  added: File[],
  text: (value: string) => string,
  guest = false,
): File[] {
  const files = [...current, ...added];
  if (
    guest &&
    (files.length > 2 || files.some((file) => file.size > 3 * 1024 * 1024))
  )
    throw new Error(
      text("For signed-out support, attach up to two files of 3 MB each."),
    );
  if (
    files.length > 5 ||
    files.some((file) => !file.size || file.size > 10 * 1024 * 1024)
  )
    throw new Error(
      text("Attach up to five files, each no larger than 10 MB."),
    );
  if (files.some((file) => !feedbackFileTypes.includes(file.type)))
    throw new Error(text("Choose PNG, JPG, WebP, PDF, MP4 or WebM files."));
  return files;
}
function LocalPreview({ file }: { file: File }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!file.type.startsWith("image/")) return;
    const value = URL.createObjectURL(file);
    setUrl(value);
    return () => URL.revokeObjectURL(value);
  }, [file]);
  return url ? (
    <img src={url} alt="" />
  ) : file.type.startsWith("video/") ? (
    <FiPlay />
  ) : (
    <FiFileText />
  );
}
export function FeedbackFilePicker({
  files,
  onFiles,
  disabled = false,
  guest = false,
}: {
  files: File[];
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  guest?: boolean;
}) {
  const { locale } = useLocale();
  const t = (value: string) => feedbackText(locale, value);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  function add(added: File[]) {
    try {
      onFiles(appendFeedbackFiles(files, added, t, guest));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Please try again"));
    }
  }
  return (
    <div className="feedback-file-picker">
      <div
        className="feedback-dropzone"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (!disabled) add(Array.from(event.dataTransfer.files));
        }}
      >
        <FiPaperclip aria-hidden="true" />
        <div>
          <strong>{t("Add screenshots, a file or a short recording")}</strong>
          <p>{t("Drop files here or paste a screenshot into your message.")}</p>
          <small>
            {t(
              guest
                ? "Up to 2 files · 3 MB each"
                : "Up to 5 files · 10 MB each · PNG, JPG, WebP, PDF, MP4, WebM",
            )}
          </small>
        </div>
        <button
          type="button"
          className="feedback-button secondary"
          disabled={disabled}
          onClick={() => input.current?.click()}
        >
          {t("Choose files")}
        </button>
        <input
          ref={input}
          type="file"
          tabIndex={-1}
          accept={feedbackFileAccept}
          multiple
          disabled={disabled}
          aria-label={t("Choose files")}
          onChange={(event) => {
            add(Array.from(event.target.files || []));
            event.target.value = "";
          }}
        />
      </div>
      {error && (
        <p className="feedback-error" role="alert">
          {error}
        </p>
      )}
      {files.length > 0 && (
        <ul className="feedback-selected-files">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`}>
              <span className="feedback-file-thumb">
                <LocalPreview file={file} />
              </span>
              <span>
                <b>{file.name}</b>
                <small>{fileSize(file.size)}</small>
              </span>
              <button
                type="button"
                disabled={disabled}
                aria-label={`${t("Remove")} ${file.name}`}
                onClick={() => onFiles(files.filter((_, i) => i !== index))}
              >
                <FiX />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export type FeedbackTransport = <T>(
  path: string,
  options?: RequestOptions,
) => Promise<T>;
export function FeedbackAttachment({
  file,
  ticketId,
  onRemove,
  transport,
  base = "/feedback",
}: {
  file: FeedbackFile;
  ticketId: string;
  onRemove?: () => void;
  transport?: FeedbackTransport;
  base?: string;
}) {
  const auth = useAuth();
  const request = transport || auth.request;
  const { locale } = useLocale();
  const t = (value: string) => feedbackText(locale, value);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const objectUrl = useRef("");
  const image = file.mime_type.startsWith("image/"),
    video = file.mime_type.startsWith("video/");
  useEffect(() => {
    if (!image || !root.current) return;
    const abort = new AbortController();
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        void request<Blob>(`${base}/${ticketId}/attachments/${file.id}`, {
          responseType: "blob",
          signal: abort.signal,
        })
          .then((blob) => {
            if (!active) return;
            const next = URL.createObjectURL(blob);
            objectUrl.current = next;
            setUrl(next);
          })
          .catch(() => {
            if (active) setError(t("Could not load preview"));
          });
      },
      { rootMargin: "100px" },
    );
    observer.observe(root.current);
    return () => {
      active = false;
      abort.abort();
      observer.disconnect();
      if (objectUrl.current) {
        URL.revokeObjectURL(objectUrl.current);
        objectUrl.current = "";
      }
    };
    // The attachment identity owns its authenticated preview and cleanup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, image, request, ticketId, base]);
  useEffect(() => {
    if (preview && dialog.current && !dialog.current.open)
      dialog.current.showModal();
  }, [preview]);
  useEffect(
    () => () => {
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    [],
  );
  async function open(download: boolean) {
    setBusy(true);
    setError("");
    try {
      let value = objectUrl.current;
      if (!value) {
        value = URL.createObjectURL(
          await request<Blob>(`${base}/${ticketId}/attachments/${file.id}`, {
            responseType: "blob",
          }),
        );
        objectUrl.current = value;
        setUrl(value);
      }
      if (download || (!image && !video)) {
        const link = document.createElement("a");
        link.href = value;
        link.download = file.filename;
        link.click();
      } else setPreview(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Please try again"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="feedback-attachment" ref={root}>
      <button
        type="button"
        className="feedback-attachment-preview"
        disabled={busy}
        onClick={() => void open(false)}
        aria-label={`${t("Preview")} ${file.filename}`}
      >
        {url && image ? (
          <img src={url} alt={file.filename} />
        ) : image ? (
          <FiImage />
        ) : video ? (
          <FiPlay />
        ) : (
          <FiFileText />
        )}
      </button>
      <div>
        <b>{file.filename}</b>
        <small>{fileSize(file.size)}</small>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void open(true)}
        aria-label={`${t("Download")} ${file.filename}`}
      >
        <FiDownload />
      </button>
      {onRemove && (
        <button
          type="button"
          aria-label={`${t("Remove attachment")} ${file.filename}`}
          onClick={onRemove}
        >
          <FiTrash2 />
        </button>
      )}
      {error && (
        <small className="feedback-error" role="alert">
          {error}
        </small>
      )}
      {preview && (
        <dialog
          ref={dialog}
          className="feedback-preview-dialog"
          aria-label={file.filename}
          onCancel={() => setPreview(false)}
          onClose={() => setPreview(false)}
        >
          <button
            type="button"
            className="feedback-dialog-close"
            aria-label={t("Close")}
            onClick={() => dialog.current?.close()}
          >
            <FiX />
          </button>
          <h2>{file.filename}</h2>
          {image ? (
            <img src={url} alt={file.filename} />
          ) : (
            <video src={url} controls autoPlay={false} />
          )}
        </dialog>
      )}
    </div>
  );
}
