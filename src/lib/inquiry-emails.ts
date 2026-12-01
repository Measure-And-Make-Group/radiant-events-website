import { emailConfig, sendEmail } from "@/lib/email";
import {
  appendInquiryEvent,
  applyEvents,
  claimMarker,
  deliveryMarker,
  hasMarker,
} from "@/lib/inquiry-store";
import {
  STATUS_LABELS,
  type InquiryEvent,
  type InquiryRecord,
} from "@/lib/inquiry-types";
import { siteConfig } from "@/lib/site-config";
import { detailRows, isPaymentRequest, topicOf } from "@/lib/inquiry-schema";

const OLIVE = "#59664a";
const INK = "#2b2b26";
const IVORY = "#f8f6ee";

export const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const oneLine = (value: string) => value.replace(/[\r\n]+/g, " ").trim();

function summaryRows(record: InquiryRecord, includeContact: boolean) {
  return detailRows(record.details, includeContact);
}

function shell(title: string, intro: string, body: string, footer: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:${IVORY};color:${INK};font-family:Georgia,'Times New Roman',serif;">
<div style="max-width:620px;margin:0 auto;padding:32px 20px;">
<p style="margin:0 0 24px;font-size:13px;letter-spacing:.18em;text-transform:uppercase;color:${OLIVE};font-family:Arial,Helvetica,sans-serif;">Radiant Events Planning</p>
<h1 style="margin:0 0 16px;font-size:28px;line-height:1.25;font-weight:normal;color:#35412e;">${escapeHtml(title)}</h1>
<p style="margin:0 0 24px;font-size:17px;line-height:1.6;">${intro}</p>
${body}
<p style="margin:32px 0 0;font-size:14px;line-height:1.6;color:#4a4a42;font-family:Arial,Helvetica,sans-serif;">${footer}</p>
</div></body></html>`;
}

function table(rows: [string, string | undefined][]) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;">${rows
    .map(
      ([label, value]) =>
        `<tr><th scope="row" align="left" valign="top" style="padding:10px 12px 10px 0;width:38%;border-top:1px solid #d9d2c3;color:${OLIVE};font-weight:bold;">${escapeHtml(label)}</th><td valign="top" style="padding:10px 0;border-top:1px solid #d9d2c3;white-space:pre-wrap;">${escapeHtml(value!)}</td></tr>`,
    )
    .join("")}</table>`;
}

export function ownerEmail(record: InquiryRecord) {
  const d = record.details;
  const rows = summaryRows(record, true);
  const meta: [string, string][] = [
    ["Reference", record.reference],
    ["Received", new Date(record.receivedAt).toUTCString()],
  ];
  // Rickya replies by phone or text within minutes, so the number leads.
  const phone = d.phone ? oneLine(d.phone) : "";
  const tel = phone.replace(/[^\d+]/g, "");
  const callLine = phone
    ? `Call or text ${oneLine(d.name)}: ${phone}`
    : `No phone number shared. Reply by email to ${oneLine(d.name)}.`;
  const pay = isPaymentRequest(d);
  const text = [
    `${pay ? "Payment link request" : "New inquiry"} ${record.reference}`,
    "",
    callLine,
    "",
    ...[...meta, ...rows].map(([l, v]) => `${l}: ${v}`),
    "",
    pay
      ? "Send the client a secure Stripe payment link for this amount. Status and delivery details are in the private inquiry inbox."
      : "Reply to this email to respond to the client. Status and delivery details are in the private inquiry inbox.",
  ].join("\n");
  const html = shell(
    pay ? "Payment link request" : "New event inquiry",
    `Reference <strong>${escapeHtml(record.reference)}</strong>`,
    (phone && tel
      ? `<p style="margin:0 0 20px;font-size:18px;line-height:1.5;"><a href="tel:${escapeHtml(tel)}" style="display:inline-block;background:#59664a;color:#f8f6ee;padding:12px 20px;text-decoration:none;font-weight:600;">Call or text ${escapeHtml(oneLine(d.name))}: ${escapeHtml(phone)}</a></p>`
      : `<p style="margin:0 0 20px;font-size:16px;">${escapeHtml(callLine)}</p>`) +
      table([...meta, ...rows]),
    `Reply to this email to respond to ${escapeHtml(oneLine(d.name))} directly. Manage this inquiry in the private inbox at ${escapeHtml(siteConfig.url)}/admin/inquiries.`,
  );
  return {
    subject: `${pay ? "Payment link request" : "New inquiry"} ${record.reference}: ${oneLine(d.name)} · ${topicOf(d)}`,
    html,
    text,
  };
}

/** Owner-confirmed 2026-11-08: Rickya usually replies within minutes by phone or text. */
export const responseLine = (hasPhone: boolean) =>
  hasPhone
    ? "Rickya usually reaches out within a few minutes by phone or text."
    : "Rickya usually reaches out within a few minutes. Since no phone number was shared, she'll reply by email.";

function paymentCustomerEmail(record: InquiryRecord) {
  const d = record.details;
  const first = oneLine(d.name).split(" ")[0];
  const rows = summaryRows(record, false);
  const next =
    "Rickya will email your secure Stripe payment link for this amount, usually the same day. Pay only through that link; we will never ask for card or bank details by email, text or on this website.";
  const note =
    "Please follow the amount and schedule in your agreed proposal or invoice. A payment does not replace your booking agreement.";
  const text = [
    `Hello ${first},`,
    "",
    "We have received your payment link request.",
    "",
    `Your reference: ${record.reference}`,
    "",
    "What you shared:",
    ...rows.map(([l, v]) => `- ${l}: ${v}`),
    "",
    "What happens next",
    next,
    "",
    note,
    "",
    "If anything needs correcting, simply reply to this email and mention your reference.",
    "",
    "Radiant Events Planning · Metro Atlanta, Georgia",
  ].join("\n");
  const html = shell(
    `Thank you, ${escapeHtml(first)}.`,
    "We have received your payment link request.",
    `<p style="margin:0 0 20px;font-family:Arial,Helvetica,sans-serif;font-size:15px;">Your reference: <strong>${escapeHtml(record.reference)}</strong></p>
<h2 style="margin:0 0 8px;font-size:20px;font-weight:normal;color:#35412e;">What you shared</h2>
${table(rows)}
<h2 style="margin:28px 0 8px;font-size:20px;font-weight:normal;color:#35412e;">What happens next</h2>
<p style="margin:0 0 12px;font-size:16px;line-height:1.6;">${escapeHtml(next)}</p>
<p style="margin:0;font-size:16px;line-height:1.6;">${escapeHtml(note)}</p>`,
    "If anything needs correcting, simply reply to this email and mention your reference.<br>Radiant Events Planning &middot; Metro Atlanta, Georgia",
  );
  return { subject: `We received your payment link request (${record.reference})`, html, text };
}

export function customerEmail(record: InquiryRecord) {
  if (isPaymentRequest(record.details)) return paymentCustomerEmail(record);
  const d = record.details;
  const first = oneLine(d.name).split(" ")[0];
  const rows = summaryRows(record, false);
  const text = [
    `Hello ${first},`,
    "",
    "Thank you for reaching out to Radiant Events Planning. We have received your inquiry and look forward to learning more about your celebration.",
    "",
    `Your reference: ${record.reference}`,
    "",
    "What you shared:",
    ...rows.map(([l, v]) => `- ${l}: ${v}`),
    "",
    "What happens next",
    `${responseLine(!!d.phone)} If it feels like a fit, you'll talk through availability, scope, and your custom proposal.`,
    "",
    "Please note: sending an inquiry does not reserve your event date. Your date is held once your proposal and booking steps are confirmed.",
    "",
    "If you would like to add anything, simply reply to this email and mention your reference.",
    "",
    "Planning with purpose, serving with grace.",
    "Radiant Events Planning · Metro Atlanta, Georgia",
  ].join("\n");
  const html = shell(
    `Thank you, ${escapeHtml(first)}.`,
    "We have received your inquiry and look forward to learning more about your celebration.",
    `<p style="margin:0 0 20px;font-family:Arial,Helvetica,sans-serif;font-size:15px;">Your reference: <strong>${escapeHtml(record.reference)}</strong></p>
<h2 style="margin:0 0 8px;font-size:20px;font-weight:normal;color:#35412e;">What you shared</h2>
${table(rows)}
<h2 style="margin:28px 0 8px;font-size:20px;font-weight:normal;color:#35412e;">What happens next</h2>
<p style="margin:0 0 12px;font-size:16px;line-height:1.6;">${escapeHtml(responseLine(!!d.phone))} If it feels like a fit, you'll talk through availability, scope, and your custom proposal.</p>
<p style="margin:0;font-size:16px;line-height:1.6;"><strong>Please note:</strong> sending an inquiry does not reserve your event date. Your date is held once your proposal and booking steps are confirmed.</p>`,
    "To add anything, simply reply to this email and mention your reference.<br><em>Planning with purpose, serving with grace.</em><br>Radiant Events Planning &middot; Metro Atlanta, Georgia",
  );
  return { subject: `We received your inquiry (${record.reference})`, html, text };
}

const MAX_ATTEMPTS = 5;

/**
 * Sends whichever of the two transactional emails is not yet accepted by the
 * provider, then records the outcome. Idempotency keys make a repeated call
 * safe: Resend returns the original message instead of sending a second one.
 */
export async function deliverInquiryEmails(
  record: InquiryRecord,
  only?: "owner" | "customer",
): Promise<InquiryRecord> {
  const config = emailConfig();
  if (!record.emails) return record;
  const targets = (["owner", "customer"] as const).filter(
    (kind) => (!only || only === kind) && record.emails[kind].status !== "sent",
  );
  if (!targets.length) return record;

  const acknowledged = new Set<"owner" | "customer">();
  const events: InquiryEvent[] = [];
  await Promise.all(
    targets.map(async (kind) => {
      const marker = deliveryMarker(record.reference, kind);
      // An immutable marker means the provider already accepted this message.
      // If the marker cannot be read, fall through: the idempotency key below
      // still stops Resend from sending a second copy within its 24h window.
      if (await hasMarker(marker).catch(() => false)) {
        acknowledged.add(kind);
        return;
      }
      if (!config) {
        events.push({ type: "email-attempt", kind, ok: false, error: "Email is not configured", at: new Date().toISOString() });
        return;
      }
      const built = kind === "owner" ? ownerEmail(record) : customerEmail(record);
      const result = await sendEmail({
        ...built,
        to: kind === "owner" ? config.ownerTo : record.details.email,
        replyTo: kind === "owner" ? record.details.email : config.replyTo,
        idempotencyKey: `inquiry/${record.reference}/${kind}`,
        tags: [
          { name: "inquiry_ref", value: record.reference },
          { name: "kind", value: kind },
        ],
      });
      const at = new Date().toISOString();
      if (result.ok) {
        // Acknowledge only *after* provider acceptance. A failed marker write
        // is not fatal: the attempt event below also records the success.
        await claimMarker(marker).catch(() =>
          console.error(`Delivery marker not written (${kind})`),
        );
        events.push({ type: "email-attempt", kind, ok: true, messageId: result.id, at });
      } else {
        console.error(`Inquiry email not accepted (${kind}): ${result.error}`);
        events.push({ type: "email-attempt", kind, ok: false, error: result.error, at });
      }
    }),
  );

  const written = await Promise.allSettled(
    events.map((event) => appendInquiryEvent(record.reference, event)),
  );
  if (written.some((w) => w.status === "rejected"))
    console.error(`Inquiry delivery event not recorded (${record.reference})`);
  // Reflect what actually happened, whether or not the event writes landed.
  return applyEvents(record, events, acknowledged);
}

export const needsEmailRetry = (r: InquiryRecord, olderThanMs = 0) =>
  !!r.emails &&
  // Safety cutoff: never automatically resend historical messages beyond
  // the provider's idempotency window. Escalate them for manual review.
  Date.now() - Date.parse(r.receivedAt) < 24 * 60 * 60 * 1000 &&
  (["owner", "customer"] as const).some((k) => {
    const d = r.emails[k];
    return (
      d.status !== "sent" &&
      d.attempts < MAX_ATTEMPTS &&
      Date.now() - Date.parse(d.lastAttemptAt ?? r.receivedAt) >= olderThanMs
    );
  });

export function reminderEmail(records: InquiryRecord[]) {
  const lines = records.map(
    (r) =>
      `${r.reference} · ${oneLine(r.details.name)} · ${topicOf(r.details)} · received ${new Date(r.receivedAt).toUTCString()} · ${STATUS_LABELS[r.status]}`,
  );
  const link = `${siteConfig.url}/admin/inquiries`;
  return {
    subject: `Reminder: ${records.length} inquir${records.length === 1 ? "y" : "ies"} still marked New`,
    text: `These inquiries have been marked New for more than 12 hours:\n\n${lines.join("\n")}\n\nOpen the inbox: ${link}`,
    html: shell(
      "Inquiries awaiting a reply",
      "These inquiries have been marked New for more than 12 hours.",
      `<ul style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;padding-left:20px;">${lines
        .map((l) => `<li>${escapeHtml(l)}</li>`)
        .join("")}</ul>`,
      `Open the inbox: <a href="${escapeHtml(link)}" style="color:${OLIVE};">${escapeHtml(link)}</a>`,
    ),
  };
}
