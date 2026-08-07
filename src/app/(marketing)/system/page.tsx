import type { Metadata } from "next";

import { HaldenIcon, HaldenLogo, HaldenMark, HaldenWordmark } from "@/components/brand/logo";
import { BarChart, LineChart, Ring, Sparkline, StackedBar } from "@/components/ui/charts";
import { Arrow, Button, ButtonLink } from "@/components/ui/button";
import {
  Badge,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Panel,
  Progress,
  SectionHead,
  Skeleton,
  Stat,
  StatusDot,
  Td,
  Th,
} from "@/components/ui/primitives";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Design system",
  description: "The Halden design system — typography, colour, components, states and motion.",
  robots: { index: false, follow: true },
};

/**
 * The design system, documented against the live components.
 *
 * Not a screenshot gallery — everything below is the real component rendered
 * from the same source the product uses, so this page cannot drift out of date
 * without the drift being visible.
 */

function Row({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-8 border-b border-line py-12 lg:grid-cols-12 lg:gap-12">
      <div className="lg:col-span-3">
        <h3 className="font-display text-heading">{title}</h3>
        {note ? <p className="max-w-[34ch] pt-3 text-[0.8125rem] leading-relaxed text-soft">{note}</p> : null}
      </div>
      <div className="lg:col-span-9">{children}</div>
    </section>
  );
}

const SWATCHES = [
  { name: "paper", token: "--color-paper", note: "Page ground" },
  { name: "raised", token: "--color-raised", note: "Panels" },
  { name: "sunken", token: "--color-sunken", note: "Recessed bands" },
  { name: "ink", token: "--color-ink", note: "Body text" },
  { name: "soft", token: "--color-soft", note: "Secondary text" },
  { name: "faint", token: "--color-faint", note: "Meta, labels" },
  { name: "oxide", token: "--color-oxide", note: "The single accent" },
  { name: "moss", token: "--color-moss", note: "Calm, informational" },
  { name: "brass", token: "--color-brass", note: "Tertiary data" },
  { name: "positive", token: "--color-positive", note: "Paid, connected, free" },
  { name: "caution", token: "--color-caution", note: "Awaiting action" },
  { name: "critical", token: "--color-critical", note: "Overdue, down, error" },
];

const sample = [
  { label: "Jan", value: 12 }, { label: "Feb", value: 19 }, { label: "Mar", value: 16 },
  { label: "Apr", value: 27 }, { label: "May", value: 24 }, { label: "Jun", value: 38 },
];

export default function DesignSystemPage() {
  return (
    <div className="frame band-tight pt-[120px]">
      <SectionHead
        eyebrow="Reference"
        title="The design system."
        lede="Every component below is the live one, imported from the same source the product uses. If something here looks wrong, it is wrong in the product too."
        className="max-w-3xl pb-16"
      />

      {/* ── Identity ─────────────────────────────────────────────────── */}
      <Row title="Identity" note="The mark is a post-and-beam: two posts and a lintel that overhangs them. Everything is hand-plotted vector — no font dependency.">
        <div className="grid gap-10">
          <div className="flex flex-wrap items-end gap-10">
            <div>
              <p className="label pb-4">Horizontal lockup</p>
              <HaldenLogo className="h-8" />
            </div>
            <div>
              <p className="label pb-4">Mark</p>
              <HaldenMark className="h-8 w-8" />
            </div>
            <div>
              <p className="label pb-4">Wordmark</p>
              <HaldenWordmark className="h-5" />
            </div>
            <div>
              <p className="label pb-4">Icon</p>
              <HaldenIcon className="h-12 w-12 text-ink" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-6 bg-inverse p-8">
            <HaldenLogo className="h-7 text-ink-inverse" />
            <HaldenMark className="h-7 w-7 text-ink-inverse" />
          </div>
          <p className="text-[0.8125rem] text-faint">
            Downloads: <code className="tnum">/brand/*.svg</code> — ink, paper, mono and oxide
            variants of every asset, generated from one source file.
          </p>
        </div>
      </Row>

      {/* ── Type ─────────────────────────────────────────────────────── */}
      <Row title="Typography" note="Fraunces for display with SOFT 0 / WONK 1, Instrument Sans for interface, JetBrains Mono for anything that is a number or a reference.">
        <div className="grid gap-8">
          {[
            ["text-hero", "Hero", "Websites"],
            ["text-display", "Display", "Built like architecture"],
            ["text-title", "Title", "Seven stages, five of them free"],
            ["text-heading", "Heading", "What happens next"],
          ].map(([cls, name, text]) => (
            <div key={cls} className="border-t border-line pt-4">
              <p className="label pb-3">
                {name} · <code>{cls}</code>
              </p>
              <p className={`font-display ${cls} truncate`}>{text}</p>
            </div>
          ))}

          <div className="border-t border-line pt-4">
            <p className="label pb-3">Lede · <code>text-lede</code></p>
            <p className="max-w-[52ch] text-lede text-soft">
              We design and build the whole website first, then show it to you before a single
              pound changes hands.
            </p>
          </div>

          <div className="border-t border-line pt-4">
            <p className="label pb-3">Body · 0.9375rem / 1.7</p>
            <p className="max-w-[62ch] text-[0.9375rem] leading-[1.7] text-soft">
              Body copy sits at 15px with generous leading and a measure capped around 62
              characters. Long-form text uses <code>.pretty</code> for better rag; headings use{" "}
              <code>.balance</code>.
            </p>
          </div>

          <div className="border-t border-line pt-4">
            <p className="label pb-3">Mono · <code>.label</code> and <code>.tnum</code></p>
            <div className="flex flex-wrap items-baseline gap-8">
              <span className="label">Section label</span>
              <span className="tnum text-[0.9375rem]">HLD-4F82A1</span>
              <span className="tnum text-[0.9375rem]">£14,200.00</span>
              <span className="index-marker">01</span>
            </div>
          </div>
        </div>
      </Row>

      {/* ── Colour ───────────────────────────────────────────────────── */}
      <Row title="Colour" note="Warm archival. Colour arrives only as ink on paper or as a single oxide accent, used sparingly enough that it always means something. No gradients as surfaces.">
        <div className="grid grid-cols-2 gap-px sm:grid-cols-3 lg:grid-cols-4">
          {SWATCHES.map((swatch) => (
            <div key={swatch.name} className="border border-line p-3">
              <div
                className="h-14 w-full border border-line"
                style={{ backgroundColor: `var(${swatch.token})` }}
              />
              <p className="pt-3 text-[0.8125rem] text-ink">{swatch.name}</p>
              <p className="text-[0.6875rem] text-faint">{swatch.note}</p>
            </div>
          ))}
        </div>
        <p className="pt-6 text-[0.8125rem] text-faint">
          Every token has a dark-mode counterpart. Try the theme toggle in the header — nothing on
          this page is hard-coded to a hex value.
        </p>
      </Row>

      {/* ── Spacing ──────────────────────────────────────────────────── */}
      <Row title="Spacing & rhythm" note="A 4px base, with three named editorial steps that set the vertical rhythm of every page.">
        <div className="grid gap-5">
          {[
            ["gutter", "Page inset — clamp(1.25rem, 0.6rem + 2.6vw, 4.5rem)"],
            ["band", "Major section — clamp(4.5rem, 2rem + 9vw, 11rem)"],
            ["band-tight", "Minor section — clamp(3rem, 1.5rem + 5vw, 6.5rem)"],
          ].map(([name, note]) => (
            <div key={name} className="flex items-center gap-5 border-t border-line pt-4">
              <span className="w-28 shrink-0 text-[0.8125rem] text-ink">{name}</span>
              <span
                className="h-3 bg-oxide/25"
                style={{ width: `var(--spacing-${name})`, maxWidth: "100%" }}
              />
              <span className="text-[0.75rem] text-faint">{note}</span>
            </div>
          ))}
        </div>
      </Row>

      {/* ── Buttons ──────────────────────────────────────────────────── */}
      <Row title="Buttons" note="Square corners, no shadow, no gradient. The primary button fills from the bottom on hover — the one flourish in the system, and it comes from letterpress.">
        <div className="grid gap-6">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Primary <Arrow /></Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="oxide">Oxide</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button disabled>Disabled</Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm">Small</Button>
            <Button size="md">Medium</Button>
            <Button size="lg">Large</Button>
            <ButtonLink href="/book">As a link <Arrow /></ButtonLink>
          </div>
        </div>
      </Row>

      {/* ── Status ───────────────────────────────────────────────────── */}
      <Row title="Status" note="Tone is meaning, never decoration. Positive is money in or a system up; oxide is our accent and marks the thing to look at.">
        <div className="grid gap-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge>Neutral</Badge>
            <Badge tone="positive">Paid</Badge>
            <Badge tone="caution">Awaiting DNS</Badge>
            <Badge tone="critical">Overdue</Badge>
            <Badge tone="oxide">Preview</Badge>
            <Badge tone="moss">Scheduled</Badge>
            <Badge tone="brass">Renewal</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-[0.875rem]">
            <span className="inline-flex items-center gap-2"><StatusDot tone="positive" live /> Operational</span>
            <span className="inline-flex items-center gap-2"><StatusDot tone="caution" /> Degraded</span>
            <span className="inline-flex items-center gap-2"><StatusDot tone="critical" /> Down</span>
            <span className="inline-flex items-center gap-2"><StatusDot /> Unknown</span>
          </div>
          <Progress value={62} label="Project progress" />
        </div>
      </Row>

      {/* ── Data ─────────────────────────────────────────────────────── */}
      <Row title="Tables & detail lists" note="Dense, hairline-ruled, tabular figures throughout so columns of money actually align.">
        <div className="grid gap-10">
          <DataTable>
            <thead>
              <tr>
                <Th>Reference</Th>
                <Th>Description</Th>
                <Th align="right">Amount</Th>
                <Th align="right">Status</Th>
              </tr>
            </thead>
            <tbody>
              {[
                ["INV-2026-4K2P9", "Website design and build", "£14,200.00", "PAID"],
                ["INV-2026-7QW3M", "Business hosting — annual", "£480.00", "SENT"],
                ["INV-2026-2XR8T", "New page — design and build", "£450.00", "OVERDUE"],
              ].map(([ref, desc, amount, status]) => (
                <tr key={ref}>
                  <Td mono className="text-faint">{ref}</Td>
                  <Td>{desc}</Td>
                  <Td align="right" mono>{amount}</Td>
                  <Td align="right">
                    <Badge tone={status === "PAID" ? "positive" : status === "OVERDUE" ? "critical" : "caution"}>
                      {status}
                    </Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </DataTable>

          <DetailList
            items={[
              { label: "Order", value: <span className="tnum">HLD-4F82A1</span> },
              { label: "Stage", value: <Badge tone="oxide">Your preview</Badge> },
              { label: "Payable now", value: <span className="text-positive">£0.00</span> },
            ]}
          />
        </div>
      </Row>

      {/* ── Charts ───────────────────────────────────────────────────── */}
      <Row title="Charts" note="Hand-drawn SVG rather than a charting library — no house style to fight, no 120KB, and they inherit the design tokens.">
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <p className="label pb-4">Line</p>
            <LineChart data={sample} height={160} />
          </div>
          <div>
            <p className="label pb-4">Bar</p>
            <BarChart data={sample} height={160} />
          </div>
          <div className="flex items-end gap-10">
            <Ring value={68} label="Conversion" caption="Preview → signed" />
            <div>
              <p className="label pb-3">Sparkline</p>
              <Sparkline values={[3, 7, 5, 9, 8, 14, 12, 18]} />
            </div>
          </div>
          <div>
            <p className="label pb-4">Stacked</p>
            <StackedBar
              segments={[
                { label: "Projects", value: 62, tone: "oxide" },
                { label: "Hosting", value: 24, tone: "moss" },
                { label: "Changes", value: 14, tone: "brass" },
              ]}
            />
          </div>
        </div>
      </Row>

      {/* ── States ───────────────────────────────────────────────────── */}
      <Row title="States" note="Loading, empty and error are designed, not afterthoughts — a new studio's console is mostly empty states, so they had better be good.">
        <div className="grid gap-8">
          <div>
            <p className="label pb-4">Loading</p>
            <div className="grid gap-3">
              <Skeleton className="h-3 w-1/3" />
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
          <div>
            <p className="label pb-4">Empty</p>
            <EmptyState
              title="Nothing booked"
              body="There's no appointment in the diary. If you're waiting on us, we'll be in touch."
              action={<Button size="sm" variant="secondary">Send a message</Button>}
            />
          </div>
          <div>
            <p className="label pb-4">Error</p>
            <ErrorState body="We couldn't load your availability. It's us, not you — try again in a moment." />
          </div>
        </div>
      </Row>

      {/* ── Motion ───────────────────────────────────────────────────── */}
      <Row title="Motion" note="Measured, never bouncy. Everything obeys prefers-reduced-motion — the whole system collapses to instant with no layout change.">
        <div className="grid gap-4">
          <DetailList
            items={[
              { label: "Entrance", value: "900ms · ease-out-expo · translateY(18px) → 0" },
              { label: "Hover", value: "250–450ms · ease-crisp" },
              { label: "Wipe / clip", value: "700ms · ease-in-out-quint" },
              { label: "Stagger", value: "60–110ms between siblings" },
              { label: "Reduced motion", value: "All durations → 0.001ms, no transforms" },
            ]}
          />
        </div>
      </Row>

      {/* ── Accessibility ────────────────────────────────────────────── */}
      <Row title="Accessibility" note="Targets WCAG 2.2 AA. Not a badge — a set of rules the components enforce so a page cannot easily be built wrong.">
        <div className="grid gap-4">
          <DetailList
            items={[
              { label: "Contrast", value: "Body text ≥ 4.5:1, large text ≥ 3:1, in both themes" },
              { label: "Focus", value: "2px oxide outline at 3px offset — never removed, only restyled" },
              { label: "Targets", value: "Minimum 44×44px on touch" },
              { label: "Forms", value: "Every control labelled; errors linked by aria-describedby and announced" },
              { label: "Structure", value: "One h1 per page, landmarks throughout, skip link on every route" },
              { label: "Keyboard", value: "Full traversal; menus and dialogs trap and restore focus" },
              { label: "Motion", value: "prefers-reduced-motion honoured globally" },
            ]}
          />
        </div>
      </Row>

      <Panel tone="sunken" className="mt-12 border-l-2 border-l-oxide p-6">
        <p className="label pb-2 text-oxide">Editorial rule</p>
        <p className="max-w-[76ch] text-[0.9375rem] leading-relaxed text-soft pretty">
          {BRAND.name} publishes no statistic it cannot substantiate. Figures shown in this
          reference are illustrative sample data for the components, and are labelled as such
          wherever they could be mistaken for a claim about the business.
        </p>
      </Panel>
    </div>
  );
}
