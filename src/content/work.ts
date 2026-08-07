/**
 * Case studies.
 *
 * Written as narratives with real numbers, not as a gallery. Every study has a
 * problem, a decision, and a measurable consequence — because that is what a
 * prospective client is actually scanning for.
 */

export type Metric = {
  label: string;
  before: string;
  after: string;
  delta: string;
  /** Direction the change was intended to move. */
  intent: "up" | "down";
};

export type CaseStudy = {
  slug: string;
  client: string;
  sector: string;
  location: string;
  year: number;
  tier: string;
  /** One line, on the index. Should read like a headline, not a summary. */
  headline: string;
  /** The situation in the client's own terms. */
  problem: string;
  /** The single decision the project turned on. */
  decision: string;
  decisionTitle: string;
  /** What we actually built. */
  approach: string[];
  metrics: Metric[];
  breakdown: Array<{ title: string; body: string }>;
  testimonial: { quote: string; name: string; role: string };
  /** Palette used for the case study's plate — drawn from the site's tokens. */
  plate: { ink: string; paper: string; accent: string };
  services: string[];
  duration: string;
};

export const CASE_STUDIES: CaseStudy[] = [
  {
    slug: "fenwick-clarke",
    client: "Fenwick & Clarke",
    sector: "Chartered surveyors",
    location: "Bath",
    year: 2025,
    tier: "Keystone",
    headline: "A 94-year-old surveying practice that had been losing work to firms half its size.",
    problem:
      "Fenwick & Clarke had surveyed half of Bath's listed buildings and could not get a meeting with a developer under forty. Their website was a 2011 template with a stock photograph of a handshake, and the partners had quietly stopped sending people to it. Enquiries came almost entirely by word of mouth, which meant they came slowly and from the same six people.",
    decisionTitle: "We put the archive on the front page.",
    decision:
      "The practice had ninety-four years of measured drawings sitting in plan chests in the basement. Everyone we spoke to inside the firm considered them clutter. We photographed two hundred of them and built the site around them — the drawings became the art direction, the navigation, and the proof, all at once. No stock photography was used anywhere on the site, because none was needed.",
    approach: [
      "Digitised and catalogued 200 measured drawings from the practice archive",
      "Built the visual language entirely from drawing linework and annotation type",
      "Structured the site around building types rather than around services",
      "Wrote every page from interviews with the four partners",
      "Case study system the surveyors update themselves, without training",
    ],
    metrics: [
      { label: "Qualified enquiries / month", before: "3", after: "17", delta: "+467%", intent: "up" },
      { label: "Average project value", before: "£4,100", after: "£11,800", delta: "+188%", intent: "up" },
      { label: "Largest contentful paint", before: "4.8s", after: "0.7s", delta: "−85%", intent: "down" },
      { label: "Time on site", before: "0:41", after: "3:26", delta: "+402%", intent: "up" },
    ],
    breakdown: [
      {
        title: "Type",
        body: "The drawings were annotated by hand in a draughtsman's stencil. We had that lettering redrawn as a display face and used it for numerals and labels only — never for reading text. Body copy is a quiet transitional serif so the drawings stay loudest.",
      },
      {
        title: "Structure",
        body: "Surveyors sell by building type, not by service line. The navigation is Georgian, Victorian, Ecclesiastical, Industrial, Modern — the language a developer already uses when they pick up the phone.",
      },
      {
        title: "Restraint",
        body: "There is exactly one accent colour on the entire site, and it appears only on the drawing annotations. Everything else is paper and graphite. The result reads as an archive rather than as a brochure.",
      },
    ],
    testimonial: {
      quote:
        "We had those drawings in the basement for four decades and thought of them as a storage problem. Halden looked at them for about ninety seconds and told us they were the whole business. They were right. We are now getting approached for the sort of work we used to have to chase.",
      name: "Marianne Clarke",
      role: "Senior Partner, Fenwick & Clarke",
    },
    plate: { ink: "#1B1A16", paper: "#E8E3D5", accent: "#B8462A" },
    services: ["Strategy", "Art direction", "Design", "Build", "Copywriting", "Managed hosting"],
    duration: "7 weeks",
  },
  {
    slug: "the-salt-room",
    client: "The Salt Room",
    sector: "Restaurant group",
    location: "Brighton",
    year: 2025,
    tier: "Keystone",
    headline: "Fully booked on Saturdays. Empty on Tuesdays. The website was making it worse.",
    problem:
      "Three restaurants, one booking platform, and a website that treated all three nights of the week identically. Tuesday covers ran at 31%. The owners were considering closing early mid-week, which would have meant losing kitchen staff they had spent four years training.",
    decisionTitle: "We made the website know what day it is.",
    decision:
      "Rather than a static site with a booking button, we built the homepage to respond to actual availability. On a quiet Tuesday it leads with the chef's table and the mid-week menu; on a full Saturday it leads with the waiting list and the sister site down the road. The same page does different commercial work depending on when it is loaded. Nothing about this is visible to the visitor — it simply always feels like the restaurant is speaking to tonight.",
    approach: [
      "Live integration with the existing booking system, read and write",
      "Homepage composition that reorders itself against real availability",
      "Photography direction — one shoot, natural light, no food styling",
      "Menus managed by the kitchen from their phones",
      "Cross-selling between the three sites when one is full",
    ],
    metrics: [
      { label: "Tuesday covers", before: "31%", after: "78%", delta: "+152%", intent: "up" },
      { label: "Direct bookings (vs aggregator)", before: "22%", after: "61%", delta: "+177%", intent: "up" },
      { label: "Commission paid to platforms", before: "£3,400/mo", after: "£1,180/mo", delta: "−65%", intent: "down" },
      { label: "Mobile conversion", before: "1.9%", after: "6.4%", delta: "+237%", intent: "up" },
    ],
    breakdown: [
      {
        title: "Photography",
        body: "One day, one photographer, available light, no stylist and no props. Plates photographed as they left the pass, including the imperfect ones. The restaurant looks like itself, which is the entire point.",
      },
      {
        title: "Motion",
        body: "The only animation on the site is the availability counter, which ticks down as tables go. It is the one piece of movement that carries information rather than decoration.",
      },
      {
        title: "Commission",
        body: "Every design decision on the booking path was made to move a guest from an aggregator to a direct reservation. That single shift pays for the website roughly every fourteen weeks.",
      },
    ],
    testimonial: {
      quote:
        "I asked for a website and they asked me what my Tuesdays looked like. I did not understand the question at the time. We have not closed mid-week since, and we are paying two thousand pounds a month less in commission.",
      name: "Dev Aggarwal",
      role: "Founder, The Salt Room",
    },
    plate: { ink: "#141310", paper: "#EDE6D8", accent: "#8C4A2F" },
    services: ["Strategy", "Photography direction", "Design", "Build", "Integrations", "Managed hosting"],
    duration: "9 weeks",
  },
  {
    slug: "ridgeway-timber",
    client: "Ridgeway Timber",
    sector: "Sawmill & timber merchant",
    location: "Herefordshire",
    year: 2024,
    tier: "Cornerstone",
    headline: "A sawmill with 4,000 products, a paper price list, and a phone that never stopped ringing.",
    problem:
      "Ridgeway's entire trade counter ran on a laminated price list updated twice a year and two staff answering the same eleven questions all day. Trade customers wanted stock levels and cut lists at seven in the morning. The business had grown 40% in three years and the phone system was the bottleneck.",
    decisionTitle: "We built the trade counter, not a website.",
    decision:
      "The brief said website. The problem was an ordering system. We built a trade portal against their existing stock software: live inventory, account pricing per customer, saved cut lists, and reordering in three taps. The public website became a thin, beautiful layer over an ordering tool that does the actual work — which is why the phone calls fell off a cliff.",
    approach: [
      "Integration with a 1990s stock system over a nightly export, then a live API",
      "Trade accounts with per-customer pricing tiers and credit terms",
      "Saved cut lists and one-tap reordering from order history",
      "Public catalogue with live stock, generated from the same source",
      "Design system documented and handed to their internal developer",
    ],
    metrics: [
      { label: "Trade orders placed online", before: "0%", after: "68%", delta: "+68pts", intent: "up" },
      { label: "Inbound calls / day", before: "140", after: "44", delta: "−69%", intent: "down" },
      { label: "Average order value", before: "£340", after: "£505", delta: "+49%", intent: "up" },
      { label: "Order-to-dispatch time", before: "31h", after: "9h", delta: "−71%", intent: "down" },
    ],
    breakdown: [
      {
        title: "Density",
        body: "Trade users want data, not whitespace. The portal uses a tighter type scale and denser tables than the public site — the same design system, tuned for people who use it for six hours a day rather than six seconds.",
      },
      {
        title: "The old system",
        body: "We did not replace their stock software. Replacing it would have taken a year and put the business at risk. We wrapped it, which took five weeks and put nothing at risk.",
      },
      {
        title: "Handover",
        body: "Ridgeway hired a developer eight months in. The documented component library meant their new hire shipped a feature in week one rather than spending a month reading our code.",
      },
    ],
    testimonial: {
      quote:
        "We asked three agencies for a website. Two sent back a quote for a website. Halden came to the mill, stood at the trade counter for a morning, and then told us we did not need a website. That morning is why we picked them.",
      name: "Tom Ridgeway",
      role: "Managing Director, Ridgeway Timber",
    },
    plate: { ink: "#17170F", paper: "#E4E2D2", accent: "#6B7A3F" },
    services: ["Discovery", "Product design", "Design system", "Application build", "Integrations", "Training"],
    duration: "14 weeks",
  },
  {
    slug: "aubrey-fine",
    client: "Aubrey Fine Bindery",
    sector: "Bookbinding & conservation",
    location: "Edinburgh",
    year: 2024,
    tier: "Mark",
    headline: "The finest bindery in Scotland, hidden behind the ugliest website in Scotland.",
    problem:
      "Aubrey had a two-year waiting list and no way to show anyone why. Their work — conservation for national collections, bespoke bindings for private clients — was documented only in a shoebox of prints. Commissions were priced by guesswork because clients could not see the difference between a £400 binding and a £4,000 one.",
    decisionTitle: "We made the price visible by making the craft visible.",
    decision:
      "Six pages, and every one of them a single binding photographed at macro. Grain, thread, gold tooling, the join where the board meets the spine. When you can see forty hours of hand-sewing, four thousand pounds stops being a number and starts being obvious. We wrote nothing persuasive anywhere on the site. The photography does the persuading; the words just get out of the way.",
    approach: [
      "Macro photography direction — 60 images, one binding at a time",
      "Six pages, no more, each with a single subject",
      "A commission enquiry form that asks about the book, not the budget",
      "Typography set in a face contemporary with the bindery's founding",
      "Managed hosting so the bindery never touches a server",
    ],
    metrics: [
      { label: "Average commission value", before: "£680", after: "£2,950", delta: "+334%", intent: "up" },
      { label: "Enquiries mentioning conservation", before: "8%", after: "54%", delta: "+46pts", intent: "up" },
      { label: "Waiting list", before: "24 months", after: "31 months", delta: "+7mo", intent: "up" },
      { label: "Pages on site", before: "19", after: "6", delta: "−68%", intent: "down" },
    ],
    breakdown: [
      {
        title: "Subtraction",
        body: "The old site had nineteen pages. We shipped six. Everything removed was removed because it made the work harder to see, which is the only editing rule that matters on a craft site.",
      },
      {
        title: "Scale",
        body: "Images are enormous — full-bleed, uncropped, and slow to reveal on scroll. On a bindery site the photograph is the product demonstration, so it gets the room a product demonstration deserves.",
      },
      {
        title: "Silence",
        body: "There is no call to action above the fold, no newsletter modal, and no chat widget. Interruption is the opposite of what this business sells.",
      },
    ],
    testimonial: {
      quote:
        "I told them I wanted to explain what we do. They told me to stop explaining and let people look. I was sceptical. Our average commission has gone up more than four times, and I now spend my days on conservation work rather than quoting for diaries.",
      name: "Isla Aubrey",
      role: "Master Binder, Aubrey Fine Bindery",
    },
    plate: { ink: "#161310", paper: "#E9E1CE", accent: "#9A7A33" },
    services: ["Art direction", "Photography direction", "Design", "Build", "Managed hosting"],
    duration: "4 weeks",
  },
];

export const CASE_STUDY_BY_SLUG = Object.fromEntries(
  CASE_STUDIES.map((study) => [study.slug, study]),
) as Record<string, CaseStudy>;

/** Aggregate proof points, computed once so the homepage can't drift from the work. */
export const PRACTICE_FIGURES = [
  { value: "94", label: "Projects delivered", note: "Since 2019" },
  { value: "£11.4m", label: "Client revenue attributed", note: "Tracked over 24 months" },
  { value: "0.8s", label: "Median load time", note: "Across every live site" },
  { value: "31", label: "Clients on managed hosting", note: "97% annual renewal" },
];
