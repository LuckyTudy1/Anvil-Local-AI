"use client";

import { useTransition } from "react";

import { updateInvoiceStatus } from "@/app/(admin)/admin/actions";
import type { InvoiceStatus } from "@prisma/client";

const NEXT: Record<InvoiceStatus, InvoiceStatus[]> = {
  DRAFT: ["SENT"],
  SENT: ["PAID", "OVERDUE"],
  OVERDUE: ["PAID", "VOID"],
  PAID: [],
  VOID: [],
};

/** Only the transitions that make sense from the current state are offered. */
export function InvoiceStatusControl({ invoiceId, status }: { invoiceId: string; status: InvoiceStatus }) {
  const [pending, startTransition] = useTransition();
  const options = NEXT[status];

  if (!options.length) return null;

  return (
    <span className="inline-flex gap-1">
      {options.map((next) => (
        <button
          key={next}
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const formData = new FormData();
              formData.set("invoiceId", invoiceId);
              formData.set("status", next);
              await updateInvoiceStatus(formData);
            })
          }
          className="border border-line-strong px-1.5 py-0.5 font-mono text-[0.5625rem] uppercase tracking-[0.1em] text-faint transition-colors hover:border-ink hover:text-ink disabled:opacity-40"
        >
          {next.slice(0, 4)}
        </button>
      ))}
    </span>
  );
}
