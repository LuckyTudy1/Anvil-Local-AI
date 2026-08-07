import { MessageThread } from "@/components/portal/messages";
import { PortalHeader } from "@/components/portal/shell";
import { requireClient } from "@/lib/auth";
import { getPortalMessages } from "@/server/portal-queries";

export default async function MessagesPage() {
  const session = await requireClient();
  const messages = await getPortalMessages(session.clientId);

  return (
    <>
      <PortalHeader
        index="04"
        title="Messages"
        lede="Straight to the person building your website. We answer within one working day, usually much sooner."
      />
      <div className="px-6 py-10 lg:px-10">
        <MessageThread
          clientName={session.name}
          messages={messages.map((message) => ({
            id: message.id,
            authorRole: message.authorRole,
            authorName: message.authorName,
            body: message.body,
            createdAt: message.createdAt.toISOString(),
          }))}
        />
      </div>
    </>
  );
}
