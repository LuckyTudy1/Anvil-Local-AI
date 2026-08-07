import type { Metadata } from "next";

import { BRAND, displayLegalName } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Halden collects, why, and how to have it deleted.",
};

/**
 * Privacy notice.
 *
 * Written to describe what this codebase actually does — every claim here is
 * checkable against the schema and the server actions. Have a solicitor review
 * it before launch; it is a starting point, not legal advice.
 */
export default function PrivacyPage() {
  return (
    <div className="frame-narrow band pt-[120px]">
      <p className="label flex items-center gap-3 pb-6">
        <span className="inline-block h-px w-8 bg-oxide" />
        Legal
      </p>
      <h1 className="text-display">Privacy</h1>
      <p className="max-w-[60ch] pt-8 text-lede text-soft pretty">
        This describes exactly what {BRAND.name} stores, why, and how to get rid of it. It is
        deliberately short, because we collect very little.
      </p>

      <div className="prose-halden max-w-[68ch] pt-14">
        {[
          {
            h: "What we collect",
            p: [
              "When you submit the booking form: your name, business name, email address, phone number, current website if you have one, and everything you write in the brief. If you upload files, we store those too.",
              "When you use the client portal: the messages you send us, files you upload, and a record of appointments you book, move or cancel.",
              "Server logs, which include IP addresses, are kept briefly for security and rate-limiting.",
            ],
          },
          {
            h: "What we don't collect",
            p: [
              "Card or bank details. There is no payment page anywhere on this website and no part of this platform is capable of taking a payment. Invoices are raised in a separate accounting system and paid there.",
              "Third-party advertising or tracking cookies. The only cookie we set is the one that keeps you signed in to your portal, and a small preference for your light or dark theme.",
            ],
          },
          {
            h: "Why we hold it",
            p: [
              "To do the work you asked us to do, and to keep a record of it. That is the entire legal basis — performance of a contract, or steps taken at your request before entering one.",
              "We do not sell data, share it with advertisers, or use it to train anything.",
            ],
          },
          {
            h: "Who else sees it",
            p: [
              "Our email provider, in order to send you the emails you would expect. Our hosting provider, which runs the servers. Google Calendar and Google Drive, if those integrations are enabled, so appointments appear in the studio diary and uploads reach the studio's Drive.",
              "That is the complete list. Each is a processor acting on our instructions.",
            ],
          },
          {
            h: "How long we keep it",
            p: [
              "Enquiries that don't become projects: two years, then deleted.",
              "Client records: seven years after the last invoice, because HMRC requires it.",
              "Sign-in codes: fifteen minutes. Server logs: thirty days.",
            ],
          },
          {
            h: "Your rights",
            p: [
              "You can ask for a copy of everything we hold on you, ask us to correct it, or ask us to delete it. Email us and we will do it the same working day where we can, and always within the statutory month.",
              "If we have got something wrong you can complain to the Information Commissioner's Office at ico.org.uk.",
            ],
          },
        ].map((section) => (
          <section key={section.h} className="border-t border-line pt-8 pb-10">
            <h2 className="font-display text-heading pb-4">{section.h}</h2>
            {section.p.map((paragraph) => (
              <p key={paragraph} className="pb-4 text-[0.9375rem] leading-[1.75] text-soft pretty">
                {paragraph}
              </p>
            ))}
          </section>
        ))}

        <section className="border-t border-line pt-8">
          <h2 className="font-display text-heading pb-4">Contact</h2>
          <p className="text-[0.9375rem] leading-[1.75] text-soft">
            <a href={`mailto:${BRAND.email}`} className="link-wipe text-oxide">
              {BRAND.email}
            </a>
            {" — "}
            {displayLegalName()} is the data controller.
          </p>
        </section>
      </div>
    </div>
  );
}
