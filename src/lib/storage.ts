import "server-only";

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { put } from "@vercel/blob";

import { storeOnDrive, isDriveConfigured } from "@/lib/google/drive";
import { slugify } from "@/lib/utils";

/**
 * Client file storage.
 *
 * Three backends, tried in order, so the same code runs on a laptop and in
 * production without a build flag:
 *
 *   1. Vercel Blob   — when BLOB_READ_WRITE_TOKEN is set (production default)
 *   2. Google Drive  — when a service account is configured, so files land in
 *                      the studio's own Drive alongside everything else
 *   3. Local disk    — development only; serverless filesystems are read-only
 *
 * A note on privacy: Vercel Blob objects are served from a public URL. We rely
 * on the random suffix in the pathname making them unguessable, which is the
 * same model Dropbox and Google Drive share links use. That is fine for logos,
 * brand assets and inspiration screenshots. It would *not* be appropriate for
 * anything genuinely confidential — if this platform ever handles contracts or
 * identity documents, move those to a signed-URL backend.
 */

export const ACCEPTED_UPLOAD_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/avif",
  "image/svg+xml",
  "application/pdf",
  "application/zip",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

export function maxUploadBytes() {
  return Number(process.env.MAX_UPLOAD_MB || 25) * 1024 * 1024;
}

export type StoredFile = {
  url: string;
  driveFileId?: string;
  storage: "blob" | "drive" | "local";
};

export type IncomingFile = { name: string; mimeType: string; bytes: Buffer };

const isBlobConfigured = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

/** Strips anything that could escape the folder or confuse a URL. */
function safeFileName(name: string) {
  const extension = name.match(/\.[a-z0-9]+$/i)?.[0] ?? "";
  const stem = slugify(name.slice(0, name.length - extension.length)) || "file";
  return `${stem.slice(0, 80)}${extension.toLowerCase()}`;
}

async function storeOnBlob(file: IncomingFile, folder: string): Promise<StoredFile | null> {
  try {
    const result = await put(`${folder}/${safeFileName(file.name)}`, file.bytes, {
      access: "public",
      contentType: file.mimeType,
      // Two files called "logo.png" from different clients must not collide,
      // and the random component is what keeps the URL unguessable.
      addRandomSuffix: true,
    });
    return { url: result.url, storage: "blob" };
  } catch (error) {
    console.error("[storage] Vercel Blob upload failed:", error);
    return null;
  }
}

async function storeLocally(file: IncomingFile, folder: string): Promise<StoredFile> {
  const directory = join(process.cwd(), "uploads", folder);
  await mkdir(directory, { recursive: true });
  const name = `${randomUUID().slice(0, 8)}-${safeFileName(file.name)}`;
  await writeFile(join(directory, name), new Uint8Array(file.bytes));
  return { url: `/api/files/${encodeURIComponent(folder)}/${encodeURIComponent(name)}`, storage: "local" };
}

/**
 * Stores a file against a client's order number (or a dated inbox folder for
 * uploads that arrive before the client record exists).
 *
 * Every backend failure falls through to the next rather than throwing — an
 * inspiration screenshot is never worth losing a booking over.
 */
export async function storeClientFile(file: IncomingFile, folder: string): Promise<StoredFile> {
  if (isBlobConfigured()) {
    const stored = await storeOnBlob(file, folder);
    if (stored) return stored;
    console.warn("[storage] falling back from Blob for", folder);
  }

  if (isDriveConfigured()) {
    const stored = await storeOnDrive(file, folder);
    if (stored) return stored;
    console.warn("[storage] falling back from Drive for", folder);
  }

  if (process.env.NODE_ENV === "production") {
    // Serverless filesystems are read-only and ephemeral. Writing to disk here
    // would either throw or silently lose the file on the next deploy, so fail
    // loudly instead — this is a misconfiguration, not a runtime condition.
    throw new Error(
      "No file storage configured. Set BLOB_READ_WRITE_TOKEN (Vercel Blob) or the " +
        "GOOGLE_* service-account variables before accepting uploads in production.",
    );
  }

  return storeLocally(file, folder);
}

/** True when uploads can actually be accepted. The UI hides the field if not. */
export function isUploadStorageAvailable() {
  return isBlobConfigured() || isDriveConfigured() || process.env.NODE_ENV !== "production";
}

export function validateUpload(file: { size: number; type: string; name: string }) {
  if (file.size > maxUploadBytes()) {
    return { ok: false as const, reason: `Files must be under ${process.env.MAX_UPLOAD_MB || 25}MB.` };
  }
  if (file.size === 0) {
    return { ok: false as const, reason: "That file appears to be empty." };
  }
  if (!ACCEPTED_UPLOAD_TYPES.includes(file.type)) {
    return { ok: false as const, reason: "We accept images, PDFs, documents and zip archives." };
  }
  return { ok: true as const };
}
