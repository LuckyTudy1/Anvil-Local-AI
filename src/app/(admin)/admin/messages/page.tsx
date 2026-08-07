import Link from "next/link";

import { AdminHeader } from "@/components/admin/shell";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { formatRelative, truncate } from "@/lib/utils";
import { getAdminMessages } from "@/server/admin-queries";

export default async function AdminMessagesPage() {
  const threads = await getAdminMessages();
  const unread = threads.filter((thread) => thread._count.messages > 0);

  return (
    <>
      <AdminHeader
        title="Messages"
        lede={`${unread.length} thread${unread.length === 1 ? "" : "s"} waiting on a reply. Open a client to read the conversation and respond.`}
      />

      <div className="px-6 py-8 lg:px-8">
        {threads.length === 0 ? (
          <EmptyState title="No conversations" body="Messages clients send from their portal appear here." />
        ) : (
          <ul className="border-t border-line">
            {threads.map((thread) => {
              const latest = thread.messages[0];
              const waiting = thread._count.messages > 0;

              return (
                <li key={thread.id}>
                  <Link
                    href={`/admin/clients/${thread.id}`}
                    className="flex flex-wrap items-center gap-4 border-b border-line py-4 transition-colors hover:bg-raised"
                  >
                    <span className={`h-1.5 w-1.5 shrink-0 ${waiting ? "bg-oxide" : "bg-transparent"}`} aria-hidden />
                    <span className="w-52 shrink-0">
                      <span className="block text-[0.875rem] text-ink">{thread.businessName}</span>
                      <span className="tnum block pt-0.5 text-[0.6875rem] text-faint">{thread.orderNumber}</span>
                    </span>
                    <span className="min-w-0 flex-1 text-[0.8125rem] text-soft">
                      {latest ? (
                        <>
                          <span className="text-faint">
                            {latest.authorRole === "ADMIN" ? "You: " : `${latest.authorName}: `}
                          </span>
                          {truncate(latest.body, 120)}
                        </>
                      ) : (
                        "—"
                      )}
                    </span>
                    {waiting ? <Badge tone="oxide">{thread._count.messages} unread</Badge> : null}
                    <span className="w-24 shrink-0 text-right text-[0.75rem] text-faint">
                      {latest ? formatRelative(latest.createdAt) : ""}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
