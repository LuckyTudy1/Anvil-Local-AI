/**
 * Halden — brand constants and the raw vector geometry of the identity.
 *
 * The mark is a post-and-beam: two posts and a lintel that overhangs them.
 * It is drawn on a 64×64 grid with a 6-unit stroke.
 *
 * The wordmark is a constructed sans built from the same 8-unit stroke on a
 * 48-unit cap height, so the logotype and the mark share one skeleton. Every
 * letter is a hand-plotted path — no font dependency, no outlined text.
 */

/**
 * Brand facts.
 *
 * Everything that could be checked by a visitor is read from the environment
 * and rendered only when it has actually been set. There are no invented
 * founding dates, company registrations, phone numbers or addresses here —
 * an unset field disappears from the page rather than being filled with a
 * plausible-looking placeholder that would read as a claim.
 *
 * Set these in `.env` before going live. See README → "Before you launch".
 */
export const BRAND = {
  name: "Halden",
  domain: "halden.co.uk",
  tagline: "Websites built like architecture.",
  /** From Old Norse *halda* — to hold, to keep. */
  etymology: "Old Norse halda — to hold, to keep.",
  descriptor: "Bespoke web design studio",

  /** Registered company name. Blank until the company actually exists. */
  legalName: process.env.NEXT_PUBLIC_LEGAL_NAME || "",
  /** Companies House number. Blank until registered. */
  companyNumber: process.env.NEXT_PUBLIC_COMPANY_NUMBER || "",
  /** Trading location, e.g. "London". Blank hides every location claim. */
  location: process.env.NEXT_PUBLIC_STUDIO_LOCATION || "",
  /** Year the studio started trading. Blank hides "Est." everywhere. */
  founded: process.env.NEXT_PUBLIC_FOUNDED || "",
  email: process.env.NEXT_PUBLIC_STUDIO_EMAIL || "studio@halden.co.uk",
  /** Blank hides the phone number rather than showing a fake one. */
  phone: process.env.NEXT_PUBLIC_STUDIO_PHONE || "",
} as const;

/** The name to use in legal footers — falls back to the trading name. */
export const displayLegalName = () => BRAND.legalName || BRAND.name;

/**
 * The canonical site URL, used for `metadataBase`, structured data, and
 * absolute links in emails.
 *
 * Deliberately `||`, not `??` — Vercel (and most hosts) writes an *empty
 * string* into `process.env` for a variable left blank in the dashboard, not
 * `undefined`. `??` only falls back on `null`/`undefined`, so `"" ?? fallback`
 * evaluates to `""`, and `new URL("")` throws `Invalid URL` — which broke the
 * production build the first time this shipped. `||` treats blank and unset
 * the same way, which is what every caller actually wants.
 */
export const siteUrl = () => process.env.NEXT_PUBLIC_SITE_URL || `https://${BRAND.domain}`;

/** Mark geometry on a 64×64 artboard. */
export const MARK = {
  viewBox: "0 0 64 64",
  /** Left post, right post, and the overhanging lintel. */
  paths: [
    "M14 6h6v52h-6z",
    "M44 6h6v52h-6z",
    "M4 24h56v6H4z",
  ],
} as const;

/**
 * Wordmark letterforms. Cap height 48, stroke 8, advance widths tuned by eye
 * rather than by metric — the L is tightened into the D, the A into the L.
 */
export const WORDMARK = {
  width: 262,
  height: 48,
  /**
   * Sidebearings are optically corrected, not metric: the A is tucked into the
   * L because its right leg leans away, and the E is tucked under the D's bowl.
   */
  letters: [
    // H — the mark's own skeleton, reduced to type.
    { char: "H", x: 0, d: "M0 0h8v20h20V0h8v48h-8V28H8v20H0z" },
    // A — a solid triangle with the counter and the leg notch cut out of it.
    {
      char: "A",
      x: 46,
      d: "M0 48 22 0l22 48zM22 22l5 10H17zM13.7 40h16.6l3.7 8H10z",
      fillRule: "evenodd",
    },
    { char: "L", x: 94, d: "M0 0h8v40h22v8H0z" },
    // D — a true semicircular bowl on a straight stem.
    {
      char: "D",
      x: 134,
      d: "M0 0h18a24 24 0 0 1 0 48H0zM8 8v32h10a16 16 0 0 0 0-32z",
      fillRule: "evenodd",
    },
    { char: "E", x: 182, d: "M0 0h32v8H8v12h20v8H8v12h24v8H0z" },
    { char: "N", x: 224, d: "M0 0h9l20 30V0h9v48h-9L9 18v30H0z" },
  ],
} as const;

/** Horizontal lockup: mark at 56, a 32-unit gap, wordmark on the cap line. */
export const LOCKUP = {
  viewBox: "0 0 354 56",
  markScale: 0.875,
  wordmarkX: 88,
  wordmarkY: 4,
} as const;

export const BRAND_COLOURS = {
  ink: "#17150F",
  paper: "#F3EFE6",
  oxide: "#B8462A",
  moss: "#3F5142",
  brass: "#9A7A33",
} as const;
