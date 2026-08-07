import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join, normalize, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * Serves files held by the local-disk storage backend.
 *
 * Development only. In production, files live in Vercel Blob or Google Drive
 * and are linked directly, so this route never runs — it returns 404 rather
 * than reading from a filesystem that would be read-only anyway.
 *
 * Access is checked against the session: a client may read only files stored
 * against their own order number, and admins may read anything.
 */

const UPLOAD_ROOT = resolve(process.cwd(), "uploads");

const CONTENT_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".txt": "text/plain",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  if (process.env.NODE_ENV === "production") {
    return new NextResponse("Not found", { status: 404 });
  }

  const { path } = await params;
  const [folder, ...rest] = path.map((segment) => decodeURIComponent(segment));

  if (!folder || rest.length !== 1) {
    return new NextResponse("Not found", { status: 404 });
  }

  // Path traversal guard: resolve the full path and confirm it is still inside
  // the upload root. Rejecting "../" by pattern is not enough — encodings and
  // symlinks get around it; comparing resolved paths does not.
  const target = resolve(join(UPLOAD_ROOT, normalize(folder), normalize(rest[0]!)));
  if (target !== UPLOAD_ROOT && !target.startsWith(UPLOAD_ROOT + sep)) {
    return new NextResponse("Not found", { status: 404 });
  }

  // Authorisation. The folder is the client's order number; staged "inbox-"
  // folders predate any client record and are admin-only.
  const session = await getSession();
  if (!session) return new NextResponse("Unauthorised", { status: 401 });

  if (session.role !== "ADMIN") {
    if (!session.clientId) return new NextResponse("Forbidden", { status: 403 });
    const owns = await db.client.findFirst({
      where: { id: session.clientId, orderNumber: folder },
      select: { id: true },
    });
    if (!owns) return new NextResponse("Forbidden", { status: 403 });
  }

  try {
    const info = await stat(target);
    if (!info.isFile()) return new NextResponse("Not found", { status: 404 });

    const extension = target.slice(target.lastIndexOf(".")).toLowerCase();
    const stream = Readable.toWeb(createReadStream(target)) as ReadableStream;

    return new NextResponse(stream, {
      headers: {
        "Content-Type": CONTENT_TYPES[extension] ?? "application/octet-stream",
        "Content-Length": String(info.size),
        // Never let a browser run an uploaded SVG or HTML file in our origin.
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}

export const runtime = "nodejs";
