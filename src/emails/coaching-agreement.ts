import { esc, type AgreementData } from "../coaching-document";
import { COACHING_TERMS } from "../coaching-terms";

// Sent right after the customer agrees to the services at /career-coaching/
// enrol. Gives the payment reference; bank details are deliberately NOT here.
export function coachingAgreementEmail(d: AgreementData, siteUrl: string): { subject: string; html: string } {
  const first = d.name.trim().split(/\s+/)[0] || "there";
  return {
    subject: "Your Career Coaching agreement and payment reference",
    html: `<div style="font-family:Arial,Helvetica,sans-serif;color:#1b2540;max-width:560px;line-height:1.5;">
  <p>Hello ${esc(first)},</p>
  <p>Thank you for agreeing to the Career Coaching services (terms ${esc(COACHING_TERMS.version)}). Keep this email: it is your record of what we agreed.</p>
  <p style="background:#f6f1e4;border:1px dashed #c9a24b;padding:12px 16px;border-radius:10px;">Your payment reference: <strong style="font-size:18px;">${esc(d.reference)}</strong><br>
  <span style="font-size:13px;color:#5b6475;">Please use this as your payment reference when you pay, so we can match your payment to you.</span></p>
  <p>Your coaching starts once we have received your payment <strong>and</strong> you have confirmed you want it to start. We will email you a short confirmation step when your payment arrives.</p>
  <p><a href="${esc(siteUrl)}/career-coaching/enrol" style="display:inline-block;background:#0f2a5c;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px;">View payment options</a></p>
  <hr style="border:none;border-top:1px solid #e5e0d3;margin:22px 0;">
  ${COACHING_TERMS.refundTerms.map((t) => `<p style="font-size:13px;color:#5b6475;margin:6px 0;">${esc(t)}</p>`).join("")}
</div>`,
  };
}
