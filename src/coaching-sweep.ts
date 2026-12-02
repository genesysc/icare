import { createClient } from "@supabase/supabase-js";
import { sendTransactionalEmail } from "./email";
import { coachingConfirmRequestEmail } from "./emails/coaching-confirm-request";
import { coachingAgreeAndStartEmail } from "./emails/coaching-agree-and-start";
import { deliverFinal, one, toAgreement, type CoachingRow, type MailEnv } from "./coaching-core";

// Rides the existing 2-hourly cron (news-ingest.ts), like the live-in alerts.
// Secret-gated database functions, no service key. Two jobs:
//  1. Reminders (after 3 days) to customers whose payment is recorded but who
//     have not yet confirmed they want the service to start. Service must not
//     start until they do.
//  2. Safety net: final agreement documents that were never emailed because a
//     send failed earlier (the claim was released so they come back here).

type Bindings = MailEnv & { SUPABASE_URL: string; SUPABASE_PUBLISHABLE_KEY: string };

const asRows = (data: unknown): CoachingRow[] => (Array.isArray(data) ? (data as CoachingRow[]) : one<CoachingRow>(data) ? [one<CoachingRow>(data) as CoachingRow] : []);

export async function flushCoaching(env: Bindings, secret: string, siteUrl: string): Promise<{ reminders: number; finals: number }> {
  const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY);
  let reminders = 0;
  let finals = 0;

  const rem = await supabase.rpc("coaching_claim_reminders", { p_secret: secret });
  if (rem.error) {
    console.error("[coaching] claim_reminders failed:", rem.error.message);
  } else {
    for (const r of asRows(rem.data)) {
      if (!r.email || !r.consent_token) continue;
      const url = `${siteUrl}/career-coaching/confirm/${encodeURIComponent(r.consent_token)}`;
      const a = toAgreement(r);
      // A paid-outside customer who never agreed needs the fuller wording.
      const { subject, html } = r.accepted_at ? coachingConfirmRequestEmail(a, url, true) : coachingAgreeAndStartEmail(a, url);
      const res = await sendTransactionalEmail(env, r.email, r.accepted_at ? subject : `Reminder: ${subject}`, html).catch(() => ({ sent: false }));
      if (res.sent) reminders++;
    }
  }

  const fin = await supabase.rpc("coaching_claim_final", { p_secret: secret });
  if (fin.error) {
    console.error("[coaching] claim_final failed:", fin.error.message);
  } else {
    for (const r of asRows(fin.data)) {
      if (!r.email) continue;
      if (await deliverFinal(env, supabase, secret, r)) finals++;
    }
  }
  return { reminders, finals };
}
