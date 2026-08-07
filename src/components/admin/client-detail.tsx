"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import {
  createHostingAccount,
  recordInvoice,
  saveInternalNotes,
  sendAdminMessage,
  updateClientStatus,
  updateInvoiceStatus,
  updateProjectPricing,
  updateProjectStage,
} from "@/app/(admin)/admin/actions";
import { Button } from "@/components/ui/button";
import { Badge, DataTable, DetailList, EmptyState, Panel, Td, Th } from "@/components/ui/primitives";
import { HOSTING_PLANS } from "@/lib/pricing";
import { PIPELINE_STAGES } from "@/lib/pipeline";
import { cn, formatBytes, formatDate, formatDateLong, formatMoney, formatRelative, formatTime, humanise } from "@/lib/utils";

/**
 * Client detail.
 *
 * A single tabbed surface rather than six separate pages, because the studio's
 * actual workflow is "open the client, then do four unrelated things" — a call
 * to prepare for, a stage to advance, an invoice to record, a note to add.
 * Making that four page loads would be an act of hostility.
 */

type Tab = "brief" | "project" | "money" | "hosting" | "changes" | "files" | "messages" | "activity";

export type ClientDetailData = {
  id: string;
  orderNumber: string;
  businessName: string;
  contactName: string;
  email: string;
  phone: string;
  website: string | null;
  businessType: string;
  status: string;
  budgetLabel: string;
  contactPreference: string;
  timezone: string;
  internalNotes: string | null;
  createdAt: string;
  brief: {
    whatBusinessDoes: string;
    dreamWebsite: string;
    competitors: string | null;
    inspirationUrls: string[];
    requiredFeatures: string[];
    pagesRequired: string[];
    addOnsInterestedIn: string[];
    hostingPreference: string;
    additionalNotes: string | null;
  } | null;
  projects: Array<{
    id: string;
    reference: string;
    title: string;
    stage: string;
    status: string;
    quotedPence: number | null;
    agreedPence: number | null;
    previewUrl: string | null;
    liveUrl: string | null;
    previewReleasedAt: string | null;
    launchedAt: string | null;
  }>;
  appointments: Array<{
    id: string;
    reference: string;
    type: string;
    status: string;
    startsAt: string;
    timezone: string;
    outcomeNotes: string | null;
  }>;
  invoices: Array<{
    id: string;
    reference: string;
    kind: string;
    status: string;
    amountPence: number;
    description: string;
    externalUrl: string | null;
    issuedAt: string | null;
    paidAt: string | null;
  }>;
  hosting: Array<{
    id: string;
    reference: string;
    plan: string;
    status: string;
    serverStatus: string;
    annualPence: number;
    renewsAt: string | null;
    autoRenew: boolean;
    domains: Array<{ id: string; name: string; status: string; sslStatus: string }>;
  }>;
  changeRequests: Array<{
    id: string;
    reference: string;
    title: string;
    status: string;
    tier: string;
    billable: boolean;
    quotedPence: number | null;
    requestedAt: string;
  }>;
  files: Array<{ id: string; name: string; kind: string; sizeBytes: number; url: string; uploadedBy: string; createdAt: string }>;
  messages: Array<{ id: string; authorRole: string; authorName: string; body: string; createdAt: string }>;
  activity: Array<{ id: string; summary: string; createdAt: string }>;
};

export function ClientDetail({ client }: { client: ClientDetailData }) {
  const [tab, setTab] = useState<Tab>("brief");
  const [flash, setFlash] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: (fd: FormData) => Promise<{ ok: boolean; message?: string }>) => (formData: FormData) => {
    startTransition(async () => {
      const result = await action(formData);
      setFlash({ ok: result.ok, message: result.message ?? (result.ok ? "Saved." : "That didn't work.") });
    });
  };

  const project = client.projects[0];
  const hosting = client.hosting[0];

  const tabs: Array<{ id: Tab; label: string; count?: number }> = [
    { id: "brief", label: "Brief" },
    { id: "project", label: "Project" },
    { id: "money", label: "Money", count: client.invoices.length },
    { id: "hosting", label: "Hosting", count: client.hosting.length },
    { id: "changes", label: "Changes", count: client.changeRequests.length },
    { id: "files", label: "Files", count: client.files.length },
    { id: "messages", label: "Messages", count: client.messages.length },
    { id: "activity", label: "Activity" },
  ];

  return (
    <div>
      {flash ? (
        <p
          className={cn(
            "mx-6 mt-6 border-l-2 px-4 py-3 text-[0.8125rem] lg:mx-8",
            flash.ok ? "border-positive bg-positive-wash text-ink" : "border-critical bg-critical-wash text-critical",
          )}
          role="status"
        >
          {flash.message}
        </p>
      ) : null}

      {/* Tabs */}
      <div className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur-xl">
        <div className="flex overflow-x-auto px-6 lg:px-8">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-current={tab === item.id ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-[0.8125rem] transition-colors duration-200 first:pl-0",
                tab === item.id
                  ? "border-oxide text-ink"
                  : "border-transparent text-faint hover:text-ink",
              )}
            >
              {item.label}
              {item.count ? <span className="tnum text-[0.6875rem] text-faint">{item.count}</span> : null}
            </button>
          ))}
        </div>
      </div>

      <div className="px-6 py-8 lg:px-8">
        {tab === "brief" ? <BriefTab client={client} run={run} pending={pending} /> : null}
        {tab === "project" ? <ProjectTab client={client} project={project} run={run} pending={pending} /> : null}
        {tab === "money" ? <MoneyTab client={client} project={project} run={run} pending={pending} /> : null}
        {tab === "hosting" ? <HostingTab client={client} hosting={hosting} run={run} pending={pending} /> : null}
        {tab === "changes" ? <ChangesTab client={client} /> : null}
        {tab === "files" ? <FilesTab client={client} /> : null}
        {tab === "messages" ? <MessagesTab client={client} run={run} pending={pending} /> : null}
        {tab === "activity" ? <ActivityTab client={client} /> : null}
      </div>
    </div>
  );
}

type RunFn = (action: (fd: FormData) => Promise<{ ok: boolean; message?: string }>) => (fd: FormData) => void;

// ─── Brief ───────────────────────────────────────────────────────────────────

function BriefTab({ client, run, pending }: { client: ClientDetailData; run: RunFn; pending: boolean }) {
  return (
    <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
      <div>
        {client.brief ? (
          <div className="grid gap-10">
            <Section title="What the business does" body={client.brief.whatBusinessDoes} />
            <Section title="The website they want" body={client.brief.dreamWebsite} />
            {client.brief.competitors ? <Section title="Who they lose work to" body={client.brief.competitors} /> : null}
            {client.brief.additionalNotes ? <Section title="Anything else" body={client.brief.additionalNotes} /> : null}

            <div className="grid gap-8 sm:grid-cols-2">
              <TagList title="Pages wanted" items={client.brief.pagesRequired} />
              <TagList title="Features wanted" items={client.brief.requiredFeatures} />
            </div>

            {client.brief.inspirationUrls.length ? (
              <div>
                <p className="label pb-3">References they gave us</p>
                <ul className="grid gap-2">
                  {client.brief.inspirationUrls.map((url) => (
                    <li key={url}>
                      <a href={url} target="_blank" rel="noreferrer noopener" className="link-wipe text-[0.875rem] text-oxide">
                        {url}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : (
          <EmptyState title="No brief on file" body="This client was added without going through the public booking form." />
        )}
      </div>

      <div className="grid gap-10">
        <div>
          <p className="label pb-4">Details</p>
          <DetailList
            items={[
              { label: "Order", value: <span className="tnum">{client.orderNumber}</span> },
              { label: "Contact", value: client.contactName },
              { label: "Email", value: <a href={`mailto:${client.email}`} className="link-wipe">{client.email}</a> },
              { label: "Phone", value: <a href={`tel:${client.phone}`} className="link-wipe">{client.phone}</a> },
              { label: "Prefers", value: humanise(client.contactPreference) },
              { label: "Sector", value: client.businessType },
              { label: "Budget", value: client.budgetLabel },
              { label: "Timezone", value: client.timezone.replace(/_/g, " ") },
              { label: "Hosting", value: client.brief ? humanise(client.brief.hostingPreference) : "—" },
              {
                label: "Current site",
                value: client.website ? (
                  <a href={client.website} target="_blank" rel="noreferrer noopener" className="link-wipe text-oxide">
                    {client.website.replace(/^https?:\/\//, "")}
                  </a>
                ) : (
                  "None"
                ),
              },
              { label: "Since", value: formatDateLong(client.createdAt) },
            ]}
          />
        </div>

        <form action={run(updateClientStatus)}>
          <input type="hidden" name="clientId" value={client.id} />
          <p className="label pb-3">Status</p>
          <div className="flex flex-wrap gap-2">
            {["ENQUIRY", "ACTIVE", "DELIVERED", "RETAINED", "DORMANT", "LOST"].map((status) => (
              <button
                key={status}
                type="submit"
                name="status"
                value={status}
                disabled={pending}
                className={cn(
                  "border px-2.5 py-1.5 font-mono text-[0.5625rem] uppercase tracking-[0.12em] transition-colors",
                  client.status === status
                    ? "border-ink bg-ink text-paper"
                    : "border-line-strong text-faint hover:border-ink hover:text-ink",
                )}
              >
                {humanise(status)}
              </button>
            ))}
          </div>
        </form>

        {/* Never rendered in the client portal. */}
        <form action={run(saveInternalNotes)}>
          <input type="hidden" name="clientId" value={client.id} />
          <p className="label pb-3">
            Internal notes <span className="text-oxide">— not visible to the client</span>
          </p>
          <textarea
            name="internalNotes"
            defaultValue={client.internalNotes ?? ""}
            rows={6}
            placeholder="Who signs off spend, what they're really worried about, anything you'd want to remember before the next call."
            className="w-full resize-none border border-line-strong bg-transparent p-3 text-[0.875rem] leading-relaxed outline-none focus:border-oxide"
          />
          <Button type="submit" size="sm" variant="secondary" className="mt-3" disabled={pending}>
            Save notes
          </Button>
        </form>
      </div>
    </div>
  );
}

function Section({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <p className="label pb-3">{title}</p>
      <p className="max-w-[70ch] whitespace-pre-wrap text-[0.9375rem] leading-[1.7] text-soft pretty">{body}</p>
    </div>
  );
}

function TagList({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="label pb-3">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <span key={item} className="border border-line-strong px-2 py-1 text-[0.75rem] text-soft">
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

// ─── Project ─────────────────────────────────────────────────────────────────

function ProjectTab({
  client,
  project,
  run,
  pending,
}: {
  client: ClientDetailData;
  project: ClientDetailData["projects"][number] | undefined;
  run: RunFn;
  pending: boolean;
}) {
  if (!project) {
    return <EmptyState title="No project yet" body="This client hasn't had a project opened against them." />;
  }

  return (
    <div className="grid gap-12 lg:grid-cols-[1.3fr_1fr] lg:gap-16">
      <div className="grid gap-10">
        <form action={run(updateProjectStage)}>
          <input type="hidden" name="projectId" value={project.id} />
          <p className="label pb-4">Pipeline stage</p>

          <div className="flex flex-wrap gap-1.5 pb-6">
            {PIPELINE_STAGES.map((stage) => (
              <button
                key={stage}
                type="submit"
                name="stage"
                value={stage}
                disabled={pending}
                className={cn(
                  "border px-2.5 py-1.5 font-mono text-[0.5625rem] uppercase tracking-[0.12em] transition-colors",
                  project.stage === stage
                    ? "border-oxide bg-oxide text-white"
                    : "border-line-strong text-faint hover:border-ink hover:text-ink",
                )}
              >
                {humanise(stage)}
              </button>
            ))}
          </div>

          <div className="grid gap-4">
            <label className="grid gap-2">
              <span className="label">Preview URL</span>
              <input
                name="previewUrl"
                defaultValue={project.previewUrl ?? ""}
                placeholder="https://preview.halden.co.uk/…"
                className="border-0 border-b border-line-strong bg-transparent pb-2 text-[0.875rem] outline-none focus:border-oxide"
              />
            </label>
            <label className="flex items-center gap-2.5">
              <input type="checkbox" name="notify" defaultChecked className="h-3.5 w-3.5 accent-[var(--oxide)]" />
              <span className="text-[0.8125rem] text-soft">
                Email the client. Moving to <strong className="text-ink">Preview</strong> sends the
                free-preview email with the link above.
              </span>
            </label>
          </div>
        </form>

        <form action={run(updateProjectPricing)} className="border-t border-line pt-8">
          <input type="hidden" name="projectId" value={project.id} />
          <p className="label pb-1">Pricing</p>
          <p className="max-w-[60ch] pb-5 text-[0.8125rem] leading-relaxed text-faint">
            Set at the final review, after the client has seen the finished site. Recording a figure
            here does not raise an invoice — do that in the accounting system.
          </p>

          <div className="grid max-w-md gap-6 sm:grid-cols-2">
            <label className="grid gap-2">
              <span className="label">Quoted (£)</span>
              <input
                name="quotedPounds"
                type="number"
                step="0.01"
                min="0"
                defaultValue={project.quotedPence ? project.quotedPence / 100 : ""}
                className="tnum border-0 border-b border-line-strong bg-transparent pb-2 text-[1.0625rem] outline-none focus:border-oxide"
              />
            </label>
            <label className="grid gap-2">
              <span className="label">Agreed (£)</span>
              <input
                name="agreedPounds"
                type="number"
                step="0.01"
                min="0"
                defaultValue={project.agreedPence ? project.agreedPence / 100 : ""}
                className="tnum border-0 border-b border-line-strong bg-transparent pb-2 text-[1.0625rem] outline-none focus:border-oxide"
              />
            </label>
          </div>

          <Button type="submit" size="sm" variant="secondary" className="mt-5" disabled={pending}>
            Save pricing
          </Button>
        </form>
      </div>

      <div className="grid gap-10">
        <div>
          <p className="label pb-4">Project</p>
          <DetailList
            items={[
              { label: "Reference", value: <span className="tnum">{project.reference}</span> },
              { label: "Title", value: project.title },
              { label: "Stage", value: <Badge tone="oxide">{humanise(project.stage)}</Badge> },
              { label: "Status", value: humanise(project.status) },
              { label: "Quoted", value: formatMoney(project.quotedPence) },
              { label: "Agreed", value: formatMoney(project.agreedPence) },
              { label: "Preview sent", value: project.previewReleasedAt ? formatDateLong(project.previewReleasedAt) : "Not yet" },
              { label: "Launched", value: project.launchedAt ? formatDateLong(project.launchedAt) : "Not yet" },
              {
                label: "Live site",
                value: project.liveUrl ? (
                  <a href={project.liveUrl} target="_blank" rel="noreferrer noopener" className="link-wipe text-oxide">
                    {project.liveUrl.replace(/^https?:\/\//, "")}
                  </a>
                ) : (
                  "—"
                ),
              },
            ]}
          />
        </div>

        <div>
          <p className="label pb-4">Appointments</p>
          {client.appointments.length ? (
            <ul className="border-t border-line">
              {client.appointments.map((appointment) => (
                <li key={appointment.id} className="border-b border-line py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[0.8125rem] text-ink">{humanise(appointment.type)}</span>
                    <Badge tone={appointment.status === "COMPLETED" ? "neutral" : "moss"}>
                      {humanise(appointment.status)}
                    </Badge>
                  </div>
                  <p className="tnum pt-1 text-[0.75rem] text-faint">
                    {formatDate(appointment.startsAt, appointment.timezone)} ·{" "}
                    {formatTime(appointment.startsAt, appointment.timezone)} · {appointment.reference}
                  </p>
                  {appointment.outcomeNotes ? (
                    <p className="pt-2 text-[0.8125rem] leading-relaxed text-soft">{appointment.outcomeNotes}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[0.875rem] text-faint">No appointments yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Money ───────────────────────────────────────────────────────────────────

function MoneyTab({
  client,
  project,
  run,
  pending,
}: {
  client: ClientDetailData;
  project: ClientDetailData["projects"][number] | undefined;
  run: RunFn;
  pending: boolean;
}) {
  const paid = client.invoices.filter((i) => i.status === "PAID").reduce((t, i) => t + i.amountPence, 0);
  const owing = client.invoices
    .filter((i) => i.status === "SENT" || i.status === "OVERDUE")
    .reduce((t, i) => t + i.amountPence, 0);

  return (
    <div className="grid gap-12">
      <Panel tone="sunken" className="border-l-2 border-l-moss p-5">
        <p className="label pb-2 text-moss">Records only</p>
        <p className="max-w-[80ch] text-[0.8125rem] leading-relaxed text-soft pretty">
          Halden takes no payments. Everything here mirrors an invoice raised in the accounting
          system so the studio can see money owed alongside the work — marking something paid
          changes reporting, not money.
        </p>
      </Panel>

      <div className="flex flex-wrap gap-10">
        <div>
          <p className="label pb-2">Collected</p>
          <p className="tnum font-display text-[1.75rem] leading-none tracking-[-0.03em]">{formatMoney(paid)}</p>
        </div>
        <div>
          <p className="label pb-2">Outstanding</p>
          <p
            className={cn(
              "tnum font-display text-[1.75rem] leading-none tracking-[-0.03em]",
              owing > 0 && "text-critical",
            )}
          >
            {formatMoney(owing)}
          </p>
        </div>
      </div>

      {client.invoices.length ? (
        <DataTable>
          <thead>
            <tr>
              <Th>Reference</Th>
              <Th>Description</Th>
              <Th>Kind</Th>
              <Th>Issued</Th>
              <Th align="right">Amount</Th>
              <Th align="right">Status</Th>
              <Th align="right">Mark</Th>
            </tr>
          </thead>
          <tbody>
            {client.invoices.map((invoice) => (
              <tr key={invoice.id}>
                <Td mono className="text-faint">
                  {invoice.externalUrl ? (
                    <a href={invoice.externalUrl} target="_blank" rel="noreferrer noopener" className="link-wipe">
                      {invoice.reference}
                    </a>
                  ) : (
                    invoice.reference
                  )}
                </Td>
                <Td>{invoice.description}</Td>
                <Td className="text-soft">{humanise(invoice.kind)}</Td>
                <Td className="text-soft">{invoice.issuedAt ? formatDate(invoice.issuedAt) : "—"}</Td>
                <Td align="right" mono>{formatMoney(invoice.amountPence)}</Td>
                <Td align="right">
                  <Badge
                    tone={
                      invoice.status === "PAID"
                        ? "positive"
                        : invoice.status === "OVERDUE"
                          ? "critical"
                          : invoice.status === "SENT"
                            ? "caution"
                            : "neutral"
                    }
                  >
                    {humanise(invoice.status)}
                  </Badge>
                </Td>
                <Td align="right">
                  <form action={run(updateInvoiceStatus)} className="inline-flex gap-1">
                    <input type="hidden" name="invoiceId" value={invoice.id} />
                    {(["SENT", "PAID", "OVERDUE"] as const)
                      .filter((status) => status !== invoice.status)
                      .map((status) => (
                        <button
                          key={status}
                          type="submit"
                          name="status"
                          value={status}
                          disabled={pending}
                          className="border border-line-strong px-1.5 py-0.5 font-mono text-[0.5625rem] uppercase tracking-[0.1em] text-faint transition-colors hover:border-ink hover:text-ink"
                        >
                          {status.slice(0, 4)}
                        </button>
                      ))}
                  </form>
                </Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      ) : (
        <EmptyState title="Nothing invoiced" body="No invoices recorded against this client yet." />
      )}

      <form action={run(recordInvoice)} className="border-t border-line pt-8">
        <input type="hidden" name="clientId" value={client.id} />
        <p className="label pb-1">Record an invoice</p>
        <p className="max-w-[64ch] pb-6 text-[0.8125rem] leading-relaxed text-faint">
          Raise the real invoice in the accounting system first, then paste its reference and link
          here so it shows in the client's portal and in the year-end ledger.
        </p>

        <div className="grid max-w-3xl gap-6 sm:grid-cols-2">
          <label className="grid gap-2 sm:col-span-2">
            <span className="label">Description</span>
            <input
              name="description"
              required
              defaultValue={project ? `Website design and build — ${client.businessName}` : ""}
              className="border-0 border-b border-line-strong bg-transparent pb-2 text-[0.875rem] outline-none focus:border-oxide"
            />
          </label>
          <label className="grid gap-2">
            <span className="label">Kind</span>
            <select name="kind" className="border-0 border-b border-line-strong bg-transparent pb-2 text-[0.875rem] outline-none focus:border-oxide">
              {["PROJECT", "HOSTING", "MAINTENANCE", "CHANGE_REQUEST", "ADD_ON"].map((kind) => (
                <option key={kind} value={kind}>{humanise(kind)}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-2">
            <span className="label">Amount (£)</span>
            <input name="amountPounds" type="number" step="0.01" min="0" required className="tnum border-0 border-b border-line-strong bg-transparent pb-2 text-[0.875rem] outline-none focus:border-oxide" />
          </label>
          <label className="grid gap-2">
            <span className="label">Status</span>
            <select name="status" className="border-0 border-b border-line-strong bg-transparent pb-2 text-[0.875rem] outline-none focus:border-oxide">
              {["DRAFT", "SENT", "PAID", "OVERDUE"].map((status) => (
                <option key={status} value={status}>{humanise(status)}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-2">
            <span className="label">Due</span>
            <input name="dueAt" type="date" className="border-0 border-b border-line-strong bg-transparent pb-2 text-[0.875rem] outline-none focus:border-oxide" />
          </label>
          <label className="grid gap-2">
            <span className="label">External reference</span>
            <input name="externalRef" placeholder="in_1P2x…" className="border-0 border-b border-line-strong bg-transparent pb-2 text-[0.875rem] outline-none focus:border-oxide" />
          </label>
          <label className="grid gap-2">
            <span className="label">Payment link</span>
            <input name="externalUrl" placeholder="https://invoice.stripe.com/…" className="border-0 border-b border-line-strong bg-transparent pb-2 text-[0.875rem] outline-none focus:border-oxide" />
          </label>
        </div>

        <Button type="submit" size="sm" className="mt-6" disabled={pending}>
          Record invoice
        </Button>
      </form>
    </div>
  );
}

// ─── Hosting ─────────────────────────────────────────────────────────────────

function HostingTab({
  client,
  hosting,
  run,
  pending,
}: {
  client: ClientDetailData;
  hosting: ClientDetailData["hosting"][number] | undefined;
  run: RunFn;
  pending: boolean;
}) {
  return (
    <div className="grid gap-12 lg:grid-cols-[1fr_1fr] lg:gap-16">
      <div>
        {hosting ? (
          <>
            <p className="label pb-4">Active account</p>
            <DetailList
              items={[
                { label: "Reference", value: <span className="tnum">{hosting.reference}</span> },
                { label: "Plan", value: `${humanise(hosting.plan)} — ${formatMoney(hosting.annualPence)}/year` },
                { label: "Status", value: <Badge tone={hosting.status === "ACTIVE" ? "positive" : "caution"}>{humanise(hosting.status)}</Badge> },
                { label: "Server", value: <Badge tone={hosting.serverStatus === "OPERATIONAL" ? "positive" : "caution"}>{humanise(hosting.serverStatus)}</Badge> },
                { label: "Renews", value: formatDateLong(hosting.renewsAt) },
                { label: "Auto-renew", value: hosting.autoRenew ? "On" : "Off" },
              ]}
            />

            <div className="pt-8">
              <p className="label pb-4">Domains</p>
              {hosting.domains.length ? (
                <ul className="border-t border-line">
                  {hosting.domains.map((domain) => (
                    <li key={domain.id} className="flex flex-wrap items-center gap-3 border-b border-line py-3">
                      <span className="min-w-0 flex-1 text-[0.875rem] text-ink">{domain.name}</span>
                      <Badge tone={domain.status === "CONNECTED" ? "positive" : "caution"}>{humanise(domain.status)}</Badge>
                      <Badge tone={domain.sslStatus === "ISSUED" ? "positive" : "caution"}>SSL {humanise(domain.sslStatus)}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[0.875rem] text-faint">No domain connected yet.</p>
              )}
              <p className="pt-4 text-[0.75rem] text-faint">
                Domains are always registered in the client's own name — we hold DNS only.
              </p>
            </div>

            <div className="pt-8">
              <Link href="/admin/hosting" className="link-wipe text-[0.8125rem] text-oxide">
                Manage in the hosting console →
              </Link>
            </div>
          </>
        ) : (
          <EmptyState
            title="Not hosted with us"
            body="This client either hosts the site themselves or hasn't launched yet. Activate managed hosting on the right when they're ready."
          />
        )}
      </div>

      {!hosting ? (
        <form action={run(createHostingAccount)}>
          <input type="hidden" name="clientId" value={client.id} />
          <p className="label pb-1">Activate managed hosting</p>
          <p className="max-w-[52ch] pb-6 text-[0.8125rem] leading-relaxed text-faint">
            Starts a yearly term from today and emails the client their activation notice. The
            renewal invoice is raised externally when the time comes.
          </p>

          <div className="grid gap-5">
            <div className="grid gap-2">
              <span className="label">Plan</span>
              <div className="grid gap-2">
                {HOSTING_PLANS.map((plan, index) => (
                  <label
                    key={plan.key}
                    className="flex cursor-pointer items-start gap-3 border border-line-strong p-3 transition-colors hover:border-ink has-[:checked]:border-ink has-[:checked]:bg-sunken"
                  >
                    <input type="radio" name="plan" value={plan.key} defaultChecked={index === 0} className="mt-1 accent-[var(--oxide)]" />
                    <span>
                      <span className="block text-[0.875rem] text-ink">
                        {plan.name} — {formatMoney(plan.annualPence)}/year
                      </span>
                      <span className="block pt-0.5 text-[0.75rem] text-faint">{plan.summary}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <label className="grid gap-2">
              <span className="label">Domain (client-owned)</span>
              <input
                name="domain"
                placeholder="theirbusiness.co.uk"
                className="border-0 border-b border-line-strong bg-transparent pb-2 text-[0.875rem] outline-none focus:border-oxide"
              />
            </label>
          </div>

          <Button type="submit" size="sm" className="mt-6" disabled={pending}>
            Activate hosting
          </Button>
        </form>
      ) : null}
    </div>
  );
}

// ─── Changes, files, messages, activity ──────────────────────────────────────

function ChangesTab({ client }: { client: ClientDetailData }) {
  if (!client.changeRequests.length) {
    return <EmptyState title="No change requests" body="Nothing requested since launch." />;
  }
  return (
    <>
      <p className="pb-5 text-[0.8125rem] text-faint">
        Triage and pricing happen in the{" "}
        <Link href="/admin/maintenance" className="text-oxide underline underline-offset-2">
          changes console
        </Link>
        .
      </p>
      <DataTable>
        <thead>
          <tr>
            <Th>Reference</Th>
            <Th>Request</Th>
            <Th>Tier</Th>
            <Th>Requested</Th>
            <Th align="right">Quoted</Th>
            <Th align="right">Status</Th>
          </tr>
        </thead>
        <tbody>
          {client.changeRequests.map((change) => (
            <tr key={change.id}>
              <Td mono className="text-faint">{change.reference}</Td>
              <Td>{change.title}</Td>
              <Td>
                <Badge tone={change.billable ? "oxide" : "positive"}>
                  {change.billable ? "Billable" : "Included"}
                </Badge>
              </Td>
              <Td className="text-soft">{formatDate(change.requestedAt)}</Td>
              <Td align="right" mono>{change.billable ? formatMoney(change.quotedPence) : "—"}</Td>
              <Td align="right"><Badge>{humanise(change.status)}</Badge></Td>
            </tr>
          ))}
        </tbody>
      </DataTable>
    </>
  );
}

function FilesTab({ client }: { client: ClientDetailData }) {
  if (!client.files.length) {
    return <EmptyState title="No files" body="Nothing has been exchanged with this client yet." />;
  }
  return (
    <ul className="border-t border-line">
      {client.files.map((file) => (
        <li key={file.id} className="flex flex-wrap items-center gap-4 border-b border-line py-3">
          <Badge tone={file.uploadedBy === "ADMIN" ? "oxide" : "neutral"}>
            {file.uploadedBy === "ADMIN" ? "From us" : "From them"}
          </Badge>
          <a href={file.url} target="_blank" rel="noreferrer noopener" className="link-wipe min-w-0 flex-1 truncate text-[0.875rem] text-ink">
            {file.name}
          </a>
          <span className="text-[0.75rem] text-faint">{humanise(file.kind)}</span>
          <span className="tnum w-20 text-right text-[0.75rem] text-faint">{formatBytes(file.sizeBytes)}</span>
          <span className="w-24 text-right text-[0.75rem] text-faint">{formatDate(file.createdAt)}</span>
        </li>
      ))}
    </ul>
  );
}

function MessagesTab({ client, run, pending }: { client: ClientDetailData; run: RunFn; pending: boolean }) {
  return (
    <div className="max-w-3xl">
      {client.messages.length ? (
        <ol className="grid gap-5 pb-8">
          {client.messages.map((message) => {
            const fromStudio = message.authorRole === "ADMIN";
            return (
              <li key={message.id} className={cn("flex", fromStudio ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[36rem]", fromStudio && "text-right")}>
                  <p className="flex items-baseline gap-3 pb-1.5 text-[0.75rem] text-faint">
                    <span className={cn(fromStudio && "order-2")}>{message.authorName}</span>
                    <span>{formatRelative(message.createdAt)}</span>
                  </p>
                  <div
                    className={cn(
                      "whitespace-pre-wrap border px-4 py-3 text-left text-[0.875rem] leading-relaxed",
                      fromStudio ? "border-transparent bg-ink text-paper" : "border-line bg-raised text-ink",
                    )}
                  >
                    {message.body}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <EmptyState title="No messages" body="Nothing has been exchanged with this client yet." />
      )}

      <form action={run(sendAdminMessage)} className="border-t border-line pt-6">
        <input type="hidden" name="clientId" value={client.id} />
        <textarea
          name="body"
          rows={3}
          required
          placeholder="Reply to the client…"
          className="w-full resize-none border border-line-strong bg-transparent p-3 text-[0.875rem] leading-relaxed outline-none focus:border-oxide"
        />
        <Button type="submit" size="sm" className="mt-3" disabled={pending}>
          Send
        </Button>
      </form>
    </div>
  );
}

function ActivityTab({ client }: { client: ClientDetailData }) {
  if (!client.activity.length) {
    return <EmptyState title="No activity" body="Actions on this client will appear here." />;
  }
  return (
    <ul className="border-t border-line">
      {client.activity.map((entry) => (
        <li key={entry.id} className="flex items-baseline gap-5 border-b border-line py-3">
          <span className="w-32 shrink-0 text-[0.75rem] text-faint">{formatRelative(entry.createdAt)}</span>
          <span className="text-[0.875rem] text-soft">{entry.summary}</span>
        </li>
      ))}
    </ul>
  );
}
