/**
 * Generates every static brand file in `public/brand` from the single source of
 * truth in `src/lib/brand.ts`. Run with `npx tsx scripts/build-brand-assets.ts`
 * after changing the geometry so the handoff files never drift from the app.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { BRAND_COLOURS, LOCKUP, MARK, WORDMARK } from "../src/lib/brand";

const OUT = join(process.cwd(), "public", "brand");
mkdirSync(OUT, { recursive: true });

const markPaths = (indent = "  ") =>
  MARK.paths.map((d) => `${indent}<path d="${d}"/>`).join("\n");

const wordmarkPaths = (indent = "  ") =>
  WORDMARK.letters
    .map((l) => {
      const rule = "fillRule" in l ? ` fill-rule="${l.fillRule}"` : "";
      return `${indent}<path transform="translate(${l.x} 0)"${rule} d="${l.d}"/>`;
    })
    .join("\n");

const doc = (viewBox: string, body: string, title: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-labelledby="t">
  <title id="t">${title}</title>
${body}
</svg>
`;

const lockupBody = (fill: string) => `  <g fill="${fill}">
    <g transform="scale(${LOCKUP.markScale})">
${markPaths("      ")}
    </g>
    <g transform="translate(${LOCKUP.wordmarkX} ${LOCKUP.wordmarkY})">
${wordmarkPaths("      ")}
    </g>
  </g>`;

const files: Array<[string, string]> = [
  // Horizontal lockups
  ["halden-logo-horizontal-ink.svg", doc(LOCKUP.viewBox, lockupBody(BRAND_COLOURS.ink), "Halden")],
  ["halden-logo-horizontal-paper.svg", doc(LOCKUP.viewBox, lockupBody(BRAND_COLOURS.paper), "Halden")],
  ["halden-logo-horizontal-mono.svg", doc(LOCKUP.viewBox, lockupBody("currentColor"), "Halden")],
  ["halden-logo-horizontal-oxide.svg", doc(LOCKUP.viewBox, lockupBody(BRAND_COLOURS.oxide), "Halden")],

  // Bare mark
  ["halden-mark-ink.svg", doc(MARK.viewBox, `  <g fill="${BRAND_COLOURS.ink}">\n${markPaths("    ")}\n  </g>`, "Halden mark")],
  ["halden-mark-paper.svg", doc(MARK.viewBox, `  <g fill="${BRAND_COLOURS.paper}">\n${markPaths("    ")}\n  </g>`, "Halden mark")],
  ["halden-mark-mono.svg", doc(MARK.viewBox, `  <g fill="currentColor">\n${markPaths("    ")}\n  </g>`, "Halden mark")],

  // Wordmark only
  [
    "halden-wordmark-ink.svg",
    doc(`0 0 ${WORDMARK.width} ${WORDMARK.height}`, `  <g fill="${BRAND_COLOURS.ink}">\n${wordmarkPaths("    ")}\n  </g>`, "Halden"),
  ],
  [
    "halden-wordmark-paper.svg",
    doc(`0 0 ${WORDMARK.width} ${WORDMARK.height}`, `  <g fill="${BRAND_COLOURS.paper}">\n${wordmarkPaths("    ")}\n  </g>`, "Halden"),
  ],

  // Square icons
  [
    "halden-icon-ink.svg",
    doc(
      "0 0 64 64",
      `  <rect width="64" height="64" rx="14" fill="${BRAND_COLOURS.ink}"/>
  <g fill="${BRAND_COLOURS.paper}" transform="translate(32 32) scale(0.66) translate(-32 -32)">
${markPaths("    ")}
  </g>`,
      "Halden",
    ),
  ],
  [
    "halden-icon-paper.svg",
    doc(
      "0 0 64 64",
      `  <rect width="64" height="64" rx="14" fill="${BRAND_COLOURS.paper}"/>
  <g fill="${BRAND_COLOURS.ink}" transform="translate(32 32) scale(0.66) translate(-32 -32)">
${markPaths("    ")}
  </g>`,
      "Halden",
    ),
  ],
  [
    "halden-icon-oxide.svg",
    doc(
      "0 0 64 64",
      `  <rect width="64" height="64" rx="14" fill="${BRAND_COLOURS.oxide}"/>
  <g fill="${BRAND_COLOURS.paper}" transform="translate(32 32) scale(0.66) translate(-32 -32)">
${markPaths("    ")}
  </g>`,
      "Halden",
    ),
  ],
];

for (const [name, contents] of files) {
  writeFileSync(join(OUT, name), contents, "utf8");
  console.log("wrote public/brand/%s", name);
}

// Favicon: square icon that flips with the OS colour scheme.
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <style>
    .field { fill: ${BRAND_COLOURS.ink}; }
    .mark  { fill: ${BRAND_COLOURS.paper}; }
    @media (prefers-color-scheme: dark) {
      .field { fill: ${BRAND_COLOURS.paper}; }
      .mark  { fill: ${BRAND_COLOURS.ink}; }
    }
  </style>
  <rect class="field" width="64" height="64" rx="14"/>
  <g class="mark" transform="translate(32 32) scale(0.66) translate(-32 -32)">
${markPaths("    ")}
  </g>
</svg>
`;
writeFileSync(join(process.cwd(), "public", "favicon.svg"), favicon, "utf8");
console.log("wrote public/favicon.svg");
