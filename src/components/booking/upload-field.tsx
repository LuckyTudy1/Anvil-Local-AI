"use client";

import { useRef, useState } from "react";

import { formatBytes, cn } from "@/lib/utils";

/**
 * Inspiration uploads.
 *
 * Files go up as soon as they're chosen rather than on submit, so a slow
 * connection doesn't turn "send brief" into a thirty-second wait with no
 * feedback. Each file carries its own state, and a failure never blocks the
 * form — the brief is worth more than the attachments.
 */

export type PendingUpload = {
  id: string;
  name: string;
  size: number;
  status: "uploading" | "done" | "error";
  error?: string;
  descriptor?: { name: string; mimeType: string; sizeBytes: number; url: string; driveFileId?: string };
};

export function UploadField({
  uploads,
  onChange,
}: {
  uploads: PendingUpload[];
  onChange: (uploads: PendingUpload[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  /**
   * Uploads resolve out of order and each one needs to patch the list without
   * clobbering its siblings. Holding the authoritative list in a ref — kept in
   * step with the prop on every render — means an async callback that started
   * three files ago still writes against current state rather than the array it
   * closed over.
   */
  const listRef = useRef<PendingUpload[]>(uploads);
  listRef.current = uploads;

  const commit = (next: PendingUpload[]) => {
    listRef.current = next;
    onChange(next);
  };

  const patch = (id: string, next: PendingUpload) => {
    commit(listRef.current.map((item) => (item.id === id ? next : item)));
  };

  const upload = async (files: FileList | File[]) => {
    const list = Array.from(files).slice(0, 10 - listRef.current.length);

    await Promise.all(
      list.map(async (file) => {
        const id = `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const entry: PendingUpload = { id, name: file.name, size: file.size, status: "uploading" };
        commit([...listRef.current, entry]);

        try {
          const body = new FormData();
          body.append("file", file);
          const response = await fetch("/api/uploads", { method: "POST", body });
          const data = (await response.json()) as { file?: PendingUpload["descriptor"]; error?: string };

          if (!response.ok || !data.file) throw new Error(data.error ?? "Upload failed");

          patch(id, { ...entry, status: "done", descriptor: data.file });
        } catch (error) {
          patch(id, {
            ...entry,
            status: "error",
            error: error instanceof Error ? error.message : "Upload failed",
          });
        }
      }),
    );
  };

  return (
    <div>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (event.dataTransfer.files.length) void upload(event.dataTransfer.files);
        }}
        className={cn(
          "border border-dashed px-6 py-9 text-center transition-colors duration-300",
          dragging ? "border-oxide bg-oxide-wash" : "border-line-strong",
        )}
      >
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="font-display text-[1.125rem] tracking-[-0.02em] underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-oxide"
        >
          Choose files
        </button>
        <span className="text-[0.9375rem] text-soft"> or drop them here</span>
        <p className="pt-2 text-[0.75rem] text-faint">
          Images, PDFs, documents and zips · Up to 25MB each · 10 files max
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*,application/pdf,application/zip,.doc,.docx,.txt"
          className="sr-only"
          onChange={(event) => {
            if (event.target.files?.length) void upload(event.target.files);
            event.target.value = "";
          }}
        />
      </div>

      {uploads.length ? (
        <ul className="pt-4">
          {uploads.map((file) => (
            <li
              key={file.id}
              className="flex items-center gap-4 border-b border-line py-3 last:border-b-0"
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 shrink-0",
                  file.status === "done" && "bg-positive",
                  file.status === "uploading" && "bg-caution",
                  file.status === "error" && "bg-critical",
                )}
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate text-[0.875rem] text-ink">{file.name}</span>
              <span className="tnum shrink-0 text-[0.75rem] text-faint">{formatBytes(file.size)}</span>
              <span className="label shrink-0 text-[0.5625rem]">
                {file.status === "uploading" ? "Sending" : file.status === "done" ? "Attached" : file.error}
              </span>
              <button
                type="button"
                onClick={() => commit(listRef.current.filter((item) => item.id !== file.id))}
                aria-label={`Remove ${file.name}`}
                className="shrink-0 text-faint transition-colors hover:text-critical"
              >
                <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
                  <path d="M1 1l10 10M11 1L1 11" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
