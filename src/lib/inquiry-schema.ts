import { z } from "zod";
import { siteConfig } from "@/lib/site-config";

export const guestCounts = [
  "Under 25",
  "25–50",
  "51–100",
  "101–200",
  "200+",
  "Still deciding",
] as const;

// Friendly messages only; the accepted values are unchanged.
const oneOf = <T extends readonly [string, ...string[]]>(values: T, error: string) =>
  z.enum(values, { error });
const optionalOneOf = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .union([z.literal(""), z.enum(values)], { error: "Please choose one of the options." })
    .optional();

export const inquirySchema = z.object({
  name: z.string().trim().min(2, "Please enter your full name.").max(120),
  email: z.string().trim().email("Please enter a valid email address.").max(254),
  phone: z.string().trim().max(40).optional(),
  eventType: z.enum(
    ["Milestone celebration", "Shower or intimate gathering", "Wedding", "Brand or community gathering", "Something else"],
    { error: "Choose the occasion that fits best. “Something else” works too." },
  ),
  eventDate: z.string().trim().max(100),
  venueOrCity: z.string().trim().min(2, "Tell us the city or venue.").max(250),
  guestCount: z.union([z.literal(""), z.enum(guestCounts)], {
    error: "Please choose a guest range, or leave it blank.",
  }),
  servicesOfInterest: oneOf(
    siteConfig.servicesOfInterest,
    "Choose the support you have in mind. “Not sure yet” is perfectly fine.",
  ),
  budget: oneOf(siteConfig.budgetRanges, "Choose a comfortable range, or “Need guidance”."),
  message: z
    .string()
    .trim()
    .min(10, "Share a little more about your vision.")
    .max(4000),
  referral: optionalOneOf(siteConfig.referralSources),
  consent: z.literal(true, {
    error: "Please confirm we can contact you about your inquiry.",
  }),
  // Honeypot — should stay empty. Bots that fill every field will trip this.
  company: z.string().max(200).optional(),
  // Generated once per form visit and reused on retries so a retry can never
  // create a second inquiry or a second email.
  submissionId: z.string().uuid().optional(),
  // Short-lived signed token from GET /api/inquiries/token.
  token: z.string().max(200).optional(),
});

export type InquiryFormValues = z.infer<typeof inquirySchema>;
/** An event inquiry as stored and emailed (no honeypot or transport fields). */
export type EventInquiryDetails = Omit<
  InquiryFormValues,
  "company" | "submissionId" | "token" | "consent"
> & { kind?: "event" };

export const paymentTypes = [
  "Deposit",
  "Remaining balance",
  "Other agreed payment",
] as const;

/** Dollars only, e.g. "250" or "1,250.50". Returns a normalised "1250.50" or null. */
export function normaliseAmount(raw: string) {
  const cleaned = raw.replace(/[$,\s]/g, "");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!(value >= 1 && value <= 100000)) return null;
  return value.toFixed(2);
}

/**
 * A booked client asking for a secure Stripe payment link. No card, bank or
 * account details are ever collected here; Rickya sends the link by email.
 */
export const paymentRequestSchema = z.object({
  kind: z.literal("payment-request"),
  name: z.string().trim().min(2, "Please enter your full name.").max(120),
  email: z.string().trim().email("Please enter a valid email address.").max(254),
  phone: z.string().trim().max(40).optional(),
  eventDate: z.string().trim().min(2, "Please enter your event date.").max(100),
  invoiceRef: z.string().trim().max(80).optional(),
  paymentType: z.enum(paymentTypes, { error: "Please choose what this payment is for." }),
  amount: z
    .string()
    .trim()
    .max(20)
    .transform((v, ctx) => {
      const n = normaliseAmount(v);
      if (!n) {
        ctx.addIssue({ code: "custom", message: "Enter the amount in dollars, between $1 and $100,000." });
        return z.NEVER;
      }
      return n;
    }),
  notes: z.string().trim().max(1000).optional(),
  consent: z.literal(true, {
    error: "Please confirm we can contact you about this payment.",
  }),
  company: z.string().max(200).optional(),
  submissionId: z.string().uuid().optional(),
  token: z.string().max(200).optional(),
});
export type PaymentRequestDetails = Omit<
  z.infer<typeof paymentRequestSchema>,
  "company" | "submissionId" | "token" | "consent"
>;

/** Everything that can be stored in the inquiry inbox. */
export type InquiryDetails = EventInquiryDetails | PaymentRequestDetails;
export const isPaymentRequest = (d: InquiryDetails): d is PaymentRequestDetails =>
  d.kind === "payment-request";

const usd = (amount: string) =>
  "$" + Number(amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** One-line topic for subjects and lists. */
export const topicOf = (d: InquiryDetails) =>
  isPaymentRequest(d) ? `Payment link · ${usd(d.amount)} ${d.paymentType.toLowerCase()}` : d.eventType;

/** Labelled rows for emails and the inbox, in reading order. */
export function detailRows(d: InquiryDetails, includeContact: boolean): [string, string | undefined][] {
  const contact: [string, string | undefined][] = includeContact
    ? [["Name", d.name], ["Email", d.email], ["Phone", d.phone]]
    : [];
  if (isPaymentRequest(d)) {
    const rows: [string, string | undefined][] = [
      ...contact,
      ["Request", "Secure payment link"],
      ["Payment for", d.paymentType],
      ["Amount requested", usd(d.amount)],
      ["Event date", d.eventDate],
      ["Proposal or invoice", d.invoiceRef],
      ["Notes", d.notes],
    ];
    return rows.filter(([, v]) => v);
  }
  const rows: [string, string | undefined][] = [
    ...contact,
    ["Occasion", d.eventType],
    ["Date or season", d.eventDate || "To be discussed"],
    ["Location", d.venueOrCity],
    ["Guests", d.guestCount || "To be discussed"],
    ["Support", d.servicesOfInterest],
    ["Investment range", d.budget],
    ["Vision", d.message],
    ...(includeContact ? ([["Heard about REP via", d.referral]] as [string, string | undefined][]) : []),
  ];
  return rows.filter(([, v]) => v);
}
