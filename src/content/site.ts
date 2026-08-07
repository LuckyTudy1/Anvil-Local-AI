/**
 * Process, principles and FAQs.
 *
 * Editorial rule for this file: nothing here may state a fact about Halden's
 * history, client count, past results or performance. The studio is new, and
 * every such claim would be invented.
 *
 * What is allowed:
 *   · what we offer and how we work (a promise, kept or not)
 *   · what things cost (a price we set)
 *   · policies and commitments (things within our control)
 *
 * What is not:
 *   · "94 projects delivered", "our sites load in 1.1s", "a third of clients…"
 *   · testimonials, unless a real named client has approved the wording
 *   · anything phrased as a track record
 *
 * When you have genuine numbers, add them — and cite where they came from.
 */

export type ProcessStage = {
  index: string;
  name: string;
  duration: string;
  /** What the client experiences. */
  summary: string;
  detail: string;
  /** What they physically receive at the end of the stage. */
  deliverables: string[];
  /** The commercial state at this point — the free-preview model in one line. */
  commercial: string;
};

export const PROCESS: ProcessStage[] = [
  {
    index: "01",
    name: "The brief",
    duration: "10 minutes, yours",
    summary: "You tell us about the business. Not the website — the business.",
    detail:
      "A form that asks proper questions: what you actually sell, who buys it, who you lose work to, and what you wish your website did. It takes about ten minutes and it is the only paperwork in the entire process. We read every word of it before we speak to you.",
    deliverables: ["Your order number", "A held slot in the diary", "A confirmation you can forward to a partner"],
    commercial: "Free. No card, no deposit, no commitment.",
  },
  {
    index: "02",
    name: "Discovery call",
    duration: "45 minutes",
    summary: "We talk it through properly, then go away and think.",
    detail:
      "Forty-five minutes on a call — evenings and weekends, because you are running a business during the day. We go through the brief, push back on a couple of assumptions, and get to the thing underneath the thing you asked for.",
    deliverables: ["A written strategy note", "Sitemap and page-by-page intent", "A clear scope, in plain English"],
    commercial: "Free. Still nothing to pay.",
  },
  {
    index: "03",
    name: "Design & build",
    duration: "3–10 weeks",
    summary: "We disappear and make the whole thing.",
    detail:
      "No slide decks, no wireframes for approval, no design-by-committee. We design in the browser and build the real website — because a flat mockup lies to everybody about what a site actually feels like. You can watch progress in your portal, and you will hear from us when there is something worth showing.",
    deliverables: ["Progress visible in your portal", "Copy drafts for your review", "A real, working website"],
    commercial: "Free. We are building at our own risk, on purpose.",
  },
  {
    index: "04",
    name: "Your preview",
    duration: "45 minutes, plus your own time",
    summary: "You see the finished website. It costs nothing.",
    detail:
      "We walk you through the entire site on a private link, then leave you alone with it for as long as you want. Click everything. Show it to your partner, your accountant, the person whose taste you trust. Then tell us what is wrong.",
    deliverables: ["A private preview link", "A recorded walkthrough", "A written list of your revisions"],
    commercial: "Still free. You have paid nothing and you owe nothing.",
  },
  {
    index: "05",
    name: "Revisions",
    duration: "1–2 weeks",
    summary: "We change what needs changing.",
    detail:
      "Your notes get worked through properly — not deflected, not argued down. If we think something is a mistake we will tell you why, and then we will usually do it anyway, because it is your business and you know your customers better than we do.",
    deliverables: ["Every note addressed, individually", "An updated preview", "A revision log you can check off"],
    commercial: "Still free.",
  },
  {
    index: "06",
    name: "Final review",
    duration: "30 minutes",
    summary: "We agree the price. Then, and only then, we invoice.",
    detail:
      "We go through the finished website and confirm the scope. The price is agreed on this call, out loud, with no surprises — you have seen exactly what you are buying, because it is finished and in front of you. If you decide it is not for you, we shake hands and you owe nothing.",
    deliverables: ["Agreed final scope", "A fixed price, confirmed on the call", "An invoice, sent separately"],
    commercial: "This is the first moment money is discussed. Payment is by invoice, not on this website.",
  },
  {
    index: "07",
    name: "Launch & after",
    duration: "Ongoing",
    summary: "It goes live. We keep looking after it, if you want us to.",
    detail:
      "We launch, hand over everything, and — if you have chosen managed hosting — carry on quietly maintaining it. Small changes stay free for as long as you host with us. Bigger work is quoted before it starts. You can leave whenever you like, with everything.",
    deliverables: ["A live website", "All files, content and access", "Optional hosting and maintenance"],
    commercial: "Hosting is billed once a year, by invoice. Minor changes are free.",
  },
];

export type Principle = { index: string; title: string; body: string };

/** Commitments — things we control and can be held to. Not a track record. */
export const PRINCIPLES: Principle[] = [
  {
    index: "i",
    title: "You see it before you buy it",
    body: "We build the entire website first and show you the finished thing, free. No deposit, no card, no commitment. If it is not right, you walk away having lost nothing but an afternoon. We take that risk deliberately — asking a stranger for thousands of pounds up front, on the strength of a slide deck, is how this industry earned its reputation.",
  },
  {
    index: "ii",
    title: "Four projects at a time, maximum",
    body: "That is the ceiling and it is not going up. It means the person you meet on the discovery call is the person who designs your site and the person who writes its code — not an account manager relaying instructions to a team you never meet. It also means we sometimes have to ask you to wait.",
  },
  {
    index: "iii",
    title: "Nothing is a template",
    body: "No themes, no page builders, no starter kits, no library of layouts we reach for when a deadline gets close. Every site is composed for one business. It is slower and more expensive to work this way, which is exactly why it looks different when it is finished.",
  },
  {
    index: "iv",
    title: "Fast is a design decision",
    body: "Performance is a constraint we apply from the first sketch, not an optimisation pass at the end. Every heavy thing on a page — a font, a script, an image, an animation — has to earn its place, and most do not. We will show you the numbers for your own site before it launches.",
  },
  {
    index: "v",
    title: "We tell you when we think you are wrong",
    body: "You are paying for judgement, not compliance. If we think an idea will cost you customers we will say so on the call, with reasons. Then we will listen to yours, because you know your trade and we know ours, and the good version is usually somewhere between the two.",
  },
  {
    index: "vi",
    title: "You own everything",
    body: "Your domain is registered in your name. Your content is yours. Your code is yours, documented, and exportable. If you leave us we hand it over cleanly and wish you well. Nothing here is designed to make leaving difficult, because nobody should have to buy their own website twice.",
  },
];

/**
 * Testimonials.
 *
 * Empty by design. A quote here must come from a real client who has approved
 * the exact wording. Add entries only when that is true — the homepage and work
 * pages hide the section entirely while this is empty.
 */
export type Testimonial = {
  quote: string;
  name: string;
  role: string;
  company: string;
  /** Which case study this client belongs to, when there is one. */
  slug?: string;
};

export const TESTIMONIALS: Testimonial[] = [];

export type Faq = { question: string; answer: string; category: string };

export const FAQS: Faq[] = [
  {
    category: "Money",
    question: "Do I really pay nothing until the end?",
    answer:
      "Yes, and we mean it literally. There is no deposit, no card on file, and no payment page anywhere on this website. We design and build your entire site, show it to you finished, take your revisions, and only then agree a price. If you decide against it at any point, you owe us nothing and we part on good terms.",
  },
  {
    category: "Money",
    question: "How do I actually pay, then?",
    answer:
      "After the final review we send a professional invoice by email, raised in our accounting system. You pay it by bank transfer or by card through the link on the invoice itself. Payment never happens on this platform — we deliberately do not collect card details anywhere, which also means there is nothing here for anyone to steal.",
  },
  {
    category: "Money",
    question: "What does a website actually cost?",
    answer:
      "Our pricing starts at £4,500 for a focused site and rises with scope; the pricing page breaks down what sits at each level. We cannot give you an exact number until we have had the discovery call, because the price depends on scope and the scope depends on your business. What we can promise is that the figure is agreed out loud, on a call, before any invoice exists.",
  },
  {
    category: "Money",
    question: "Is there a payment plan?",
    answer:
      "Yes. Larger projects can be split across two or three invoices, agreed at the final review. We will never take a payment you have not seen coming and explicitly agreed to.",
  },
  {
    category: "Process",
    question: "Why would you build the whole thing before being paid?",
    answer:
      "Because it removes the only real risk in commissioning a website — that you spend thousands and hate the result. We can work this way because we take on four projects at a time and we read a brief carefully before accepting it. It puts the risk on us, which is where we think it belongs.",
  },
  {
    category: "Process",
    question: "How long does it take?",
    answer:
      "Three to four weeks for a focused site, six to eight for a full identity-led build, and ten to sixteen for platform work. The clock starts after the discovery call. The most common cause of delay is waiting for content from your side, so we usually offer to write it.",
  },
  {
    category: "Process",
    question: "How many revisions do I get?",
    answer:
      "Two rounds on the smallest projects, three on most, and as many as it takes on platform engagements. In practice we would rather get the site right than count rounds — if something is not working yet, arguing about a number is not how we want to spend the afternoon.",
  },
  {
    category: "Process",
    question: "Do I need to have my content ready?",
    answer:
      "No. We will work from whatever you have, interview you for the rest, and write drafts for you to correct. Waiting until your copy is perfect is the single most common reason website projects stall for a year.",
  },
  {
    category: "Hosting",
    question: "Do I have to host with you?",
    answer:
      "Not at all. You can take the finished site and host it wherever you like — we will hand over the code, the content and full documentation, and help your team deploy it. Managed hosting is an option, never a condition.",
  },
  {
    category: "Hosting",
    question: "What does managed hosting include?",
    answer:
      "UK edge hosting, SSL, daily backups, uptime monitoring, security patching, domain and DNS management, and free minor changes for as long as you host with us. It is billed once a year by invoice, from £240, and renews automatically unless you tell us to stop.",
  },
  {
    category: "Hosting",
    question: "Who owns my domain?",
    answer:
      "You do, always. We ask you to buy your own domain in your own name and we connect it to the hosting. We will not register it on your behalf, because domains registered by agencies are how businesses end up held to ransom by a former supplier.",
  },
  {
    category: "Hosting",
    question: "What counts as a free minor change?",
    answer:
      "Text edits, image swaps, new opening hours, a price that has changed, a small layout tweak, a broken link, a bug. We do not count them and we do not bill for them. New pages, new features, redesigned sections and integrations are quoted separately before any work starts — you will always know the number in advance.",
  },
  {
    category: "Practical",
    question: "Can we meet in the evening or at the weekend?",
    answer:
      "That is when we hold every call. Weekdays from 6pm and weekends from 10am, because our clients are running businesses between nine and five. Book whatever suits — the calendar only shows times we are genuinely free.",
  },
  {
    category: "Practical",
    question: "I am not in the UK. Does that matter?",
    answer:
      "No. The booking calendar converts to your timezone automatically, and we will find a time that is civilised at both ends. Everything else happens over email, video and the portal.",
  },
  {
    category: "Practical",
    question: "What if I already have a website I quite like?",
    answer:
      "Then say so on the call and we will tell you honestly whether it is worth rebuilding. If the answer is a few hundred pounds of fixes rather than a new site, that is what we will say — we would rather lose the job than sell you something you do not need.",
  },
  {
    category: "Practical",
    question: "Who will I actually be dealing with?",
    answer:
      "The person on your discovery call designs your website and writes its code. There are no juniors, no account managers and no offshore team. That is the whole reason the studio is capped at four live projects.",
  },
  {
    category: "Practical",
    question: "You're a new studio. Why should I take the risk?",
    answer:
      "You are not taking one — that is the entire point of how we work. You see the finished website, in full, before you spend anything. If it is not good enough you walk away and it has cost you a form and two calls. We are the ones carrying the risk, and we would rather earn a portfolio that way than fake one.",
  },
];

export const FAQ_CATEGORIES = ["Money", "Process", "Hosting", "Practical"] as const;

/** Sectors we build for. A statement of who the studio is aimed at. */
export const SECTORS = [
  "Chartered surveyors",
  "Restaurants",
  "Timber merchants",
  "Bookbinders",
  "Dental practices",
  "Roofing contractors",
  "Architects",
  "Solicitors",
  "Distilleries",
  "Letting agents",
  "Physiotherapists",
  "Furniture makers",
  "Accountants",
  "Landscape gardeners",
];
