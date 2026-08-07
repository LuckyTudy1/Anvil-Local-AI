/**
 * Case studies.
 *
 * This array is empty, and it stays empty until Halden has genuinely delivered
 * work it can publish. Inventing a portfolio — plausible client names, made-up
 * conversion figures, testimonials attributed to people who don't exist — is
 * false advertising, and it is the single fastest way for a new studio to lose
 * a prospect who checks.
 *
 * The type below is the shape a real study takes. When you finish a project:
 *
 *   1. Get the client's written permission to publish, including the figures.
 *   2. Take the numbers from their analytics, not from memory.
 *   3. Quote the testimonial verbatim and let them approve the wording.
 *   4. Add the entry here. The work index, plates and detail pages pick it up
 *      with no other changes.
 *
 * Until then the work page shows an honest empty state, which converts better
 * than a fake one and cannot blow up in your face.
 */

export type Metric = {
  label: string;
  before: string;
  after: string;
  delta: string;
  /** Direction the change was intended to move. */
  intent: "up" | "down";
};

export type CaseStudy = {
  slug: string;
  client: string;
  sector: string;
  location: string;
  year: number;
  tier: string;
  /** One line, on the index. Should read like a headline, not a summary. */
  headline: string;
  /** The situation in the client's own terms. */
  problem: string;
  /** The single decision the project turned on. */
  decision: string;
  decisionTitle: string;
  /** What we actually built. */
  approach: string[];
  /** Measured, from the client's own analytics. Never estimated. */
  metrics: Metric[];
  breakdown: Array<{ title: string; body: string }>;
  /** Verbatim, and approved in writing by the person quoted. */
  testimonial: { quote: string; name: string; role: string };
  /** Palette used for the case study's plate — drawn from the site's tokens. */
  plate: { ink: string; paper: string; accent: string };
  services: string[];
  duration: string;
};

export const CASE_STUDIES: CaseStudy[] = [];

export const CASE_STUDY_BY_SLUG = Object.fromEntries(
  CASE_STUDIES.map((study) => [study.slug, study]),
) as Record<string, CaseStudy>;

export const hasPublishedWork = () => CASE_STUDIES.length > 0;
