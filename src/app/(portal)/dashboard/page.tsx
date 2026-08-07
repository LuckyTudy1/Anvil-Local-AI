import Link from "next/link";
import { notFound } from "next/navigation";

import { PortalHeader } from "@/components/portal/shell";
import { Arrow, ButtonLink } from "@/components/ui/button";
import {
  Badge,
  DetailList,
  EmptyState,
  Panel,
  Progress,
  StatusDot,
} from "@/components/ui/primitives";
import { requireClient } from "@/lib/auth";
import {
  STAGE_COMMERCIAL,
  STAGE_LABEL,
  STAGE_ORDER,
  getPortalOverview,
  stageProgress,
} from "@/server/portal-queries";
import {
  formatDateLong,
  formatMoney,
  formatRelative,
  formatTime,
  humanise,
} from "@/lib/utils";

export default async function PortalOverview() {
  const session = await requireClient();
  const data = await getPortalOverview(session.clientId);
  if (!data) notFound();

  const { client, project, appointments, files, hosting, invoices, unreadMessages } = data;
  const next = appointments.upcoming[0];
  const outstanding = invoices.filter((invoice) => invoice.status === "SENT" || invoice.status === "OVERDUE");
  const currentStageIndex = project ? STAGE_ORDER.indexOf(project.stage) : 0;
  const beforeInvoicing = currentStageIndex < STAGE_ORDER.indexOf("INVOICING");

  return (
    <>
      <PortalHeader
        index="01"
        title="Overview"
        lede={`Everything on ${client.businessName}'s website, as it stands right now.`}
      />

      <div className="px-6 py-10 lg:px-10">
        {/* The commercial position, stated first. */}
        <Panel
          tone={beforeInvoicing ? "raised" : "bare"}
          className="flex flex-wrap items-center justify-between gap-6 border-l-2 border-l-positive p-6"
        >
          <div>
            <p className="label pb-2">Where you stand</p>
            <p className="font-display text-[1.5rem] leading-none tracking-[-0.02em]">
              {beforeInvoicing ? "Nothing to pay." : humanise(project?.stage ?? "LIVE")}
            </p>
            <p className="max-w-[62ch] pt-3 text-[0.875rem] leading-relaxed text-soft pretty">
              {beforeInvoicing
                ? "You'll see the finished website in full before any money is discussed. When we do agree a price at the final review, the invoice comes by email — never through this portal."
                : "Your project invoice was raised in our accounting system and sent by email. It is paid from the link on the invoice itself."}
            </p>
          </div>
          <p className="tnum font-display text-[2.5rem] leading-none tracking-[-0.04em] text-positive">
            {beforeInvoicing ? "£0.00" : formatMoney(outstanding.reduce((a, i) => a + i.amountPence, 0))}
          </p>
        </Panel>

        {/* Project progress */}
        {project ? (
          <section className="pt-12">
            <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
              <div>
                <p className="label pb-2">Your project</p>
                <h2 className="font-display text-heading">{project.title}</h2>
              </div>
              <div className="flex items-center gap-3">
                <Badge tone="oxide">{STAGE_LABEL[project.stage]}</Badge>
                <span className="tnum text-[0.75rem] text-faint">{project.reference}</span>
              </div>
            </div>

            <Progress value={stageProgress(project.stage)} label="Progress" />

            {/* Stage ladder — every step, with the money position on each. */}
            <ol className="grid gap-px pt-8 sm:grid-cols-2 lg:grid-cols-5">
              {STAGE_ORDER.map((stage, index) => {
                const done = index < currentStageIndex;
                const current = index === currentStageIndex;
                return (
                  <li
                    key={stage}
                    className={`border-t-2 pt-3 ${
                      current ? "border-oxide" : done ? "border-ink/40" : "border-line"
                    }`}
                  >
                    <p
                      className={`text-[0.8125rem] ${
                        current ? "text-ink" : done ? "text-soft" : "text-faint"
                      }`}
                    >
                      {STAGE_LABEL[stage]}
                    </p>
                    <p className={`pt-1 text-[0.6875rem] ${current ? "text-oxide" : "text-faint"}`}>
                      {STAGE_COMMERCIAL[stage]}
                    </p>
                  </li>
                );
              })}
            </ol>

            {project.previewUrl ? (
              <Panel className="mt-8 flex flex-wrap items-center justify-between gap-5 p-5">
                <div>
                  <p className="label pb-1.5 text-oxide">Your free preview</p>
                  <p className="text-[0.9375rem] text-ink">
                    The finished website, on a private link. Costs you nothing.
                  </p>
                </div>
                <ButtonLink href={project.previewUrl} size="sm">
                  Open preview
                  <Arrow />
                </ButtonLink>
              </Panel>
            ) : null}
          </section>
        ) : null}

        {/* Two-column detail */}
        <div className="grid gap-10 pt-14 lg:grid-cols-2 lg:gap-14">
          {/* Next appointment */}
          <section>
            <div className="flex items-baseline justify-between pb-5">
              <h2 className="label">Next appointment</h2>
              <Link href="/dashboard/appointments" className="link-wipe text-[0.8125rem] text-oxide">
                All appointments
              </Link>
            </div>

            {next ? (
              <Panel className="p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="label pb-2">{humanise(next.type)}</p>
                    <p className="font-display text-[1.375rem] leading-tight tracking-[-0.02em]">
                      {formatDateLong(next.startsAt, next.timezone)}
                    </p>
                    <p className="tnum pt-1.5 text-[0.9375rem] text-soft">
                      {formatTime(next.startsAt, next.timezone)} · {next.timezone.replace(/_/g, " ")}
                    </p>
                  </div>
                  <Badge tone="moss">{formatRelative(next.startsAt)}</Badge>
                </div>

                <div className="flex flex-wrap gap-3 pt-6">
                  <ButtonLink href="/dashboard/appointments" variant="secondary" size="sm">
                    Reschedule or cancel
                  </ButtonLink>
                </div>
              </Panel>
            ) : (
              <EmptyState
                title="Nothing booked"
                body="There's no appointment in the diary at the moment. If you're waiting on us, we'll be in touch — otherwise send us a message."
                action={
                  <ButtonLink href="/dashboard/messages" variant="secondary" size="sm">
                    Send a message
                  </ButtonLink>
                }
              />
            )}
          </section>

          {/* Account */}
          <section>
            <h2 className="label pb-5">Your account</h2>
            <DetailList
              items={[
                { label: "Order number", value: <span className="tnum">{client.orderNumber}</span> },
                { label: "Business", value: client.businessName },
                { label: "Contact", value: `${client.contactName} · ${client.email}` },
                { label: "Status", value: <Badge>{humanise(client.status)}</Badge> },
                { label: "With us since", value: formatDateLong(client.createdAt) },
                { label: "Files shared", value: `${files.length}` },
                {
                  label: "Messages",
                  value: unreadMessages ? (
                    <Link href="/dashboard/messages" className="text-oxide underline underline-offset-2">
                      {unreadMessages} unread
                    </Link>
                  ) : (
                    "All read"
                  ),
                },
              ]}
            />
          </section>
        </div>

        {/* Hosting */}
        {hosting ? (
          <section className="pt-14">
            <div className="flex items-baseline justify-between pb-5">
              <h2 className="label">Hosting</h2>
              <Link href="/dashboard/hosting" className="link-wipe text-[0.8125rem] text-oxide">
                Hosting detail
              </Link>
            </div>

            <Panel className="grid gap-6 p-6 sm:grid-cols-3">
              <div>
                <p className="label pb-2">Status</p>
                <p className="flex items-center gap-2 text-[0.9375rem] text-ink">
                  <StatusDot tone={hosting.serverStatus === "OPERATIONAL" ? "positive" : "caution"} live />
                  {humanise(hosting.serverStatus)}
                </p>
              </div>
              <div>
                <p className="label pb-2">Plan</p>
                <p className="text-[0.9375rem] text-ink">
                  {humanise(hosting.plan)} · {formatMoney(hosting.annualPence)}/year
                </p>
              </div>
              <div>
                <p className="label pb-2">Renews</p>
                <p className="text-[0.9375rem] text-ink">{formatDateLong(hosting.renewsAt)}</p>
              </div>
              {hosting.domains[0] ? (
                <div className="sm:col-span-3">
                  <p className="label pb-2">Domain</p>
                  <p className="flex flex-wrap items-center gap-3 text-[0.9375rem] text-ink">
                    {hosting.domains[0].name}
                    <Badge tone={hosting.domains[0].status === "CONNECTED" ? "positive" : "caution"}>
                      {humanise(hosting.domains[0].status)}
                    </Badge>
                    <span className="text-[0.75rem] text-faint">Registered in your name — you own it</span>
                  </p>
                </div>
              ) : null}
            </Panel>
          </section>
        ) : null}
      </div>
    </>
  );
}
