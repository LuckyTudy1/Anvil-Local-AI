"use client";

import { useState, useTransition } from "react";

import { deleteChangeType, saveChangeType } from "@/app/(admin)/admin/actions";
import { Button } from "@/components/ui/button";
import { Badge, DataTable, EmptyState, Panel, Td, Th } from "@/components/ui/primitives";
import { cn, formatMoney, groupBy } from "@/lib/utils";

export type CatalogueType = {
  id: string;
  name: string;
  description: string | null;
  category: string;
  pricePence: number;
  estimatedHours: number;
  active: boolean;
};

export function ChangeCatalogue({ types }: { types: CatalogueType[] }) {
  const [editing, setEditing] = useState<CatalogueType | null>(null);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [showRetired, setShowRetired] = useState(false);

  const visible = types.filter((type) => showRetired || type.active);
  const byCategory = groupBy(visible, (type) => type.category);

  const submit = (formData: FormData) => {
    startTransition(async () => {
      const result = await saveChangeType(formData);
      setMessage({ ok: result.ok, text: result.message ?? "" });
      if (result.ok) {
        setEditing(null);
        setAdding(false);
      }
    });
  };

  const retire = (id: string) => {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("id", id);
      const result = await deleteChangeType(formData);
      setMessage({ ok: result.ok, text: result.message ?? "" });
    });
  };

  const form = editing ?? null;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
        <label className="flex items-center gap-2 text-[0.8125rem] text-soft">
          <input
            type="checkbox"
            checked={showRetired}
            onChange={(event) => setShowRetired(event.target.checked)}
            className="h-3.5 w-3.5 accent-[var(--oxide)]"
          />
          Show retired
        </label>

        <Button
          size="sm"
          onClick={() => {
            setAdding((value) => !value);
            setEditing(null);
          }}
        >
          {adding ? "Close" : "Add change type"}
        </Button>
      </div>

      {message ? (
        <p
          className={cn(
            "mb-6 border-l-2 px-4 py-3 text-[0.8125rem]",
            message.ok ? "border-positive bg-positive-wash text-ink" : "border-critical bg-critical-wash text-critical",
          )}
        >
          {message.text}
        </p>
      ) : null}

      {adding || form ? (
        <Panel className="mb-8 p-6">
          <form action={submit}>
            {form ? <input type="hidden" name="id" value={form.id} /> : null}
            <p className="label pb-5">{form ? `Editing ${form.name}` : "New change type"}</p>

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              <label className="grid gap-2 sm:col-span-2">
                <span className="label text-[0.5625rem]">Name</span>
                <input
                  name="name"
                  required
                  defaultValue={form?.name ?? ""}
                  placeholder="New page — design and build"
                  className="border-0 border-b border-line-strong bg-transparent pb-2 text-[0.875rem] outline-none focus:border-oxide"
                />
              </label>
              <label className="grid gap-2">
                <span className="label text-[0.5625rem]">Category</span>
                <input
                  name="category"
                  required
                  defaultValue={form?.category ?? "Development"}
                  className="border-0 border-b border-line-strong bg-transparent pb-2 text-[0.875rem] outline-none focus:border-oxide"
                />
              </label>
              <label className="grid gap-2">
                <span className="label text-[0.5625rem]">Price (£)</span>
                <input
                  name="pricePounds"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  defaultValue={form ? form.pricePence / 100 : ""}
                  className="tnum border-0 border-b border-line-strong bg-transparent pb-2 text-[0.875rem] outline-none focus:border-oxide"
                />
              </label>
              <label className="grid gap-2">
                <span className="label text-[0.5625rem]">Estimated hours</span>
                <input
                  name="estimatedHours"
                  type="number"
                  step="0.25"
                  min="0"
                  required
                  defaultValue={form?.estimatedHours ?? ""}
                  className="tnum border-0 border-b border-line-strong bg-transparent pb-2 text-[0.875rem] outline-none focus:border-oxide"
                />
              </label>
              <label className="grid gap-2 sm:col-span-2 lg:col-span-3">
                <span className="label text-[0.5625rem]">Description</span>
                <input
                  name="description"
                  defaultValue={form?.description ?? ""}
                  placeholder="What's included, and what isn't"
                  className="border-0 border-b border-line-strong bg-transparent pb-2 text-[0.875rem] outline-none focus:border-oxide"
                />
              </label>
            </div>

            <label className="flex items-center gap-2.5 pt-6">
              <input
                type="checkbox"
                name="active"
                defaultChecked={form?.active ?? true}
                className="h-3.5 w-3.5 accent-[var(--oxide)]"
              />
              <span className="text-[0.8125rem] text-soft">Offer this during triage</span>
            </label>

            <div className="flex gap-3 pt-6">
              <Button type="submit" size="sm" disabled={pending}>
                {pending ? "Saving…" : form ? "Save changes" : "Add to catalogue"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(null);
                  setAdding(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Panel>
      ) : null}

      {visible.length === 0 ? (
        <EmptyState
          title="Nothing in the catalogue"
          body="Add the kinds of work you charge for. Prices here pre-fill quotes when a client's request is triaged as billable."
        />
      ) : (
        <div className="grid gap-10">
          {Object.entries(byCategory).map(([category, entries]) => (
            <section key={category}>
              <h2 className="label pb-4">{category}</h2>
              <DataTable>
                <thead>
                  <tr>
                    <Th>Name</Th>
                    <Th>Description</Th>
                    <Th align="right">Hours</Th>
                    <Th align="right">Price</Th>
                    <Th align="right">Effective rate</Th>
                    <Th align="right" />
                  </tr>
                </thead>
                <tbody>
                  {entries.map((type) => (
                    <tr key={type.id} className={cn(!type.active && "opacity-45")}>
                      <Td>
                        {type.name}
                        {!type.active ? (
                          <Badge className="ml-2">Retired</Badge>
                        ) : null}
                      </Td>
                      <Td className="text-soft">{type.description ?? "—"}</Td>
                      <Td align="right" mono>{type.estimatedHours}h</Td>
                      <Td align="right" mono>{formatMoney(type.pricePence)}</Td>
                      <Td align="right" mono className="text-faint">
                        {type.estimatedHours > 0
                          ? `${formatMoney(Math.round(type.pricePence / type.estimatedHours))}/h`
                          : "—"}
                      </Td>
                      <Td align="right">
                        <span className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(type);
                              setAdding(false);
                            }}
                            className="border border-line-strong px-1.5 py-0.5 font-mono text-[0.5625rem] uppercase tracking-[0.1em] text-faint transition-colors hover:border-ink hover:text-ink"
                          >
                            Edit
                          </button>
                          {type.active ? (
                            <button
                              type="button"
                              onClick={() => retire(type.id)}
                              disabled={pending}
                              title="Retires it from the picker. Past work keeps its history."
                              className="border border-line-strong px-1.5 py-0.5 font-mono text-[0.5625rem] uppercase tracking-[0.1em] text-faint transition-colors hover:border-critical hover:text-critical"
                            >
                              Retire
                            </button>
                          ) : null}
                        </span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
