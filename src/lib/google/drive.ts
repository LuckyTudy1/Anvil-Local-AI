import "server-only";

import { randomUUID } from "node:crypto";

import { GOOGLE_SCOPES, getAccessToken, googleFetch, isGoogleConfigured } from "@/lib/google/auth";

/**
 * Google Drive as a storage backend.
 *
 * One sub-folder per client, named with the order number, so the studio's Drive
 * mirrors the admin console. This module knows only about Drive — the decision
 * about *which* backend to use lives in `lib/storage`.
 */

const scopes = [GOOGLE_SCOPES.drive];
const UPLOAD_ENDPOINT =
  "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink";
const FILES_API = "https://www.googleapis.com/drive/v3/files";

export function isDriveConfigured() {
  return isGoogleConfigured() && Boolean(process.env.GOOGLE_DRIVE_FOLDER_ID);
}

const folderCache = new Map<string, string>();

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
export async function storeOnDrive(
  file: { name: string; mimeType: string; bytes: Buffer },
  orderNumber: string,
): Promise<{ url: string; driveFileId: string; storage: "drive" } | null> {
  const parentId = await ensureClientFolder(orderNumber);
  if (!parentId) return null;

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
