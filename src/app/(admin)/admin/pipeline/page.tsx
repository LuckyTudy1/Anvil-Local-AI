import Link from "next/link";

import { AdminHeader } from "@/components/admin/shell";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { BUDGET_BAND_MIDPOINT } from "@/lib/pricing";
import { formatMoney, formatRelative } from "@/lib/utils";
import { PIPELINE_STAGES, getAdminOverview } from "@/server/admin-queries";
import { STAGE_COMMERCIAL, STAGE_LABEL } from "@/server/portal-queries";

/**
 * The pipeline board.
 *
 * Columns are stages, and each carries the commercial position beneath its
 * heading — a permanent reminder of where the free work ends, which is the one
 * thing everyone in the studio needs to hold in their head.
 */
export default async function AdminPipelinePage() {
  const data = await getAdminOverview();
  const projects = data.pipeline.projects;

  return (
    <>
      <AdminHeader
        title="Pipeline"
        lede={`${projects.length} active projects worth roughly ${formatMoney(data.pipeline.value)}. Everything left of Final review is unpaid work we're carrying at our own risk.`}
      />

      <div className="overflow-x-auto px-6 py-8 lg:px-8">
        {projects.length === 0 ? (
          <EmptyState title="Nothing in flight" body="No active projects. New briefs land in the first column." />
        ) : (
          <div className="flex min-w-max gap-px">
            {PIPELINE_STAGES.map((stage) => {
              const inStage = projects.filter((project) => project.stage === stage);
              const isPaidSide = PIPELINE_STAGES.indexOf(stage) >= PIPELINE_STAGES.indexOf("FINAL_REVIEW");

              return (
                <section key={stage} className="w-[15rem] shrink-0 border-r border-line pr-4 last:border-r-0">
                  <header className="pb-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-[0.8125rem] text-ink">{STAGE_LABEL[stage]}</h2>
                      <span className="tnum text-[0.75rem] text-faint">{inStage.length}</span>
                    </div>
                    <p className={`pt-1 text-[0.625rem] ${isPaidSide ? "text-oxide" : "text-positive"}`}>
                      {STAGE_COMMERCIAL[stage]}
                    </p>
                    <div className={`mt-2 h-px w-full ${isPaidSide ? "bg-oxide" : "bg-positive"}`} />
                  </header>

                  <ul className="grid gap-2">
                    {inStage.map((project) => (
                      <li key={project.id}>
                        <Link
                          href={`/admin/clients/${project.clientId}`}
                          className="block border border-line bg-raised p-3 transition-colors hover:border-ink"
                        >
                          <p className="text-[0.8125rem] leading-snug text-ink">
                            {project.client.businessName}
                          </p>
                          <p className="tnum pt-1 text-[0.625rem] text-faint">{project.client.orderNumber}</p>
                          <p className="tnum pt-2 text-[0.75rem] text-soft">
                            {formatMoney(
                              project.agreedPence ??
                                project.quotedPence ??
                                BUDGET_BAND_MIDPOINT[project.client.budgetBand],
                            )}
                            {!project.agreedPence && !project.quotedPence ? (
                              <span className="pl-1 text-faint">est.</span>
                            ) : null}
                          </p>
                          <p className="pt-2 text-[0.625rem] text-faint">
                            updated {formatRelative(project.updatedAt)}
                          </p>
                        </Link>
                      </li>
                    ))}
                    {inStage.length === 0 ? (
                      <li className="border border-dashed border-line py-6 text-center text-[0.6875rem] text-faint">
                        Empty
                      </li>
                    ) : null}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
