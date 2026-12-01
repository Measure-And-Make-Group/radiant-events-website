"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { paymentRequestSchema, paymentTypes } from "@/lib/inquiry-schema";

const newSubmissionId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "00000000-0000-4000-8000-" + Date.now().toString(16).padStart(12, "0");

type Values = {
  name: string;
  email: string;
  phone: string;
  eventDate: string;
  invoiceRef: string;
  paymentType: string;
  amount: string;
  notes: string;
  consent: boolean;
  company: string;
};
const empty: Values = {
  name: "",
  email: "",
  phone: "",
  eventDate: "",
  invoiceRef: "",
  paymentType: "",
  amount: "",
  notes: "",
  consent: false,
  company: "",
};
const optionalKeys = ["phone", "invoiceRef", "notes"] as const;

export default function PaymentRequestForm() {
  const [values, setValues] = useState<Values>(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState("");
  const [confirmationSent, setConfirmationSent] = useState(false);
  // Reused across retries so a retry can never create a second request.
  const submissionId = useRef(newSubmissionId());
  const token = useRef<{ value: string; at: number } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  async function loadToken() {
    try {
      const res = await fetch("/api/inquiries/token", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && data.token) token.current = { value: data.token, at: Date.now() };
    } catch {
      /* the send step reports a retryable error */
    }
  }
  useEffect(() => {
    void loadToken();
  }, []);

  function update(key: keyof Values, value: string | boolean) {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "", form: "" }));
  }

  function payload() {
    const body: Record<string, unknown> = { kind: "payment-request", ...values };
    for (const key of optionalKeys) if (!values[key].trim()) delete body[key];
    return body;
  }

  async function send() {
    if (busy) return;
    const check = paymentRequestSchema.safeParse(payload());
    if (!check.success) {
      const next: Record<string, string> = {};
      for (const issue of check.error.issues) {
        const key = String(issue.path[0]);
        if (!next[key]) next[key] = issue.message;
      }
      setErrors(next);
      const first = Object.keys(next)[0];
      if (first) document.getElementById(first)?.focus();
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      if (!token.current || Date.now() - token.current.at > 5 * 3600_000) {
        await loadToken();
        if (!token.current)
          throw new Error("We couldn't reach the server. Your details are still here; please try again.");
      }
      const response = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload(),
          submissionId: submissionId.current,
          token: token.current.value,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (result.code === "session") await loadToken();
        throw new Error(
          result.error || "We couldn't send your request. Your details are still here; please try again.",
        );
      }
      setConfirmationSent(result.confirmationEmail === "sent");
      setReference(result.reference);
      requestAnimationFrame(() => heading.current?.focus());
    } catch (error) {
      setErrors({ form: error instanceof Error ? error.message : "Please try again in a moment." });
    } finally {
      setBusy(false);
    }
  }

  const error = (key: string) =>
    errors[key] ? (
      <small id={`${key}-error`} className="inquiry-error">
        {errors[key]}
      </small>
    ) : null;

  function field(
    key: keyof Values,
    label: string,
    opts: { type?: string; optional?: boolean; auto?: string; hint?: string; inputMode?: "decimal" } = {},
  ) {
    return (
      <label className="inquiry-field" htmlFor={key}>
        <span>
          {label}
          {opts.optional && <small>Optional</small>}
        </span>
        <input
          id={key}
          name={key}
          type={opts.type ?? "text"}
          inputMode={opts.inputMode}
          value={String(values[key])}
          maxLength={key === "email" ? 254 : 120}
          autoComplete={opts.auto ?? "off"}
          placeholder={opts.hint}
          onChange={(e) => update(key, e.target.value)}
          aria-invalid={!!errors[key]}
          aria-describedby={errors[key] ? `${key}-error` : undefined}
        />
        {error(key)}
      </label>
    );
  }

  if (reference)
    return (
      <div className="inquiry-shell inquiry-success">
        <p className="eyebrow">Request received</p>
        <h2 ref={heading} tabIndex={-1}>
          Your payment link
          <br />
          <em>is on its way.</em>
        </h2>
        <p>
          Rickya will email your secure Stripe payment link for this amount,
          usually the same day. Pay only through that link.
        </p>
        <p className="inquiry-note" role="status">
          {confirmationSent
            ? "A confirmation is on its way to your inbox. If you don't see it, please check your spam folder."
            : "Your request is saved. Our confirmation email is taking longer than usual, so please keep your reference below."}
        </p>
        <p className="inquiry-reference">Your reference: {reference}</p>
      </div>
    );

  return (
    <form
      className="inquiry-shell"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      noValidate
    >
      <div className="inquiry-top">
        <p className="eyebrow">Request your payment link</p>
      </div>
      <div className="inquiry-stage">
        <h2 ref={heading} tabIndex={-1}>
          A few details, then your link.
        </h2>
        <p className="inquiry-intro">
          Use the name and email from your booking so Rickya can match this to
          your proposal. Never enter card or bank details here; you&apos;ll pay
          on Stripe&apos;s secure page.
        </p>
        <div className="inquiry-grid">
          {field("name", "Full name", { auto: "name" })}
          {field("email", "Email", { type: "email", auto: "email" })}
          {field("phone", "Phone", { type: "tel", optional: true, auto: "tel" })}
          {field("eventDate", "Event date", { hint: "e.g. March 14, 2027" })}
          <label className="inquiry-field" htmlFor="paymentType">
            <span>This payment is for</span>
            <select
              id="paymentType"
              value={values.paymentType}
              onChange={(e) => update("paymentType", e.target.value)}
              aria-invalid={!!errors.paymentType}
              aria-describedby={errors.paymentType ? "paymentType-error" : undefined}
            >
              <option value="">Select an option</option>
              {paymentTypes.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            {error("paymentType")}
          </label>
          {field("amount", "Amount requested (USD)", { inputMode: "decimal", hint: "e.g. 250.00" })}
          {field("invoiceRef", "Proposal or invoice number", { optional: true })}
        </div>
        <label className="inquiry-field" htmlFor="notes">
          <span>
            Anything Rickya should know
            <small>Optional</small>
          </span>
          <textarea
            id="notes"
            rows={3}
            maxLength={1000}
            value={values.notes}
            onChange={(e) => update("notes", e.target.value)}
          />
        </label>
        <div className="inquiry-honey" aria-hidden="true">
          <label htmlFor="company">
            Company
            <input
              id="company"
              tabIndex={-1}
              autoComplete="off"
              value={values.company}
              onChange={(e) => update("company", e.target.value)}
            />
          </label>
        </div>
        <label className="inquiry-consent" htmlFor="consent">
          <input
            id="consent"
            type="checkbox"
            checked={values.consent}
            onChange={(e) => update("consent", e.target.checked)}
            aria-invalid={!!errors.consent}
            aria-describedby={errors.consent ? "consent-error" : undefined}
          />
          <span>
            I agree to be contacted about this payment and have read the{" "}
            <Link href="/privacy">privacy policy</Link>.
          </span>
        </label>
        {error("consent")}
        {errors.form && (
          <p className="inquiry-error" role="alert">
            {errors.form}
          </p>
        )}
        <div className="inquiry-actions">
          <span className="inquiry-note">Takes about a minute.</span>
          <button className="btn-primary" type="submit" disabled={busy}>
            {busy ? "Sending…" : "Request my payment link"}
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>
    </form>
  );
}
