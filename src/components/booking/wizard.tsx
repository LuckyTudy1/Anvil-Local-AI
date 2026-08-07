"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";

import { BookingCalendar } from "@/components/booking/calendar";
import { UploadField, type PendingUpload } from "@/components/booking/upload-field";
import { Arrow, Button } from "@/components/ui/button";
import { Field, Input, OptionCard, Select, Textarea, TogglePill } from "@/components/ui/field";
import { submitBooking, type BookingResult } from "@/app/book/actions";
import { APPOINTMENT_DURATIONS, type DayAvailability } from "@/lib/availability";
import { ADD_ONS, BUDGET_BANDS } from "@/lib/pricing";
import { BUSINESS_TYPES, FEATURE_OPTIONS, PAGE_OPTIONS } from "@/lib/validation";
import { cn } from "@/lib/utils";

/**
 * The brief.
 *
 * Five steps, because thirteen fields on one page reads as a chore and a
 * thirteen-step wizard reads as an interrogation. Each step is one idea:
 * who you are, what you want, what it needs, the practicalities, the time.
 *
 * State is kept in one object and persisted to sessionStorage on every change,
 * so a client who wanders off mid-brief and comes back an hour later doesn't
 * lose twenty minutes of typing.
 */

const STORAGE_KEY = "halden-brief-draft";

type Step = { id: string; label: string; title: string; lede: string };

const STEPS: Step[] = [
  {
    id: "contact",
    label: "You",
    title: "Let's start with who you are.",
    lede: "We'll use this to get in touch and to put your name on the calendar invitation. Nothing else.",
  },
  {
    id: "brief",
    label: "The brief",
    title: "Now tell us about the business.",
    lede: "Write as much or as little as you like — but the more you give us, the more useful the discovery call is. We read every word before we speak to you.",
  },
  {
    id: "scope",
    label: "Scope",
    title: "What does the website need to do?",
    lede: "Rough is fine. Nothing here is binding, and we'll shape the real scope together on the call.",
  },
  {
    id: "practical",
    label: "Practical",
    title: "A few practicalities.",
    lede: "Budget helps us pitch the right thing rather than guess. If you genuinely don't know, say so — it's a common and perfectly good answer.",
  },
  {
    id: "when",
    label: "The call",
    title: "When suits you?",
    lede: "Forty-five minutes, evenings and weekends. Free, with nothing owed afterwards.",
  },
];

type FormState = {
  contactName: string;
  businessName: string;
  email: string;
  phone: string;
  website: string;
  businessType: string;
  whatBusinessDoes: string;
  dreamWebsite: string;
  competitors: string;
  inspirationUrls: string[];
  requiredFeatures: string[];
  pagesRequired: string[];
  addOnsInterestedIn: string[];
  hostingPreference: "SELF_HOSTED" | "MANAGED" | "UNDECIDED";
  budgetBand: string;
  contactPreference: string;
  additionalNotes: string;
  slotStart: string | null;
  timezone: string;
  consent: boolean;
};

const EMPTY: FormState = {
  contactName: "",
  businessName: "",
  email: "",
  phone: "",
  website: "",
  businessType: "",
  whatBusinessDoes: "",
  dreamWebsite: "",
  competitors: "",
  inspirationUrls: ["", ""],
  requiredFeatures: [],
  pagesRequired: [],
  addOnsInterestedIn: [],
  hostingPreference: "UNDECIDED",
  budgetBand: "",
  contactPreference: "EMAIL",
  additionalNotes: "",
  slotStart: null,
  timezone: "Europe/London",
  consent: false,
};

export function BookingWizard({
  days,
  studioTimezone,
}: {
  days: DayAvailability[];
  studioTimezone: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploads, setUploads] = useState<PendingUpload[]>([]);
  const [pending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  // Honeypot. Bots fill every field they find; humans never see this one.
  const [trap, setTrap] = useState("");

  // Restore any draft, and adopt the visitor's real timezone on first load.
  useEffect(() => {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/London";
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<FormState>;
        setForm({ ...EMPTY, timezone: detected, ...parsed, slotStart: null });
        setRestored(true);
        return;
      }
    } catch {
      // A corrupt draft is not worth surfacing — start clean.
    }
    setForm((current) => ({ ...current, timezone: detected }));
  }, []);

  useEffect(() => {
    try {
      const { ...persisted } = form;
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      // Private browsing, quota — draft saving is a convenience, not a feature.
    }
  }, [form]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!current[key as string]) return current;
      const next = { ...current };
      delete next[key as string];
      return next;
    });
  };

  const toggleIn = (key: "requiredFeatures" | "pagesRequired" | "addOnsInterestedIn", value: string) => {
    setForm((current) => {
      const list = current[key];
      return {
        ...current,
        [key]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value],
      };
    });
  };

  /** Client-side gate per step. The server revalidates everything regardless. */
  const validateStep = (index: number) => {
    const next: Record<string, string> = {};
    const require = (key: keyof FormState, message: string, min = 1) => {
      const value = form[key];
      if (typeof value === "string" && value.trim().length < min) next[key] = message;
    };

    if (index === 0) {
      require("contactName", "We need a name to put on the invitation.", 2);
      require("businessName", "What's the business called?");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) next.email = "That email doesn't look right.";
      require("phone", "A number, in case the video call misbehaves.", 6);
      if (!form.businessType) next.businessType = "Pick the closest match.";
    }

    if (index === 1) {
      require("whatBusinessDoes", "A couple of sentences is plenty — but we do need them.", 20);
      require("dreamWebsite", "Tell us what you're picturing, even roughly.", 20);
    }

    if (index === 3) {
      if (!form.budgetBand) next.budgetBand = "Even a rough band helps us pitch this properly.";
    }

    if (index === 4) {
      if (!form.slotStart) next.slotStart = "Choose a time that suits you.";
      if (!form.consent) next.consent = "Please confirm you're happy for us to be in touch.";
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const goNext = () => {
    if (!validateStep(step)) {
      document.getElementById("brief-top")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (step < STEPS.length - 1) {
      setStep(step + 1);
      document.getElementById("brief-top")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      submit();
    }
  };

  const goBack = () => {
    if (step === 0) return;
    setStep(step - 1);
    document.getElementById("brief-top")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const submit = () => {
    setServerError(null);
    startTransition(async () => {
      const result: BookingResult = await submitBooking({
        ...form,
        website: form.website || undefined,
        competitors: form.competitors || undefined,
        additionalNotes: form.additionalNotes || undefined,
        inspirationUrls: form.inspirationUrls.filter((url) => url.trim().length > 0),
        businessType: form.businessType as (typeof BUSINESS_TYPES)[number],
        budgetBand: form.budgetBand as FormState["budgetBand"],
        slotStart: form.slotStart!,
        uploads: uploads.filter((u) => u.status === "done").map((u) => u.descriptor!),
        consent: form.consent as true,
        company_website_hp: trap,
      });

      if (result.ok) {
        try {
          sessionStorage.removeItem(STORAGE_KEY);
        } catch {
          // Nothing to do — the draft will simply expire with the session.
        }
        router.push(`/book/confirmed/${result.orderNumber}`);
        return;
      }

      setErrors(result.fieldErrors ?? {});
      setServerError(result.message);

      // Send the client back to the step that actually has the problem.
      const stepOfField: Record<string, number> = {
        contactName: 0, businessName: 0, email: 0, phone: 0, businessType: 0,
        whatBusinessDoes: 1, dreamWebsite: 1, competitors: 1, inspirationUrls: 1,
        budgetBand: 3, contactPreference: 3,
        slotStart: 4, timezone: 4, consent: 4,
      };
      const firstBad = Object.keys(result.fieldErrors ?? {})
        .map((key) => stepOfField[key])
        .filter((value): value is number => value !== undefined)
        .sort((a, b) => a - b)[0];
      if (firstBad !== undefined) setStep(firstBad);
      document.getElementById("brief-top")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const current = STEPS[step]!;
  const progress = ((step + 1) / STEPS.length) * 100;

  const selectedAddOns = useMemo(
    () => ADD_ONS.filter((addOn) => form.addOnsInterestedIn.includes(addOn.key)),
    [form.addOnsInterestedIn],
  );

  return (
    <div id="brief-top" className="scroll-mt-28">
      {/* Stepper */}
      <div className="border border-line-strong">
        <ol className="flex divide-x divide-line-strong">
          {STEPS.map((item, index) => {
            const done = index < step;
            const active = index === step;
            return (
              <li key={item.id} className="flex-1">
                <button
                  type="button"
                  onClick={() => index < step && setStep(index)}
                  disabled={index > step}
                  className={cn(
                    "flex w-full items-center gap-2.5 px-3 py-3 text-left transition-colors duration-300 lg:px-4",
                    active && "bg-ink text-paper",
                    done && "hover:bg-sunken",
                    index > step && "cursor-default",
                  )}
                >
                  <span
                    className={cn(
                      "grid h-5 w-5 shrink-0 place-items-center font-mono text-[0.5625rem]",
                      active
                        ? "bg-paper text-ink"
                        : done
                          ? "bg-oxide text-white"
                          : "border border-line-strong text-faint",
                    )}
                  >
                    {done ? "✓" : index + 1}
                  </span>
                  <span
                    className={cn(
                      "hidden truncate font-mono text-[0.625rem] uppercase tracking-[0.14em] sm:block",
                      active ? "text-paper" : done ? "text-ink" : "text-faint",
                    )}
                  >
                    {item.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="h-[2px] w-full bg-sunken">
          <div
            className="h-full bg-oxide transition-[width] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {restored && step === 0 ? (
        <p className="mt-4 border-l-2 border-moss bg-moss-wash px-4 py-3 text-[0.8125rem] text-ink">
          We kept what you'd already typed. Pick up where you left off.
        </p>
      ) : null}

      {/* Step head */}
      <div className="pt-12">
        <h2 className="text-title max-w-[18ch]">{current.title}</h2>
        <p className="max-w-[56ch] pt-5 text-lede text-soft pretty">{current.lede}</p>
      </div>

      {serverError ? (
        <p role="alert" className="mt-8 border border-critical/30 bg-critical-wash px-5 py-4 text-[0.875rem] text-critical">
          {serverError}
        </p>
      ) : null}

      {/* Steps */}
      <div className="pt-12">
        {step === 0 ? (
          <div className="grid gap-x-12 gap-y-9 sm:grid-cols-2">
            <Field label="Your full name" required error={errors.contactName}>
              <Input
                value={form.contactName}
                onChange={(e) => set("contactName", e.target.value)}
                autoComplete="name"
                placeholder="Marianne Clarke"
              />
            </Field>
            <Field label="Business name" required error={errors.businessName}>
              <Input
                value={form.businessName}
                onChange={(e) => set("businessName", e.target.value)}
                autoComplete="organization"
                placeholder="Fenwick & Clarke"
              />
            </Field>
            <Field label="Email" required error={errors.email}>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
                autoComplete="email"
                placeholder="you@yourbusiness.co.uk"
              />
            </Field>
            <Field label="Phone" required error={errors.phone} hint="Only used if the video call misbehaves.">
              <Input
                type="tel"
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
                autoComplete="tel"
                placeholder="07700 900000"
              />
            </Field>
            <Field label="Current website" optional error={errors.website}>
              <Input
                value={form.website}
                onChange={(e) => set("website", e.target.value)}
                placeholder="yourbusiness.co.uk"
                inputMode="url"
              />
            </Field>
            <Field label="What kind of business?" required error={errors.businessType}>
              <Select value={form.businessType} onChange={(e) => set("businessType", e.target.value)}>
                <option value="">Choose the closest match…</option>
                {BUSINESS_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </Select>
            </Field>

            {/* Honeypot */}
            <div aria-hidden className="pointer-events-none absolute left-[-9999px] opacity-0">
              <label htmlFor="company_website_hp">Leave this empty</label>
              <input
                id="company_website_hp"
                name="company_website_hp"
                tabIndex={-1}
                autoComplete="off"
                value={trap}
                onChange={(e) => setTrap(e.target.value)}
              />
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="grid gap-9">
            <Field
              label="What does your business actually do?"
              required
              error={errors.whatBusinessDoes}
              hint="In your own words — how you'd explain it to someone at a dinner party, not how you'd write it on a tender."
            >
              <Textarea
                rows={5}
                value={form.whatBusinessDoes}
                onChange={(e) => set("whatBusinessDoes", e.target.value)}
                placeholder="We survey listed buildings across the south west, mostly for developers and private owners…"
              />
            </Field>

            <Field
              label="Describe your dream website"
              required
              error={errors.dreamWebsite}
              hint="What should it feel like? What should it do that your current one doesn't? What would make you genuinely proud to send the link to someone?"
            >
              <Textarea
                rows={5}
                value={form.dreamWebsite}
                onChange={(e) => set("dreamWebsite", e.target.value)}
                placeholder="Something that looks like we've been going for ninety years without looking old-fashioned…"
              />
            </Field>

            <Field
              label="Who do you lose work to?"
              optional
              error={errors.competitors}
              hint="Competitors, or just businesses whose websites you envy. Names or links, whatever you have."
            >
              <Textarea
                rows={3}
                value={form.competitors}
                onChange={(e) => set("competitors", e.target.value)}
                placeholder="Hollis & Grange, and whoever built stonewright.co.uk…"
              />
            </Field>

            <Field
              label="Websites you admire"
              optional
              hint="Any site at all — it doesn't have to be in your industry. Often the most useful references aren't."
            >
              <div className="grid gap-3">
                {form.inspirationUrls.map((url, index) => (
                  <input
                    key={index}
                    value={url}
                    inputMode="url"
                    onChange={(e) => {
                      const next = [...form.inspirationUrls];
                      next[index] = e.target.value;
                      set("inspirationUrls", next);
                    }}
                    placeholder={index === 0 ? "stripe.com" : "another one…"}
                    className="w-full border-0 border-b border-line-strong bg-transparent pb-3 pt-1 text-[1.0625rem] outline-none transition-colors placeholder:text-faint/70 hover:border-ink/50 focus:border-oxide"
                  />
                ))}
                {form.inspirationUrls.length < 6 ? (
                  <button
                    type="button"
                    onClick={() => set("inspirationUrls", [...form.inspirationUrls, ""])}
                    className="self-start pt-1 font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-oxide hover:underline"
                  >
                    + Add another
                  </button>
                ) : null}
              </div>
            </Field>

            <Field
              label="Upload anything that helps"
              optional
              hint="Screenshots, a logo, a brand guide, a photo of a competitor's leaflet you liked. Images, PDFs and documents up to 25MB."
            >
              <UploadField uploads={uploads} onChange={setUploads} />
            </Field>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="grid gap-12">
            <Field label="Pages you think you'll need" optional hint="Tap whatever applies. We'll refine this together — nothing here is fixed.">
              <div className="flex flex-wrap gap-2 pt-1">
                {PAGE_OPTIONS.map((page) => (
                  <TogglePill
                    key={page}
                    label={page}
                    checked={form.pagesRequired.includes(page)}
                    onChange={() => toggleIn("pagesRequired", page)}
                  />
                ))}
              </div>
            </Field>

            <Field label="Features it needs to have" optional hint="Again, rough is fine.">
              <div className="flex flex-wrap gap-2 pt-1">
                {FEATURE_OPTIONS.map((feature) => (
                  <TogglePill
                    key={feature}
                    label={feature}
                    checked={form.requiredFeatures.includes(feature)}
                    onChange={() => toggleIn("requiredFeatures", feature)}
                  />
                ))}
              </div>
            </Field>

            <Field
              label="Once it's built, who hosts it?"
              hint="You can change your mind at any point — including after you've seen the finished site."
            >
              <div className="grid gap-3 pt-1 sm:grid-cols-3">
                <OptionCard
                  name="hosting"
                  value="MANAGED"
                  checked={form.hostingPreference === "MANAGED"}
                  onChange={() => set("hostingPreference", "MANAGED")}
                  title="You host it"
                  description="We host, monitor, back up and patch it. From £240/year, invoiced annually. Minor changes free."
                />
                <OptionCard
                  name="hosting"
                  value="SELF_HOSTED"
                  checked={form.hostingPreference === "SELF_HOSTED"}
                  onChange={() => set("hostingPreference", "SELF_HOSTED")}
                  title="We'll host it ourselves"
                  description="You take the finished site, the code and the documentation, and run it wherever you like."
                />
                <OptionCard
                  name="hosting"
                  value="UNDECIDED"
                  checked={form.hostingPreference === "UNDECIDED"}
                  onChange={() => set("hostingPreference", "UNDECIDED")}
                  title="Not sure yet"
                  description="Completely fine. We'll talk it through on the call and you can decide at the end."
                />
              </div>
            </Field>

            <Field label="Anything else you're interested in?" optional>
              <div className="grid gap-3 pt-1 sm:grid-cols-2">
                {ADD_ONS.filter((addOn) => addOn.key !== "managed-hosting" && addOn.key !== "maintenance").map(
                  (addOn) => (
                    <OptionCard
                      key={addOn.key}
                      type="checkbox"
                      name="addons"
                      value={addOn.key}
                      checked={form.addOnsInterestedIn.includes(addOn.key)}
                      onChange={() => toggleIn("addOnsInterestedIn", addOn.key)}
                      title={addOn.label}
                      description={addOn.description}
                    />
                  ),
                )}
              </div>
            </Field>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="grid gap-12">
            <Field
              label="Rough budget"
              required
              error={errors.budgetBand}
              hint="This isn't a commitment and we won't quote to it. It tells us whether to design you a five-page site or a platform."
            >
              <div className="grid gap-3 pt-1 sm:grid-cols-2 lg:grid-cols-3">
                {BUDGET_BANDS.map((band) => (
                  <OptionCard
                    key={band.value}
                    name="budget"
                    value={band.value}
                    checked={form.budgetBand === band.value}
                    onChange={() => set("budgetBand", band.value)}
                    title={band.label}
                    description={band.note}
                  />
                ))}
              </div>
            </Field>

            <Field label="How would you rather we reach you?" hint="For anything between the calls.">
              <div className="grid gap-3 pt-1 sm:grid-cols-4">
                {[
                  { value: "EMAIL", label: "Email" },
                  { value: "PHONE", label: "Phone" },
                  { value: "VIDEO_CALL", label: "Video call" },
                  { value: "WHATSAPP", label: "WhatsApp" },
                ].map((option) => (
                  <OptionCard
                    key={option.value}
                    name="contact-preference"
                    value={option.value}
                    checked={form.contactPreference === option.value}
                    onChange={() => set("contactPreference", option.value)}
                    title={option.label}
                  />
                ))}
              </div>
            </Field>

            <Field
              label="Anything else we should know?"
              optional
              hint="Deadlines, a rebrand in progress, an internal politics situation, a date you need to be live by. All useful."
            >
              <Textarea
                rows={4}
                value={form.additionalNotes}
                onChange={(e) => set("additionalNotes", e.target.value)}
                placeholder="We're opening a second office in March and would like to be live before then…"
              />
            </Field>

            {selectedAddOns.length ? (
              <p className="border-l-2 border-line-strong pl-4 text-[0.8125rem] leading-relaxed text-faint">
                Noted: {selectedAddOns.map((addOn) => addOn.label).join(", ")}. We'll price these
                separately at the final review, and you're free to drop any of them.
              </p>
            ) : null}
          </div>
        ) : null}

        {step === 4 ? (
          <div className="grid gap-10">
            {errors.slotStart ? (
              <p role="alert" className="text-[0.875rem] text-critical">
                {errors.slotStart}
              </p>
            ) : null}

            <BookingCalendar
              days={days}
              studioTimezone={studioTimezone}
              timezone={form.timezone}
              onTimezoneChange={(tz) => set("timezone", tz)}
              selected={form.slotStart}
              onSelect={(iso) => set("slotStart", iso)}
              durationMinutes={APPOINTMENT_DURATIONS.DISCOVERY}
            />

            <div className="border border-line-strong bg-sunken p-6 lg:p-8">
              <p className="label pb-4 text-oxide">Before you send this</p>
              <ul className="grid gap-3 text-[0.9375rem] leading-relaxed text-soft sm:grid-cols-2">
                {[
                  "The discovery call is free, and so is everything after it until the final review.",
                  "We build your entire website before asking for any money at all.",
                  "You'll see it finished, on a private link, and can walk away owing nothing.",
                  "Payment only ever happens on an invoice we email you — never on this website.",
                ].map((line) => (
                  <li key={line} className="flex gap-3">
                    <span className="mt-[10px] h-px w-3 shrink-0 bg-oxide" aria-hidden />
                    {line}
                  </li>
                ))}
              </ul>
            </div>

            <label className="flex cursor-pointer items-start gap-3.5">
              <input
                type="checkbox"
                checked={form.consent}
                onChange={(e) => set("consent", e.target.checked)}
                className="sr-only"
              />
              <span
                aria-hidden
                className={cn(
                  "mt-[3px] grid h-4 w-4 shrink-0 place-items-center border transition-colors",
                  form.consent ? "border-ink bg-ink" : errors.consent ? "border-critical" : "border-line-strong",
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 bg-paper transition-transform",
                    form.consent ? "scale-100" : "scale-0",
                  )}
                />
              </span>
              <span className="text-[0.875rem] leading-relaxed text-soft">
                I'm happy for Halden to contact me about this enquiry. You can ask us to delete
                everything at any time and we will, same day.
                {errors.consent ? (
                  <span className="block pt-1 text-critical">{errors.consent}</span>
                ) : null}
              </span>
            </label>
          </div>
        ) : null}
      </div>

      {/* Controls */}
      <div className="mt-14 flex items-center justify-between gap-6 border-t border-line-strong pt-8">
        <button
          type="button"
          onClick={goBack}
          disabled={step === 0 || pending}
          className="font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-faint transition-colors hover:text-ink disabled:opacity-0"
        >
          ← Back
        </button>

        <div className="flex items-center gap-5">
          <span className="label hidden sm:block">
            Step {step + 1} of {STEPS.length}
          </span>
          <Button onClick={goNext} size="lg" disabled={pending}>
            {pending ? "Sending…" : step === STEPS.length - 1 ? "Send brief & book call" : "Continue"}
            {!pending ? <Arrow /> : null}
          </Button>
        </div>
      </div>
    </div>
  );
}
