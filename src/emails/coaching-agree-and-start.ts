import { esc, penceToGbp, type AgreementData } from "../coaching-document";

// Sent when the founder records a payment received outside the normal flow.
// The customer has not yet agreed to anything: they must sign in to their iCare
// account and agree to the services AND ask for the service to start.
export function coachingAgreeAndStartEmail(d: AgreementData, confirmUrl: string): { subject: string; html: string } {
  const first = d.name.trim().split(/\s+/)[0] || "there";
  const amount = d.amountPennies ? ` of ${penceToGbp(d.amountPennies)}` : "";
  return {
    subject: "We have your payment: agree to your Career Coaching terms to begin",
    html: `<div style="font-family:Arial,Helvetica,sans-serif;color:#1b2540;max-width:560px;line-height:1.5;">
  <p>Hello ${esc(first)},</p>
  <p>We have recorded your payment${amount} for Career Coaching (reference <strong>${esc(d.reference)}</strong>).</p>
  <p>Before we can start, please sign in to your iCare account and use the button below to agree to the services and refund terms, and to tell us you want the service to start now.</p>
  <p><a href="${esc(confirmUrl)}" style="display:inline-block;background:#0f2a5c;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px;">Sign in and agree to the services</a></p>
  <p style="font-size:12px;color:#5b6475;">Your service does not start until you have done this. If you do not have an iCare account yet, create one with this email address first. This link is personal to you: please do not forward it.</p>
</div>`,
  };
}
