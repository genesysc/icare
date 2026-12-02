import { esc, renderAgreementDocument, type AgreementData } from "../coaching-document";

// The final signed agreement, sent once payment AND consent are both recorded.
export function coachingFinalEmail(d: AgreementData): { subject: string; html: string } {
  const first = d.name.trim().split(/\s+/)[0] || "there";
  return {
    subject: `Your Career Coaching agreement (${d.reference})`,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;color:#1b2540;max-width:640px;">
  <p>Hello ${esc(first)}, your payment and confirmation are recorded. Your coaching can now begin. Keep this email as your copy of the agreement.</p>
  ${renderAgreementDocument(d)}
</div>`,
  };
}
