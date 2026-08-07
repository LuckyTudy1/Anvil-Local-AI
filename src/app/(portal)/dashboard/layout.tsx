import type { Metadata } from "next";

import { redirect } from "next/navigation";

import { PortalShell } from "@/components/portal/shell";
import { requireClient } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Your project",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await requireClient();

  const [client, unreadMessages, hostingCount] = await Promise.all([
    db.client.findUnique({
      where: { id: session.clientId },
      select: { orderNumber: true, businessName: true, contactName: true },
    }),
    db.message.count({ where: { clientId: session.clientId, authorRole: "ADMIN", readAt: null } }),
    db.hostingAccount.count({ where: { clientId: session.clientId } }),
  ]);

  // The session survived but the client record didn't — send them to sign in
  // rather than render a portal with nothing behind it.
  if (!client) redirect("/sign-in");

  return (
    <PortalShell
      orderNumber={client.orderNumber}
      businessName={client.businessName}
      contactName={client.contactName}
      unreadMessages={unreadMessages}
      hasHosting={hostingCount > 0}
    >
      {children}
    </PortalShell>
  );
}
