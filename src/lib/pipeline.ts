import type { ProjectStage } from "@prisma/client";

/**
 * The pipeline vocabulary.
 *
 * Stage order, labels and — importantly — the commercial position at each
 * stage. Kept here rather than in the query modules because both the admin
 * console and the client portal render these in *client* components, and the
 * query modules are `server-only`. A constant that describes the business
 * should not be reachable only from the server.
 */

export const STAGE_ORDER: ProjectStage[] = [
  "BRIEF",
  "DISCOVERY",
  "DESIGN",
  "BUILD",
  "PREVIEW",
  "REVISIONS",
  "FINAL_REVIEW",
  "INVOICING",
  "HANDOVER",
  "LIVE",
];

/** Alias used by the admin console, where "pipeline" is the working word. */
export const PIPELINE_STAGES = STAGE_ORDER;

export const STAGE_LABEL: Record<ProjectStage, string> = {
  BRIEF: "Brief received",
  DISCOVERY: "Discovery",
  DESIGN: "Design",
  BUILD: "Build",
  PREVIEW: "Your preview",
  REVISIONS: "Revisions",
  FINAL_REVIEW: "Final review",
  INVOICING: "Invoicing",
  HANDOVER: "Handover",
  LIVE: "Live",
};

/**
 * Where the money stands at each stage. Repeated on nearly every surface,
 * deliberately — it is the promise the whole business rests on, and a single
 * definition means the portal, the pipeline board and the emails can never
 * drift into telling a client different things.
 */
export const STAGE_COMMERCIAL: Record<ProjectStage, string> = {
  BRIEF: "Nothing to pay",
  DISCOVERY: "Nothing to pay",
  DESIGN: "Nothing to pay",
  BUILD: "Nothing to pay",
  PREVIEW: "Nothing to pay — this is free",
  REVISIONS: "Nothing to pay",
  FINAL_REVIEW: "Price agreed on this call",
  INVOICING: "Invoice sent separately by email",
  HANDOVER: "Settled",
  LIVE: "Hosting billed annually, if chosen",
};

/** The first stage at which money is discussed. */
export const FIRST_BILLABLE_STAGE: ProjectStage = "FINAL_REVIEW";

export function isBeforeInvoicing(stage: ProjectStage) {
  return STAGE_ORDER.indexOf(stage) < STAGE_ORDER.indexOf("INVOICING");
}

export function stageProgress(stage: ProjectStage) {
  return ((STAGE_ORDER.indexOf(stage) + 1) / STAGE_ORDER.length) * 100;
}
