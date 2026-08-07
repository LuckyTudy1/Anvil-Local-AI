import { BRAND, BRAND_COLOURS, displayLegalName } from "@/lib/brand";

/**
 * Email chrome.
 *
 * Email clients strip SVG, ignore custom fonts, and rewrite CSS — so the
 * Halden mark is drawn here in table cells. Five columns and five rows, filled
 * with ink, reproduce the post-and-beam exactly: two posts and a lintel that
 * overhangs them. It renders identically in Outlook 2013 and Gmail because it
 * is nothing but background colours on table cells.
 */

const INK = BRAND_COLOURS.ink;
const PAPER = "#F3EFE6";
const RAISED = "#FBF9F3";
const SOFT = "#514C40";
const FAINT = "#8B8474";
const OXIDE = BRAND_COLOURS.oxide;
const LINE = "#DED7C7";

const SANS = "'Helvetica Neue', Helvetica, Arial, sans-serif";
const SERIF = "Georgia, 'Iowan Old Style', 'Times New Roman', serif";
const MONO = "'SF Mono', Menlo, Consolas, 'Courier New', monospace";

function markCell(width: number, filled: boolean, height: number, colspan = 1) {
  return `<td${colspan > 1 ? ` colspan="${colspan}"` : ""} width="${width}" height="${height}" style="width:${width}px;height:${height}px;line-height:${height}px;font-size:0;${
    filled ? `background-color:${INK};` : ""
  }">&nbsp;</td>`;
}

/** The mark, at 48×48, drawn entirely in table cells. */
function markTable() {
  const cols = [3, 7, 5, 18, 5, 7, 3];
  const empty = (height: number) =>
    `<tr>${cols.map((w) => markCell(w, false, height)).join("")}</tr>`;
  const posts = (height: number) =>
    `<tr>${cols
      .map((w, index) => markCell(w, index === 2 || index === 4, height))
      .join("")}</tr>`;
  const lintel = (height: number) =>
    `<tr>${markCell(cols[0]!, false, height)}${markCell(
      cols[1]! + cols[2]! + cols[3]! + cols[4]! + cols[5]!,
      true,
      height,
      5,
    )}${markCell(cols[6]!, false, height)}</tr>`;

  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="48" style="width:48px;border-collapse:collapse;">
    ${empty(5)}${posts(13)}${lintel(4)}${posts(22)}${empty(4)}
  </table>`;
}

export type EmailButton = { label: string; href: string };

export type LayoutOptions = {
  /** Sits above the headline in mono caps — "Booking confirmed", "Reminder". */
  eyebrow: string;
  heading: string;
  /** Pre-header text shown in the inbox list beside the subject. */
  preview: string;
  body: string;
  button?: EmailButton;
  /** Key/value block rendered as an aligned definition list. */
  facts?: Array<[string, string]>;
  /** The trust-first note. On by default — it is the heart of the sales model. */
  showPreviewPromise?: boolean;
  footerNote?: string;
};

export function factsTable(facts: Array<[string, string]>) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;margin:28px 0 8px;">
    ${facts
      .map(
        ([label, value], index) => `<tr>
      <td style="padding:11px 16px 11px 0;border-top:1px solid ${LINE};font-family:${MONO};font-size:10px;letter-spacing:1.4px;text-transform:uppercase;color:${FAINT};white-space:nowrap;vertical-align:top;">${label}</td>
      <td style="padding:11px 0;border-top:1px solid ${LINE};font-family:${SANS};font-size:15px;line-height:1.45;color:${INK};vertical-align:top;">${value}</td>
    </tr>${index === facts.length - 1 ? `<tr><td colspan="2" style="border-top:1px solid ${LINE};font-size:0;line-height:0;">&nbsp;</td></tr>` : ""}`,
      )
      .join("")}
  </table>`;
}

const previewPromise = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;margin:32px 0 0;">
  <tr>
    <td style="padding:20px 22px;background-color:#F0E2D9;border-left:3px solid ${OXIDE};">
      <p style="margin:0 0 6px;font-family:${MONO};font-size:10px;letter-spacing:1.6px;text-transform:uppercase;color:${OXIDE};">Nothing to pay yet</p>
      <p style="margin:0;font-family:${SANS};font-size:14px;line-height:1.6;color:${INK};">
        You'll see your website in full — free, and with no commitment — before you decide anything.
        We only send an invoice after the final review, once you've approved the direction.
        There is no payment page here and we never ask for card details.
      </p>
    </td>
  </tr>
</table>`;

export function renderEmail(options: LayoutOptions) {
  const {
    eyebrow,
    heading,
    preview,
    body,
    button,
    facts,
    showPreviewPromise = true,
    footerNote,
  } = options;

  const site = process.env.NEXT_PUBLIC_SITE_URL ?? `https://${BRAND.domain}`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="x-apple-disable-message-reformatting">
<title>${heading}</title>
</head>
<body style="margin:0;padding:0;background-color:${PAPER};-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preview}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:${PAPER};">
  <tr>
    <td align="center" style="padding:40px 20px;">

      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="580" style="width:580px;max-width:100%;border-collapse:collapse;">

        <!-- Masthead -->
        <tr>
          <td style="padding:0 0 26px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
              <td style="vertical-align:middle;">${markTable()}</td>
              <td style="padding-left:16px;vertical-align:middle;">
                <div style="font-family:${SERIF};font-size:21px;letter-spacing:5px;text-transform:uppercase;color:${INK};line-height:1;">Halden</div>
                <div style="font-family:${MONO};font-size:9px;letter-spacing:2px;text-transform:uppercase;color:${FAINT};padding-top:6px;">${BRAND.descriptor}</div>
              </td>
            </tr></table>
          </td>
        </tr>

        <!-- Card -->
        <tr>
          <td style="background-color:${RAISED};border:1px solid ${LINE};padding:40px 40px 44px;">
            <p style="margin:0 0 18px;font-family:${MONO};font-size:10px;letter-spacing:2px;text-transform:uppercase;color:${OXIDE};">${eyebrow}</p>
            <h1 style="margin:0 0 20px;font-family:${SERIF};font-size:31px;line-height:1.15;letter-spacing:-0.5px;font-weight:normal;color:${INK};">${heading}</h1>
            <div style="font-family:${SANS};font-size:15px;line-height:1.68;color:${SOFT};">${body}</div>
            ${facts?.length ? factsTable(facts) : ""}
            ${
              button
                ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:30px 0 0;"><tr>
                    <td style="background-color:${INK};">
                      <a href="${button.href}" style="display:inline-block;padding:15px 30px;font-family:${SANS};font-size:13px;font-weight:600;letter-spacing:0.6px;color:${PAPER};text-decoration:none;">${button.label}</a>
                    </td>
                  </tr></table>`
                : ""
            }
            ${showPreviewPromise ? previewPromise : ""}
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:26px 4px 0;">
            ${
              footerNote
                ? `<p style="margin:0 0 16px;font-family:${SANS};font-size:13px;line-height:1.6;color:${FAINT};">${footerNote}</p>`
                : ""
            }
            <p style="margin:0 0 14px;font-family:${SANS};font-size:13px;line-height:1.7;color:${FAINT};">
              Reply to this email and it reaches a person, not a queue.<br>
              <a href="mailto:${BRAND.email}" style="color:${SOFT};text-decoration:underline;">${BRAND.email}</a>
              &nbsp;·&nbsp;
              <a href="${site}" style="color:${SOFT};text-decoration:underline;">${BRAND.domain}</a>
            </p>
            <p style="margin:0;font-family:${MONO};font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:${FAINT};">
              ${[displayLegalName(), BRAND.location].filter(Boolean).join(" · ")}
            </p>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

/** Plain-text alternative. Some clients only ever show this. */
export function renderPlainText(options: LayoutOptions) {
  const lines = [
    "HALDEN",
    BRAND.descriptor,
    "",
    options.eyebrow.toUpperCase(),
    options.heading,
    "",
    options.body.replace(/<[^>]+>/g, "").replace(/\n{3,}/g, "\n\n").trim(),
  ];

  if (options.facts?.length) {
    lines.push("");
    for (const [label, value] of options.facts) {
      lines.push(`${label.padEnd(16)} ${value.replace(/<[^>]+>/g, "")}`);
    }
  }

  if (options.button) lines.push("", `${options.button.label}: ${options.button.href}`);

  if (options.showPreviewPromise !== false) {
    lines.push(
      "",
      "NOTHING TO PAY YET",
      "You'll see your website in full — free, and with no commitment — before you",
      "decide anything. We only send an invoice after the final review, once you've",
      "approved the direction. We never ask for card details.",
    );
  }

  lines.push(
    "",
    `${BRAND.email} · ${BRAND.domain}`,
    [displayLegalName(), BRAND.location].filter(Boolean).join(" · "),
  );

  return lines.join("\n");
}
