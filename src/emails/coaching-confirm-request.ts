import { esc, penceToGbp, type AgreementData } from "../coaching-document";
import { COACHING_TERMS } from "../coaching-terms";

// Sent when a payment is recorded but the customer has not yet asked for the
// service to start (bank transfer, or Stripe without the checkbox). The
// service must not start until they click through.
export function coachingConfirmRequestEmail(
  d: AgreementData,
  confirmUrl: string,
  isReminder = false
): { subject: string; html: string } {
  const first = d.name.trim().split(/\s+/)[0] || "there";
  const amount = d.amountPennies ? ` of ${penceToGbp(d.amountPennies)}` : "";
  return {
    subject: isReminder
      ? "Reminder: confirm you want your Career Coaching to start"
      : "We have your payment: confirm you want your Career Coaching to start",
    html: `<div style="font-family:Arial,Helvetica,sans-serif;color:#1b2540;max-width:560px;line-height:1.5;">
  <p>Hello ${esc(first)},</p>
  <p>We have recorded your payment${amount} (reference <strong>${esc(d.reference)}</strong>).</p>
  <p>Before we start, please confirm:</p>
  <p style="background:#f6f1e4;padding:12px 16px;border-radius:10px;">${esc(COACHING_TERMS.startConsentText)}</p>
  <p><a href="${esc(confirmUrl)}" style="display:inline-block;background:#330072;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px;">Confirm I want my service to start now</a></p>
  <p style="font-size:12px;color:#5b6475;">Your service does not start until you confirm. This link is personal to you: please do not forward it.</p>
</div>`,
  };
}
