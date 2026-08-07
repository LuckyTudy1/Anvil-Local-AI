"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { exportAnnualCsv, generateAnnualReports, sendRenewalNotice } from "@/app/(admin)/admin/actions";
import { Button } from "@/components/ui/button";

/**
 * Year-end controls.
 *
 * The CSV is produced by a server action and turned into a download client-side
 * — no file is ever written to disk, so there is no temporary artefact holding
 * client financial data waiting to be cleaned up.
 */
export function AnnualControls({ year, years }: { year: number; years: number[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  const setYear = (next: string) => {
    const search = new URLSearchParams(params.toString());
    search.set("year", next);
    router.replace(`/admin/annual?${search.toString()}`, { scroll: false });
  };

  const snapshot = () => {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("year", String(year));
      const result = await generateAnnualReports(formData);
      setMessage(result.message ?? null);
    });
  };

  const download = () => {
    startTransition(async () => {
      const csv = await exportAnnualCsv(year);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `halden-ledger-${year}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      setMessage(`Exported ${year} ledger.`);
    });
  };

  return (
    <div className="text-right">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <label className="flex items-center gap-2">
          <span className="label">Year</span>
          <select
            value={year}
            onChange={(event) => setYear(event.target.value)}
            className="tnum cursor-pointer border-b border-line-strong bg-transparent pb-1 text-[0.875rem] outline-none focus:border-oxide"
          >
            {years.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        </label>

        <Button size="sm" variant="secondary" onClick={download} disabled={pending}>
          Export CSV
        </Button>
        <Button size="sm" onClick={snapshot} disabled={pending}>
          {pending ? "Working…" : "Snapshot reports"}
        </Button>
      </div>

      {message ? <p className="pt-3 text-[0.75rem] text-positive">{message}</p> : null}
    </div>
  );
}

/** Per-row renewal notice. Emails the client and drafts a record. */
function SendNotice({ hostingId, suggestedPounds }: { hostingId: string; suggestedPounds: number }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(suggestedPounds);
  const [sent, setSent] = useState(false);
  const [pending, startTransition] = useTransition();

  if (sent) return <span className="text-[0.75rem] text-positive">Sent</span>;

  return (
    <div className="text-right">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="border border-line-strong px-2 py-1 font-mono text-[0.5625rem] uppercase tracking-[0.12em] text-faint transition-colors hover:border-ink hover:text-ink"
        >
          Send
        </button>
      ) : (
        <div className="inline-flex items-center gap-2">
          <input
            type="number"
            step="0.01"
            min="0"
            value={amount || ""}
            onChange={(event) => setAmount(Number(event.target.value))}
            aria-label="Renewal amount in pounds"
            className="tnum w-20 border-0 border-b border-line-strong bg-transparent pb-1 text-right text-[0.8125rem] outline-none focus:border-oxide"
          />
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const formData = new FormData();
                formData.set("hostingId", hostingId);
                formData.set("amountPounds", String(amount));
                const result = await sendRenewalNotice(formData);
                if (result.ok) setSent(true);
              })
            }
            className="border border-oxide bg-oxide px-2 py-1 font-mono text-[0.5625rem] uppercase tracking-[0.12em] text-white disabled:opacity-50"
          >
            {pending ? "…" : "Go"}
          </button>
        </div>
      )}
    </div>
  );
}

AnnualControls.SendNotice = SendNotice;
