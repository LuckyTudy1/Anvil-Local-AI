"use client";

import { useState, useTransition } from "react";

import { requestChange } from "@/app/(portal)/dashboard/actions";
import { Arrow, Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Badge, EmptyState, Panel } from "@/components/ui/primitives";
import { BILLABLE_CHANGE_EXAMPLES, INCLUDED_MAINTENANCE } from "@/lib/pricing";
import { cn, formatDate, formatMoney, humanise } from "@/lib/utils";
import type { ChangeStatus, ChangeTier } from "@prisma/client";

export type PortalChange = {
  id: string;
  reference: string;
  title: string;
  description: string;
  tier: ChangeTier;
  status: ChangeStatus;
  quotedPence: number | null;
  billable: boolean;
  requestedAt: string;
  completedAt: string | null;
  invoiceUrl: string | null;
};

const STATUS_TONE: Record<ChangeStatus, "neutral" | "moss" | "caution" | "positive" | "critical"> = {
  REQUESTED: "neutral",
  QUOTED: "caution",
  APPROVED: "moss",
  SCHEDULED: "moss",
  IN_PROGRESS: "moss",
  BLOCKED: "critical",
  COMPLETED: "positive",
  DECLINED: "neutral",
};

export function ChangeRequests({ changes }: { changes: PortalChange[] }) {
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (formData: FormData) => {
    startTransition(async () => {
      const result = await requestChange(formData);
      setFeedback({ ok: result.ok, message: result.message ?? "" });
      if (result.ok) setOpen(false);
    });
  };

  const included = changes.filter((change) => !change.billable);
  const billable = changes.filter((change) => change.billable);

  return (
    <div className="grid gap-12">
      {/* What's free, what isn't — stated before the form, not after. */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel tone="sunken" className="border-l-2 border-l-positive p-6">
          <p className="label pb-4 text-positive">Free, always</p>
          <ul className="grid gap-2 text-[0.875rem] text-soft">
            {INCLUDED_MAINTENANCE.map((item) => (
              <li key={item} className="flex gap-3">
                <span className="mt-[9px] h-px w-3 shrink-0 bg-positive" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
          <p className="pt-5 text-[0.8125rem] text-faint">
            Included with hosting. We don't count them.
          </p>
        </Panel>

        <Panel tone="sunken" className="border-l-2 border-l-oxide p-6">
          <p className="label pb-4 text-oxide">Quoted first</p>
          <ul className="grid gap-2 text-[0.875rem] text-soft">
            {BILLABLE_CHANGE_EXAMPLES.map((item) => (
              <li key={item} className="flex gap-3">
                <span className="mt-[9px] h-px w-3 shrink-0 bg-oxide" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
          <p className="pt-5 text-[0.8125rem] text-faint">
            You'll get a fixed price before any work starts. Invoiced separately once it's done.
          </p>
        </Panel>
      </div>

      {/* Request */}
      <div>
        {!open ? (
          <Button onClick={() => setOpen(true)} size="lg">
            Request a change
            <Arrow />
          </Button>
        ) : (
          <Panel className="p-6 lg:p-8">
            <form action={submit} className="grid gap-7">
              <Field label="What needs changing?" required>
                <Input name="title" placeholder="Update the opening hours for Christmas" required />
              </Field>
              <Field
                label="Tell us a bit more"
                required
                hint="Where on the site, and what it should say. A link to the page helps."
              >
                <Textarea
                  name="description"
                  rows={4}
                  required
                  placeholder="On the contact page — we're closed 24th to 2nd, back on the 3rd."
                />
              </Field>
              <div className="flex flex-wrap items-center gap-4">
                <Button type="submit" disabled={pending}>
                  {pending ? "Sending…" : "Send request"}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <span className="text-[0.8125rem] text-faint">
                  We'll confirm within a working day whether it's free or needs a quote.
                </span>
              </div>
            </form>
          </Panel>
        )}

        {feedback ? (
          <p
            className={cn(
              "mt-5 border-l-2 px-4 py-3 text-[0.875rem]",
              feedback.ok
                ? "border-positive bg-positive-wash text-ink"
                : "border-critical bg-critical-wash text-critical",
            )}
          >
            {feedback.message}
          </p>
        ) : null}
      </div>

      {changes.length === 0 ? (
        <EmptyState
          title="No changes yet"
          body="Anything you ask us to change appears here, with its status and — if it's chargeable — the quote you approved."
        />
      ) : (
        <>
          <ChangeTable title="Included changes" changes={included} />
          {billable.length ? <ChangeTable title="Quoted work" changes={billable} /> : null}
        </>
      )}
    </div>
  );
}

function ChangeTable({ title, changes }: { title: string; changes: PortalChange[] }) {
  if (!changes.length) return null;

  return (
    <section>
      <h2 className="label pb-5">{title}</h2>
      <ul className="border-t border-line">
        {changes.map((change) => (
          <li key={change.id} className="border-b border-line py-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[0.9375rem] text-ink">{change.title}</p>
                <p className="max-w-[68ch] pt-1.5 text-[0.8125rem] leading-relaxed text-soft pretty">
                  {change.description}
                </p>
                <p className="tnum pt-2.5 text-[0.6875rem] text-faint">
                  {change.reference} · requested {formatDate(change.requestedAt)}
                  {change.completedAt ? ` · done ${formatDate(change.completedAt)}` : ""}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-3">
                {change.billable ? (
                  <span className="tnum text-[0.875rem] text-oxide">
                    {formatMoney(change.quotedPence)}
                  </span>
                ) : (
                  <span className="text-[0.8125rem] text-positive">Included</span>
                )}
                <Badge tone={STATUS_TONE[change.status]}>{humanise(change.status)}</Badge>
                {change.invoiceUrl ? (
                  <a
                    href={change.invoiceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="link-wipe text-[0.8125rem] text-oxide"
                  >
                    Invoice
                  </a>
                ) : null}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
