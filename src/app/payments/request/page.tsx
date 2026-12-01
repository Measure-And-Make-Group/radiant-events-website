import type { Metadata } from "next";
import PageHero from "@/components/sections/PageHero";
import PaymentRequestForm from "@/components/PaymentRequestForm";

export const metadata: Metadata = {
  title: "Request a Payment Link",
  robots: { index: false, follow: true },
};

export default function PaymentRequest() {
  return (
    <div className="rs-contact">
      <PageHero
        eyebrow="For our booked clients"
        title={<>Request your <em>payment link.</em></>}
        subtitle="Tell us the amount from your proposal or invoice, and Rickya will email a secure Stripe link."
      />
      <section className="section-wrap contact-layout contact-section">
        <aside>
          <p className="eyebrow">How it works</p>
          <h2>
            Secure, simple,
            <br />
            <em>matched to your booking.</em>
          </h2>
          <p>
            Share your event date and the amount you&apos;re paying, whether
            it&apos;s your deposit, your remaining balance, or another payment
            agreed in your proposal.
          </p>
          <p>
            Rickya will email your secure Stripe payment link, usually the same
            day. You&apos;ll enter your card details only on Stripe&apos;s page,
            never on this website or by email.
          </p>
          <p>
            Please follow the amount and schedule in your agreed proposal or
            invoice. A payment does not replace your booking agreement.
          </p>
        </aside>
        <PaymentRequestForm />
      </section>
    </div>
  );
}
