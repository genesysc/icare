import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sendTransactionalEmail } from "./email";
import type { AgreementData } from "./coaching-document";
import { coachingFinalEmail } from "./emails/coaching-final";

// Shared by the customer API, the admin routes and the reminder sweep.
// Firewall (HANDOVER §1.1/§1.2): only coaching modules and /admin touch the
// coaching tables, and only via the migration-0069 functions.

export const SITE_URL = "https://icareltd.com";
export const FOUNDER_INBOX = "info@icareltd.com";
// Public Stripe Payment Link already on /career-coaching (not a secret).
export const STRIPE_PAYMENT_LINK = "https://buy.stripe.com/eVq5kEaIwfAZ7i22MZ73G0n";

export type MailEnv = { SENDER_API_KEY?: string; SENDER_FROM_EMAIL?: string; SENDER_FROM_NAME?: string };

// The composite returned by migration 0069's functions (public.coaching_result).
export type CoachingRow = {
  outcome: string;
  enrolment_id: string | null;
  account_id: string | null;
  full_name: string | null;
  email: string | null;
  reference: string | null;
  terms_version: string | null;
  accepted_at: string | null;
  accepted_ip: string | null;
  paid_at: string | null;
  amount_pennies: number | null;
  payment_method: string | null;
  payment_ref: string | null;
  consent_at: string | null;
  consent_source: string | null;
  consent_token: string | null;
  amount_mismatch: boolean | null;
};

// PostgREST returns one object for a composite and an array for setof.
export function one<T>(data: unknown): T | null {
  if (Array.isArray(data)) return (data[0] as T) ?? null;
  return (data as T) ?? null;
}

export function toAgreement(r: CoachingRow): AgreementData {
  return {
    name: r.full_name ?? "",
    email: r.email ?? "",
    reference: r.reference ?? "",
    termsVersion: r.terms_version ?? "",
    acceptedAt: r.accepted_at,
    acceptedIp: r.accepted_ip,
    paidAt: r.paid_at,
    amountPennies: r.amount_pennies,
    paymentMethod: r.payment_method,
    paymentRef: r.payment_ref,
    consentAt: r.consent_at,
    consentSource: r.consent_source,
  };
}

// The card link is only offered once the Stripe webhook is configured
// (STRIPE_WEBHOOK_SECRET): without it a card payment would go unrecorded and
// unconfirmed, which is exactly the dispute this feature exists to prevent.
// Bank transfer (with the payment reference) always works.
export function payUrl(enrolmentId: string, email: string, webhookConfigured: boolean): string | null {
  if (!webhookConfigured) return null;
  return `${STRIPE_PAYMENT_LINK}?client_reference_id=${encodeURIComponent(enrolmentId)}&prefilled_email=${encodeURIComponent(email)}`;
}

export const confirmUrl = (token: string): string => `${SITE_URL}/career-coaching/confirm/${encodeURIComponent(token)}`;

// Claims the final document for ONE enrolment (the database refuses a second
// claim, so replays and double-clicks send nothing), emails it to the customer
// and to the founder inbox, and releases the claim if the customer's email
// failed so the sweep retries.
export async function sendFinalDocument(
  env: MailEnv,
  supabase: SupabaseClient,
  secret: string,
  enrolmentId: string
): Promise<boolean> {
  const { data, error } = await supabase.rpc("coaching_claim_final_for", { p_secret: secret, p_id: enrolmentId });
  if (error) {
    console.error("[coaching] claim_final_for failed:", error.message);
    return false;
  }
  const row = one<CoachingRow>(data);
  if (!row || !row.email) return false;
  return deliverFinal(env, supabase, secret, row);
}

export async function deliverFinal(env: MailEnv, supabase: SupabaseClient, secret: string, row: CoachingRow): Promise<boolean> {
  const { subject, html } = coachingFinalEmail(toAgreement(row));
  const toCustomer = await sendTransactionalEmail(env, row.email as string, subject, html).catch(() => ({ sent: false }));
  if (!toCustomer.sent) {
    await supabase.rpc("coaching_release_final", { p_secret: secret, p_id: row.enrolment_id });
    return false;
  }
  await sendTransactionalEmail(env, FOUNDER_INBOX, `[copy] ${subject}`, html).catch(() => undefined);
  return true;
}

export async function alertFounder(env: MailEnv, subject: string, lines: string[]): Promise<void> {
  const html = `<div style="font-family:Arial,sans-serif">${lines.map((l) => `<p>${l.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] as string)}</p>`).join("")}</div>`;
  await sendTransactionalEmail(env, FOUNDER_INBOX, subject, html).catch(() => undefined);
}

// The consent token never leaves the database through an admin or customer
// call: the Worker fetches it with the shared secret on an ANONYMOUS client
// (no Authorization header), only to put it in the customer's email.
export async function tokenFor(
  env: { SUPABASE_URL: string; SUPABASE_PUBLISHABLE_KEY: string },
  secret: string,
  enrolmentId: string
): Promise<string | null> {
  const anon = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY);
  const { data, error } = await anon.rpc("coaching_token_for", { p_secret: secret, p_id: enrolmentId });
  if (error || typeof data !== "string" || !data) return null;
  return data;
}

export const anonClient = (env: { SUPABASE_URL: string; SUPABASE_PUBLISHABLE_KEY: string }): SupabaseClient =>
  createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY);
