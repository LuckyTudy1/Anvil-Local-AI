"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { sendMessage } from "@/app/(portal)/dashboard/actions";
import { Arrow, Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/primitives";
import { cn, formatRelative, initials } from "@/lib/utils";

export type PortalMessage = {
  id: string;
  authorRole: "CLIENT" | "ADMIN";
  authorName: string;
  body: string;
  createdAt: string;
};

/**
 * The message thread.
 *
 * A conversation, not a ticketing system. Studio messages sit left on paper,
 * the client's sit right in ink — the same inversion the rest of the site uses
 * to distinguish "us" from "you", so no legend is needed.
 */
export function MessageThread({
  messages,
  clientName,
}: {
  messages: PortalMessage[];
  clientName: string;
}) {
  const [draft, setDraft] = useState("");
  const [optimistic, setOptimistic] = useState<PortalMessage[]>([]);
  const [pending, startTransition] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  const all = [...messages, ...optimistic];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [all.length]);

  const submit = () => {
    const body = draft.trim();
    if (!body) return;

    const pendingMessage: PortalMessage = {
      id: `pending-${Date.now()}`,
      authorRole: "CLIENT",
      authorName: clientName,
      body,
      createdAt: new Date().toISOString(),
    };

    setOptimistic((current) => [...current, pendingMessage]);
    setDraft("");

    startTransition(async () => {
      const formData = new FormData();
      formData.set("body", body);
      const result = await sendMessage(formData);
      // The revalidated server list will contain it; drop the local copy so it
      // isn't rendered twice.
      if (result.ok) setOptimistic((current) => current.filter((m) => m.id !== pendingMessage.id));
    });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1">
        {all.length === 0 ? (
          <EmptyState
            title="Nothing here yet"
            body="Ask us anything — a question about the design, a change you'd like, or just to check where things are. It reaches a person, not a queue."
          />
        ) : (
          <ol className="grid gap-6">
            {all.map((message) => {
              const isClient = message.authorRole === "CLIENT";
              return (
                <li
                  key={message.id}
                  className={cn("flex gap-3.5", isClient ? "flex-row-reverse" : "flex-row")}
                >
                  <span
                    className={cn(
                      "grid h-8 w-8 shrink-0 place-items-center font-mono text-[0.5625rem]",
                      isClient ? "bg-ink text-paper" : "border border-line-strong text-soft",
                    )}
                    aria-hidden
                  >
                    {isClient ? initials(message.authorName) : "H"}
                  </span>

                  <div className={cn("max-w-[42rem] min-w-0", isClient && "text-right")}>
                    <p className={cn("flex items-baseline gap-3 pb-2", isClient && "justify-end")}>
                      <span className="text-[0.8125rem] text-ink">
                        {isClient ? message.authorName : "Halden Studio"}
                      </span>
                      <span className="text-[0.6875rem] text-faint">
                        {formatRelative(message.createdAt)}
                      </span>
                    </p>
                    <div
                      className={cn(
                        "whitespace-pre-wrap border px-4 py-3 text-left text-[0.9375rem] leading-relaxed",
                        isClient
                          ? "border-transparent bg-ink text-paper"
                          : "border-line bg-raised text-ink",
                        message.id.startsWith("pending-") && "opacity-60",
                      )}
                    >
                      {message.body}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="sticky bottom-0 mt-10 border-t border-line bg-paper pt-6"
      >
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            // Enter sends; Shift+Enter is a new line. Matches every messaging
            // app anyone has used, which is the only defensible convention.
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              submit();
            }
          }}
          rows={3}
          placeholder="Type your message…"
          aria-label="Your message"
          className="w-full resize-none border border-line-strong bg-transparent p-4 text-[0.9375rem] leading-relaxed outline-none transition-colors placeholder:text-faint/70 focus:border-oxide"
        />
        <div className="flex items-center justify-between pt-3">
          <p className="text-[0.75rem] text-faint">
            Enter to send · Shift + Enter for a new line
          </p>
          <Button type="submit" size="sm" disabled={pending || !draft.trim()}>
            {pending ? "Sending…" : "Send"}
            {!pending ? <Arrow /> : null}
          </Button>
        </div>
      </form>
    </div>
  );
}
