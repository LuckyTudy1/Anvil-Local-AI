"use client";

import { useState, useTransition } from "react";

import { updateHostingAccount } from "@/app/(admin)/admin/actions";
import { Button } from "@/components/ui/button";
import { cn, humanise } from "@/lib/utils";
import type { HostingStatus, ServerStatus } from "@prisma/client";

const SERVER_STATES: ServerStatus[] = ["OPERATIONAL", "DEGRADED", "MAINTENANCE", "DOWN", "PROVISIONING"];
const ACCOUNT_STATES: HostingStatus[] = ["ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELLED"];

/**
 * Per-account controls.
 *
 * Cancelling is the one destructive action here — it ends a recurring revenue
 * line and is the number the churn metric is built from — so it asks for a
 * reason before it will proceed, rather than firing on a stray click.
 */
export function HostingControls({
  hostingId,
  status,
  serverStatus,
  autoRenew,
}: {
  hostingId: string;
  status: HostingStatus;
  serverStatus: ServerStatus;
  autoRenew: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  const submit = (formData: FormData) => {
    startTransition(async () => {
      const result = await updateHostingAccount(formData);
      setMessage(result.message ?? null);
      if (result.ok) {
        setOpen(false);
        setConfirmCancel(false);
      }
    });
  };

  return (
    <div className="text-right">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="border border-line-strong px-2 py-1 font-mono text-[0.5625rem] uppercase tracking-[0.12em] text-faint transition-colors hover:border-ink hover:text-ink"
      >
        {open ? "Close" : "Manage"}
      </button>

      {message ? <p className="pt-2 text-[0.6875rem] text-positive">{message}</p> : null}

      {open ? (
        <form action={submit} className="mt-3 w-64 border border-line-strong bg-raised p-3 text-left">
          <input type="hidden" name="hostingId" value={hostingId} />

          <label className="grid gap-1.5 pb-3">
            <span className="label text-[0.5625rem]">Server status</span>
            <select
              name="serverStatus"
              defaultValue={serverStatus}
              className="border-0 border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide"
            >
              {SERVER_STATES.map((state) => (
                <option key={state} value={state}>{humanise(state)}</option>
              ))}
            </select>
          </label>

          <label className="grid gap-1.5 pb-3">
            <span className="label text-[0.5625rem]">Account status</span>
            <select
              name="status"
              defaultValue={status}
              onChange={(event) => setConfirmCancel(event.target.value === "CANCELLED")}
              className="border-0 border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide"
            >
              {ACCOUNT_STATES.map((state) => (
                <option key={state} value={state}>{humanise(state)}</option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 pb-3">
            <input
              type="checkbox"
              name="autoRenew"
              defaultChecked={autoRenew}
              className="h-3.5 w-3.5 accent-[var(--oxide)]"
            />
            <span className="text-[0.75rem] text-soft">Auto-renew</span>
          </label>

          <div
            className={cn(
              "grid transition-[grid-template-rows] duration-300",
              confirmCancel ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
            )}
          >
            <div className="overflow-hidden">
              <label className="grid gap-1.5 pb-3">
                <span className="label text-[0.5625rem] text-critical">Why are they leaving?</span>
                <input
                  name="cancellationReason"
                  placeholder="Moved in-house, cost, business closed…"
                  className="border-0 border-b border-critical/40 bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-critical"
                />
                <span className="text-[0.6875rem] leading-relaxed text-faint">
                  Recorded against churn. Hand over files, content and DNS before the term ends.
                </span>
              </label>
            </div>
          </div>

          <Button type="submit" size="sm" variant={confirmCancel ? "danger" : "secondary"} className="w-full" disabled={pending}>
            {pending ? "Saving…" : confirmCancel ? "Cancel hosting" : "Save"}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
