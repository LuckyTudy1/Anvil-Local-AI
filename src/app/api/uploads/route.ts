import { NextResponse } from "next/server";
import { headers } from "next/headers";

import { storeClientFile, validateUpload } from "@/lib/google/drive";
import { checkRateLimit } from "@/lib/rate-limit";

/**
 * Inspiration uploads from the public booking form.
 *
 * These arrive before a client record exists, so they land in a staging folder
 * keyed by date and are re-associated with the order number once the brief is
 * submitted. Rate limited by IP, size-capped, and type-checked — this is an
 * unauthenticated write endpoint and is treated as one.
 */
export async function POST(request: Request) {
  const headerList = await headers();
  const ip =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ?? headerList.get("x-real-ip") ?? "unknown";

  const limit = checkRateLimit(`upload:${ip}`, { max: 30, windowMs: 60 * 60 * 1000 });
  if (!limit.ok) {
    return NextResponse.json({ error: "Too many uploads. Try again later." }, { status: 429 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "That upload wasn't readable." }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file was attached." }, { status: 400 });
  }

  const check = validateUpload({ size: file.size, type: file.type, name: file.name });
  if (!check.ok) {
    return NextResponse.json({ error: check.reason }, { status: 400 });
  }

  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    // Staged under a date folder; the booking action re-parents to the order.
    const folder = `inbox-${new Date().toISOString().slice(0, 10)}`;
    const stored = await storeClientFile(
      { name: file.name, mimeType: file.type, bytes },
      folder,
    );

    return NextResponse.json({
      file: {
        name: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        url: stored.url,
        driveFileId: stored.driveFileId,
      },
    });
  } catch (error) {
    console.error("[uploads] failed:", error);
    return NextResponse.json(
      { error: "We couldn't store that file. Your brief will send fine without it." },
      { status: 500 },
    );
  }
}

export const runtime = "nodejs";
