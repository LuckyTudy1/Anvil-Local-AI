import type { Metadata } from "next";

import { AdminShell } from "@/components/admin/shell";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: { default: "Operations", template: "%s · Halden Operations" },
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdmin();

  const [messages, changes, overdue] = await Promise.all([
    db.message.count({ where: { authorRole: "CLIENT", readAt: null } }),
    db.changeRequest.count({ where: { status: { in: ["REQUESTED", "QUOTED"] } } }),
    db.invoice.count({ where: { status: "OVERDUE" } }),
  ]);

  return (
    <AdminShell name={session.name} badges={{ messages, changes, overdue }}>
      {children}
    </AdminShell>
  );
}
