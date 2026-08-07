import "server-only";

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { GOOGLE_SCOPES, getAccessToken, googleFetch, isGoogleConfigured } from "@/lib/google/auth";
import { slugify } from "@/lib/utils";

/**
 * Client file storage.
 *
 * Uploads go to a Google Drive folder — one sub-folder per client, named with
 * the order number so the studio's Drive mirrors the admin console. When Drive
 * isn't configured (local development, or a self-hosted deployment that would
 * rather not involve Google) files fall back to disk under ./uploads.
 */

const scopes = [GOOGLE_SCOPES.drive];
const UPLOAD_ENDPOINT = "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink";
const FILES_API = "https://www.googleapis.com/drive/v3/files";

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
  return Number(process.env.MAX_UPLOAD_MB ?? 25) * 1024 * 1024;
}

export type StoredFile = {
  url: string;
  driveFileId?: string;
  storage: "drive" | "local";
};

type FolderCache = Map<string, string>;
const folderCache: FolderCache = new Map();

/** Finds — or creates once — the client's folder inside the studio root folder. */
async function ensureClientFolder(orderNumber: string): Promise<string | null> {
  const root = process.env.GOOGLE_DRIVE_FOLDER_ID;
  if (!root) return null;

  const cached = folderCache.get(orderNumber);
  if (cached) return cached;

  const query = encodeURIComponent(
    `name='${orderNumber}' and '${root}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`,
  );
  const existing = await googleFetch<{ files: Array<{ id: string }> }>(
    `${FILES_API}?q=${query}&fields=files(id)`,
    scopes,
  );

  if (existing?.files?.length) {
    folderCache.set(orderNumber, existing.files[0]!.id);
    return existing.files[0]!.id;
  }

  const created = await googleFetch<{ id: string }>(`${FILES_API}?fields=id`, scopes, {
    method: "POST",
    body: JSON.stringify({
      name: orderNumber,
      mimeType: "application/vnd.google-apps.folder",
      parents: [root],
    }),
  });

  if (created?.id) folderCache.set(orderNumber, created.id);
  return created?.id ?? null;
}

/**
 * Multipart upload. Drive's simple upload endpoint wants a hand-built multipart
 * body — the boundary is generated per request so it can never appear in the
 * payload.
 */
async function uploadToDrive(
  file: { name: string; mimeType: string; bytes: Buffer },
  parentId: string,
): Promise<StoredFile | null> {
  const token = await getAccessToken(scopes);
  if (!token) return null;

  const boundary = `halden-${randomUUID()}`;
  const metadata = JSON.stringify({ name: file.name, parents: [parentId] });

  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Type: ${file.mimeType}\r\n\r\n`),
    file.bytes,
    Buffer.from(`\r\n--${boundary}--`),
  ]);

  const response = await fetch(UPLOAD_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body: new Uint8Array(body),
  });

  if (!response.ok) {
    console.error("[drive] upload failed:", response.status, await response.text());
    return null;
  }

  const data = (await response.json()) as { id: string; webViewLink?: string };
  return {
    driveFileId: data.id,
    url: data.webViewLink ?? `https://drive.google.com/file/d/${data.id}/view`,
    storage: "drive",
  };
}

async function storeLocally(
  file: { name: string; mimeType: string; bytes: Buffer },
  orderNumber: string,
): Promise<StoredFile> {
  const directory = join(process.cwd(), "uploads", orderNumber);
  await mkdir(directory, { recursive: true });
  const safeName = `${randomUUID().slice(0, 8)}-${slugify(file.name.replace(/\.[^.]+$/, ""))}${
    file.name.match(/\.[^.]+$/)?.[0] ?? ""
  }`;
  await writeFile(join(directory, safeName), new Uint8Array(file.bytes));
  return { url: `/api/files/${orderNumber}/${safeName}`, storage: "local" };
}

export async function storeClientFile(
  file: { name: string; mimeType: string; bytes: Buffer },
  orderNumber: string,
): Promise<StoredFile> {
  if (isGoogleConfigured() && process.env.GOOGLE_DRIVE_FOLDER_ID) {
    const folder = await ensureClientFolder(orderNumber);
    if (folder) {
      const uploaded = await uploadToDrive(file, folder);
      if (uploaded) return uploaded;
    }
    console.warn("[drive] falling back to local storage for", orderNumber);
  }
  return storeLocally(file, orderNumber);
}

/** Rejects anything we don't want on the studio's Drive before it gets there. */
export function validateUpload(file: { size: number; type: string; name: string }) {
  if (file.size > maxUploadBytes()) {
    return { ok: false as const, reason: `Files must be under ${process.env.MAX_UPLOAD_MB ?? 25}MB.` };
  }
  if (file.size === 0) {
    return { ok: false as const, reason: "That file appears to be empty." };
  }
  if (!ACCEPTED_UPLOAD_TYPES.includes(file.type)) {
    return { ok: false as const, reason: "We accept images, PDFs, documents and zip archives." };
  }
  return { ok: true as const };
}
