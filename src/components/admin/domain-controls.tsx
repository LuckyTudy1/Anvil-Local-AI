"use client";

import { useState, useTransition } from "react";

import { updateDomain } from "@/app/(admin)/admin/actions";
import { Button } from "@/components/ui/button";
import { humanise } from "@/lib/utils";
import type { DomainStatus, SslStatus } from "@prisma/client";

const DNS_STATES: DomainStatus[] = ["AWAITING_PURCHASE", "AWAITING_DNS", "PROPAGATING", "CONNECTED", "ERROR"];
const SSL_STATES: SslStatus[] = ["NONE", "PENDING", "ISSUED", "EXPIRING", "ERROR"];

export function DomainControls({
  domainId,
  status,
  sslStatus,
  registrar,
}: {
  domainId: string;
  status: DomainStatus;
  sslStatus: SslStatus;
  registrar: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (formData: FormData) => {
    startTransition(async () => {
      const result = await updateDomain(formData);
      setMessage(result.message ?? null);
      if (result.ok) setOpen(false);
    });
  };

  return (
    <div className="text-right">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="border border-line-strong px-2 py-1 font-mono text-[0.5625rem] uppercase tracking-[0.12em] text-faint transition-colors hover:border-ink hover:text-ink"
      >
        {open ? "Close" : "Edit"}
      </button>

      {message ? <p className="pt-2 text-[0.6875rem] text-positive">{message}</p> : null}

      {open ? (
        <form action={submit} className="mt-3 w-56 border border-line-strong bg-raised p-3 text-left">
          <input type="hidden" name="domainId" value={domainId} />

          <label className="grid gap-1.5 pb-3">
            <span className="label text-[0.5625rem]">DNS</span>
            <select name="status" defaultValue={status} className="border-0 border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide">
              {DNS_STATES.map((state) => (
                <option key={state} value={state}>{humanise(state)}</option>
              ))}
            </select>
          </label>

          <label className="grid gap-1.5 pb-3">
            <span className="label text-[0.5625rem]">Certificate</span>
            <select name="sslStatus" defaultValue={sslStatus} className="border-0 border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide">
              {SSL_STATES.map((state) => (
                <option key={state} value={state}>{humanise(state)}</option>
              ))}
            </select>
          </label>

          <label className="grid gap-1.5 pb-4">
            <span className="label text-[0.5625rem]">Registrar</span>
            <input name="registrar" defaultValue={registrar ?? ""} placeholder="Gandi, Namecheap…" className="border-0 border-b border-line-strong bg-transparent pb-1 text-[0.8125rem] outline-none focus:border-oxide" />
          </label>

          <Button type="submit" size="sm" variant="secondary" className="w-full" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
