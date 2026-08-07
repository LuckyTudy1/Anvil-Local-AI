"use client";

import { useRef, useState, useTransition } from "react";

import { uploadPortalFile } from "@/app/(portal)/dashboard/actions";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { cn, formatBytes, formatDate, humanise } from "@/lib/utils";
import type { FileKind, Role } from "@prisma/client";

export type PortalFile = {
  id: string;
  name: string;
  kind: FileKind;
  mimeType: string;
  sizeBytes: number;
  url: string;
  uploadedBy: Role;
  createdAt: string;
};

const KIND_OPTIONS: Array<{ value: FileKind; label: string; hint: string }> = [
  { value: "LOGO", label: "Logo", hint: "Vector if you have it — .svg, .ai or .eps" },
  { value: "BRAND_ASSET", label: "Brand assets", hint: "Guidelines, fonts, colour references" },
  { value: "CONTENT", label: "Content", hint: "Copy, photography, documents" },
  { value: "INSPIRATION", label: "Inspiration", hint: "Anything you like the look of" },
  { value: "OTHER", label: "Something else", hint: "" },
];

/**
 * Files, both directions.
 *
 * Deliverables from the studio and uploads from the client live in one list,
 * separated by a column rather than by two competing panels — the client mostly
 * wants "where is that thing", not "who sent it".
 */
export function FileManager({ files }: { files: PortalFile[] }) {
  const [kind, setKind] = useState<FileKind>("LOGO");
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const send = (fileList: FileList | File[]) => {
    startTransition(async () => {
      for (const file of Array.from(fileList)) {
        const formData = new FormData();
        formData.set("file", file);
        formData.set("kind", kind);
        const result = await uploadPortalFile(formData);
        setFeedback({ ok: result.ok, message: result.message ?? "Uploaded." });
        if (!result.ok) break;
      }
    });
  };

  const deliverables = files.filter((file) => file.uploadedBy === "ADMIN");
  const yours = files.filter((file) => file.uploadedBy === "CLIENT");

  return (
    <div className="grid gap-12">
      {/* Upload */}
      <section>
        <h2 className="label pb-5">Send us something</h2>

        <div className="flex flex-wrap gap-2 pb-5">
          {KIND_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setKind(option.value)}
              className={cn(
                "border px-3.5 py-2 text-[0.8125rem] transition-colors duration-250",
                kind === option.value
                  ? "border-ink bg-ink text-paper"
                  : "border-line-strong text-soft hover:border-ink hover:text-ink",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (event.dataTransfer.files.length) send(event.dataTransfer.files);
          }}
          className={cn(
            "border border-dashed px-6 py-10 text-center transition-colors duration-300",
            dragging ? "border-oxide bg-oxide-wash" : "border-line-strong",
          )}
        >
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={pending}
            className="font-display text-[1.125rem] tracking-[-0.02em] underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-oxide disabled:opacity-50"
          >
            {pending ? "Uploading…" : "Choose files"}
          </button>
          <span className="text-[0.9375rem] text-soft"> or drop them here</span>
          <p className="pt-2 text-[0.75rem] text-faint">
            {KIND_OPTIONS.find((option) => option.value === kind)?.hint || "Up to 25MB each"}
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            className="sr-only"
            onChange={(event) => {
              if (event.target.files?.length) send(event.target.files);
              event.target.value = "";
            }}
          />
        </div>

        {feedback ? (
          <p
            className={cn(
              "mt-4 border-l-2 px-4 py-3 text-[0.8125rem]",
              feedback.ok ? "border-positive bg-positive-wash text-ink" : "border-critical bg-critical-wash text-critical",
            )}
          >
            {feedback.message}
          </p>
        ) : null}
      </section>

      {deliverables.length ? (
        <FileTable title="From us" files={deliverables} emphasise />
      ) : null}

      <FileTable title="From you" files={yours} />
    </div>
  );
}

function FileTable({
  title,
  files,
  emphasise,
}: {
  title: string;
  files: PortalFile[];
  emphasise?: boolean;
}) {
  if (!files.length) {
    return (
      <section>
        <h2 className="label pb-5">{title}</h2>
        <EmptyState
          title="Nothing here yet"
          body="Anything you send us appears here, alongside everything we send you."
        />
      </section>
    );
  }

  return (
    <section>
      <h2 className="label pb-5">{title}</h2>
      <ul className="border-t border-line">
        {files.map((file) => (
          <li key={file.id} className="flex flex-wrap items-center gap-4 border-b border-line py-4">
            <span
              className={cn("h-1.5 w-1.5 shrink-0", emphasise ? "bg-oxide" : "bg-faint/40")}
              aria-hidden
            />
            <a
              href={file.url}
              target="_blank"
              rel="noreferrer noopener"
              className="link-wipe min-w-0 flex-1 truncate text-[0.9375rem] text-ink"
            >
              {file.name}
            </a>
            <Badge>{humanise(file.kind)}</Badge>
            <span className="tnum w-20 shrink-0 text-right text-[0.75rem] text-faint">
              {formatBytes(file.sizeBytes)}
            </span>
            <span className="w-28 shrink-0 text-right text-[0.75rem] text-faint">
              {formatDate(file.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
