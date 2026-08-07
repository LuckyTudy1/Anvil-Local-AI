"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { triageChangeRequest } from "@/app/(admin)/admin/actions";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { cn, formatDate, formatMoney, humanise } from "@/lib/utils";
import type { ChangeStatus } from "@prisma/client";

export type TriageRow = {
  id: string;
  reference: string;
  title: string;
  description: string;
  status: ChangeStatus;
  billable: boolean;
  quotedPence: number | null;
  hoursSpent: number | null;
  requestedAt: string;
  changeTypeId: string | null;
  client: { id: string; businessName: string; orderNumber: string };
  invoiceUrl: string | null;
};

export type CatalogueEntry = { id: string; name: string; pricePence: number; estimatedHours: number };

const STATUSES: ChangeStatus[] = [
  "REQUESTED", "QUOTED", "APPROVED", "SCHEDULED", "IN_PROGRESS", "BLOCKED", "COMPLETED", "DECLINED",
];

const STATUS_TONE: Record<ChangeStatus, "neutral" | "moss" | "caution" | "positive" | "critical" | "oxide"> = {
  REQUESTED: "caution",
  QUOTED: "oxide",
  APPROVED: "moss",
  SCHEDULED: "moss",
  IN_PROGRESS: "moss",
  BLOCKED: "critical",
  COMPLETED: "positive",
  DECLINED: "neutral",
};

/**
 * Change triage.
 *
 * The commercial decision the whole maintenance model rests on: is this request
 * inside the free minor-changes allowance, or is it quoted work? Getting it
 * wrong in one direction gives work away; in the other it nickel-and-dimes a
 * retained client. So the toggle is prominent, the catalogue pre-fills the
 * price, and the client only ever hears about it once the studio has decided.
 */
export function ChangeTriage({
  requests,
  catalogue,
}: {
  requests: TriageRow[];
  catalogue: CatalogueEntry[];
}) {
  const [filter, setFilter] = useState<"open" | "all" | "billable">("open");

  const visible = requests.filter((request) => {
    if (filter === "all") return true;
    if (filter === "billable") return request.billable;
    return !["COMPLETED", "DECLINED"].includes(request.status);
  });

  return (
    <div>
      <div className="flex flex-wrap gap-2 pb-6">
        {(["open", "billable", "all"] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setFilter(option)}
            className={cn(
              "border px-3 py-1.5 font-mono text-[0.625rem] uppercase tracking-[0.12em] transition-colors",
              filter === option
                ? "border-ink bg-ink text-paper"
                : "border-line-strong text-faint hover:border-ink hover:text-ink",
            )}
          >
            {option === "open" ? "Open" : option === "billable" ? "Billable" : "Everything"}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title="Nothing to triage"
          body="No open change requests. Clients raise these from their portal, and they land here for you to decide whether they're free or quoted."
        />
      ) : (
        <ul className="grid gap-3">
          {visible.map((request) => (
            <TriageCard key={request.id} request={request} catalogue={catalogue} />
          ))}
        </ul>
      )}
    </div>
  );
}

function TriageCard({ request, catalogue }: { request: TriageRow; catalogue: CatalogueEntry[] }) {
  const [open, setOpen] = useState(false);
  const [billable, setBillable] = useState(request.billable);
  const [quoted, setQuoted] = useState(request.quotedPence ? request.quotedPence / 100 : 0);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  const submit = (formData: FormData) => {
    startTransition(async () => {
      const result = await triageChangeRequest(formData);
      setMessage(result.message ?? null);
      if (result.ok) setOpen(false);
    });
  };

  return (
    <li className="border border-line bg-raised">
      <div className="flex flex-wrap items-start justify-between gap-4 p-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-[0.9375rem] text-ink">{request.title}</p>
            <Badge tone={STATUS_TONE[request.status]}>{humanise(request.status)}</Badge>
            <Badge tone={request.billable ? "oxide" : "positive"}>
              {request.billable ? `Billable ${formatMoney(request.quotedPence)}` : "Included free"}
            </Badge>
          </div>

          <p className="max-w-[80ch] pt-2 text-[0.8125rem] leading-relaxed text-soft pretty">
            {request.description}
          </p>

          <p className="flex flex-wrap items-center gap-x-3 pt-2.5 text-[0.6875rem] text-faint">
            <Link href={`/admin/clients/${request.client.id}`} className="link-wipe text-oxide">
              {request.client.businessName}
            </Link>
            <span className="tnum">{request.client.orderNumber}</span>
            <span className="tnum">{request.reference}</span>
            <span>requested {formatDate(request.requestedAt)}</span>
            {request.hoursSpent ? <span>{request.hoursSpent}h logged</span> : null}
          </p>

          {message ? <p className="pt-2 text-[0.75rem] text-positive">{message}</p> : null}
        </div>

        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="shrink-0 border border-line-strong px-2.5 py-1 font-mono text-[0.5625rem] uppercase tracking-[0.12em] text-faint transition-colors hover:border-ink hover:text-ink"
        >
          {open ? "Close" : "Triage"}
        </button>
      </div>

      {open ? (
        <form action={submit} className="border-t border-line p-4">
          <input type="hidden" name="changeId" value={request.id} />

          {/* The decision */}
          <div className="flex flex-wrap gap-2 pb-5">
            <button
              type="button"
              onClick={() => setBillable(false)}
              className={cn(
                "flex-1 border px-3 py-2.5 text-left transition-colors",
                !billable ? "border-positive bg-positive-wash" : "border-line-strong hover:border-ink",
              )}
            >
              <span className="block text-[0.8125rem] text-ink">Included free</span>
              <span className="block pt-0.5 text-[0.6875rem] text-faint">
                Text, images, small tweaks, bug fixes
              </span>
            </button>
            <button
              type="button"
              onClick={() => setBillable(true)}
              className={cn(
                "flex-1 border px-3 py-2.5 text-left transition-colors",
                billable ? "border-oxide bg-oxide-wash" : "border-line-strong hover:border-ink",
              )}
            >
              <span className="block text-[0.8125rem] text-ink">Quoted work</span>
              <span className="block pt-0.5 text-[0.6875rem] text-faint">
                New pages, features, redesigns, integrations
              </span>
            </button>
          </div>
          <input type="hidden" name="billable" value={billable ? "on" : ""} />

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid gap-1.5">
              <span className="label text-[0.5625rem]">Status</span>
              <select
                name="status"
                defaultValue={request.status}
                className="border-0 border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide"
              >
                {STATUSES.map((status) => (
                  <option key={status} value={status}>{humanise(status)}</option>
                ))}
              </select>
            </label>

            {billable ? (
              <>
                <label className="grid gap-1.5">
                  <span className="label text-[0.5625rem]">From catalogue</span>
                  <select
                    name="changeTypeId"
                    defaultValue={request.changeTypeId ?? ""}
                    onChange={(event) => {
                      const entry = catalogue.find((item) => item.id === event.target.value);
                      if (entry) setQuoted(entry.pricePence / 100);
                    }}
                    className="border-0 border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide"
                  >
                    <option value="">Custom</option>
                    {catalogue.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name} — {formatMoney(entry.pricePence)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-1.5">
                  <span className="label text-[0.5625rem]">Quote (£)</span>
                  <input
                    name="quotedPounds"
                    type="number"
                    step="0.01"
                    min="0"
                    value={quoted || ""}
                    onChange={(event) => setQuoted(Number(event.target.value))}
                    className="tnum border-0 border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide"
                  />
                </label>
              </>
            ) : null}

            <label className="grid gap-1.5">
              <span className="label text-[0.5625rem]">Hours spent</span>
              <input
                name="hoursSpent"
                type="number"
                step="0.25"
                min="0"
                defaultValue={request.hoursSpent ?? ""}
                className="tnum border-0 border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide"
              />
            </label>
          </div>

          <label className="flex items-center gap-2.5 pt-5">
            <input type="checkbox" name="notify" defaultChecked className="h-3.5 w-3.5 accent-[var(--oxide)]" />
            <span className="text-[0.75rem] text-soft">
              Email the client the outcome
              {billable ? " — they'll be told nothing proceeds until they approve the quote." : " — free, nothing to approve."}
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-4 pt-5">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Saving…" : "Save triage"}
            </Button>
            {billable && quoted > 0 ? (
              <span className="text-[0.75rem] text-faint">
                Raise the {formatMoney(quoted * 100)} invoice in the accounting system once the work
                is done — nothing is charged from here.
              </span>
            ) : null}
          </div>
        </form>
      ) : null}
    </li>
  );
}
