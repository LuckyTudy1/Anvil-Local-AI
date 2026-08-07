import "server-only";

import { SignJWT, importPKCS8 } from "jose";

/**
 * Google service-account authentication, implemented directly against the
 * OAuth2 token endpoint.
 *
 * The official `googleapis` package is ~50MB and pulls a discovery layer we
 * don't need for four endpoints. Signing the assertion ourselves is thirty
 * lines, has no dependencies beyond `jose` (already present for sessions), and
 * makes the exact grant we're requesting visible in the code.
 */

const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";

export const GOOGLE_SCOPES = {
  calendar: "https://www.googleapis.com/auth/calendar",
  drive: "https://www.googleapis.com/auth/drive.file",
} as const;

type CachedToken = { token: string; expiresAt: number };
const tokenCache = new Map<string, CachedToken>();

export function isGoogleConfigured() {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY);
}

function privateKeyPem() {
  const raw = process.env.GOOGLE_PRIVATE_KEY ?? "";
  // Environment variables routinely carry literal "\n" rather than newlines.
  return raw.includes("\\n") ? raw.replace(/\\n/g, "\n") : raw;
}

/**
 * Exchanges a signed JWT assertion for an access token, cached until 60s before
 * expiry so a burst of calendar writes doesn't hammer the token endpoint.
 */
export async function getAccessToken(scopes: string[]): Promise<string | null> {
  if (!isGoogleConfigured()) return null;

  const scope = scopes.join(" ");
  const cached = tokenCache.get(scope);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL!;
  const key = await importPKCS8(privateKeyPem(), "RS256");

  const assertion = await new SignJWT({ scope })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(clientEmail)
    .setSubject(clientEmail)
    .setAudience(TOKEN_ENDPOINT)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);

  const response = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    console.error("[google] token exchange failed:", response.status, await response.text());
    return null;
  }

  const data = (await response.json()) as { access_token: string; expires_in: number };
  tokenCache.set(scope, {
    token: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  });
  return data.access_token;
}

/** Authenticated fetch against a Google REST API. Returns null when unconfigured. */
export async function googleFetch<T>(
  url: string,
  scopes: string[],
  init: RequestInit = {},
): Promise<T | null> {
  const token = await getAccessToken(scopes);
  if (!token) return null;

  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    console.error("[google] request failed:", init.method ?? "GET", url, response.status, await response.text());
    return null;
  }

  if (response.status === 204) return null;
  return (await response.json()) as T;
}
