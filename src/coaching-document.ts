import { COACHING_TERMS, renderTermsHtml } from "./coaching-terms";

// The signed Career Coaching Agreement as an HTML document (emailed and
// shown on /career-coaching/agreement; print-to-PDF from the browser).
// Every dynamic value is escaped: names and references are customer-supplied.

export type AgreementData = {
  name: string;
  email: string;
  reference: string;
  termsVersion: string;
  acceptedAt?: string | null;
  acceptedIp?: string | null;
  paidAt?: string | null;
  amountPennies?: number | null;
  paymentMethod?: string | null;
  paymentRef?: string | null;
  consentAt?: string | null;
  consentSource?: "stripe_checkbox" | "email_confirmation" | string | null;
};

export const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export const penceToGbp = (n: number): string => `£${(n / 100).toFixed(2)}`;

export const ukDateTime = (iso: string): string =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "long", timeStyle: "short" }) + " (UK time)";

const METHODS: Record<string, string> = {
  stripe: "Card (Stripe)",
  bank_transfer: "Bank transfer",
  cash: "Cash",
  paypal: "PayPal",
  other: "Other",
};

export const consentSourceLabel = (s?: string | null): string =>
  s === "stripe_checkbox"
    ? "ticked at payment (Stripe)"
    : s === "email_confirmation"
      ? "confirmed by email link"
      : "pending";

export function renderAgreementDocument(d: AgreementData): string {
  const row = (k: string, v: string) =>
    `<tr><td style="padding:6px 12px 6px 0;color:#5b6475;vertical-align:top;white-space:nowrap;">${k}</td><td style="padding:6px 0;">${v}</td></tr>`;
  const pending = `<em>pending</em>`;
  const rows = [
    row("Customer", `${esc(d.name)} (${esc(d.email)})`),
    row("Provider", "iCare, a trading name of Genesys Consultancy Ltd, Bolton, United Kingdom"),
    row("Reference", esc(d.reference)),
    row("Terms version", esc(d.termsVersion)),
    row(
      "Services and refund terms accepted",
      d.acceptedAt ? `${esc(ukDateTime(d.acceptedAt))}${d.acceptedIp ? ` (IP ${esc(d.acceptedIp)})` : ""}` : pending
    ),
    row(
      "Payment",
      d.paidAt && d.amountPennies
        ? `${esc(penceToGbp(d.amountPennies))} on ${esc(ukDateTime(d.paidAt))} · ${esc(METHODS[d.paymentMethod ?? ""] ?? "Other")}${d.paymentRef ? ` · ref ${esc(d.paymentRef)}` : ""}`
        : pending
    ),
    row(
      "Request to start now",
      d.consentAt ? `${esc(ukDateTime(d.consentAt))} · ${esc(consentSourceLabel(d.consentSource))}` : pending
    ),
  ].join("");
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#1b2540;max-width:640px;line-height:1.5;">
  <h2 style="margin:0 0 4px;">Career Coaching Agreement</h2>
  <p style="margin:0 0 16px;color:#5b6475;">Between ${esc(d.name)} and iCare (Genesys Consultancy Ltd)</p>
  <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;width:100%;margin-bottom:18px;">${rows}</table>
  ${renderTermsHtml()}
  ${d.consentAt ? `<p style="margin-top:16px;"><strong>Statement agreed by the customer:</strong> ${esc(COACHING_TERMS.startConsentText)}</p>` : ""}
</div>`;
}
