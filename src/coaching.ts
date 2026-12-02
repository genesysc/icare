import { Hono } from "hono";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { requireAuth } from "./middleware";
import { sendTransactionalEmail } from "./email";
import { verifyStripeSignature } from "./stripe-signature";
import { COACHING_TERMS, COACHING_TERMS_VERSION } from "./coaching-terms";
import { renderAgreementDocument } from "./coaching-document";
import { coachingAgreementEmail } from "./emails/coaching-agreement";
import { coachingConfirmRequestEmail } from "./emails/coaching-confirm-request";
import {
  SITE_URL, alertFounder, confirmUrl, one, payUrl, sendFinalDocument, toAgreement,
  type CoachingRow,
} from "./coaching-core";

// Career Coaching agreement API, mounted at /coaching (spec: docs/superpowers/
// specs/2026-12-02-coaching-agreement-design.md). Customer routes run as the
// signed-in account; the Stripe webhook and token routes are anonymous and
// gated by a signature / an unguessable token respectively, and every database
// call is a migration-0069 function (no service key).

type Bindings = {
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  NEWS_INGEST_SECRET?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  SENDER_API_KEY?: string;
  SENDER_FROM_EMAIL?: string;
  SENDER_FROM_NAME?: string;
};
type Variables = { supabase: SupabaseClient; userId: string; user: User };

const coaching = new Hono<{ Bindings: Bindings; Variables: Variables }>();

const anon = (env: Bindings, bearer?: string) =>
  createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, bearer ? { global: { headers: { Authorization: bearer } } } : undefined);

const clientIp = (c: { req: { header: (n: string) => string | undefined } }) =>
  c.req.header("CF-Connecting-IP") || c.req.header("X-Forwarded-For")?.split(",")[0].trim() || "";

coaching.get("/terms", (c) => c.json(COACHING_TERMS));

coaching.post("/enrol", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (body?.accept !== true) return c.json({ error: "You must agree to the services and refund terms." }, 400);

  const { data, error } = await c.get("supabase").rpc("coaching_enroll", {
    p_terms_version: COACHING_TERMS_VERSION,
    p_ip: clientIp(c),
    p_ua: (c.req.header("User-Agent") || "").slice(0, 300),
  });
  const r = one<CoachingRow>(data);
  if (error || !r) return c.json({ error: error?.message || "Could not record your agreement." }, 500);

  if (r.outcome === "created" || r.outcome === "accepted_existing") {
    const { subject, html } = coachingAgreementEmail(toAgreement(r), SITE_URL);
    await sendTransactionalEmail(c.env, r.email as string, subject, html).catch(() => undefined);
  }
  return c.json({
    enrolment: {
      reference: r.reference,
      terms_version: r.terms_version,
      accepted_at: r.accepted_at,
      status: r.paid_at ? "paid" : "enrolled",
    },
    pay: { stripe_url: payUrl(r.enrolment_id as string, r.email as string, !!c.env.STRIPE_WEBHOOK_SECRET), reference: r.reference },
  });
});

coaching.get("/me", requireAuth, async (c) => {
  const { data, error } = await c.get("supabase").rpc("coaching_my_enrolments");
  if (error) return c.json({ error: error.message }, 500);
  const rows = (Array.isArray(data) ? data : []) as CoachingRow[];
  return c.json({
    enrolments: rows.map((r) => ({
      reference: r.reference,
      terms_version: r.terms_version,
      accepted_at: r.accepted_at,
      paid_at: r.paid_at,
      consent_at: r.consent_at,
      pay_stripe_url: r.paid_at ? null : payUrl(r.enrolment_id as string, r.email as string, !!c.env.STRIPE_WEBHOOK_SECRET),
    })),
  });
});

// The signed-in customer's own final agreement (latest enrolment that is both
// paid and confirmed), rendered server-side with every value escaped.
coaching.get("/agreement", requireAuth, async (c) => {
  const { data, error } = await c.get("supabase").rpc("coaching_my_enrolments");
  if (error) return c.json({ error: error.message }, 500);
  const done = ((Array.isArray(data) ? data : []) as CoachingRow[]).find((r) => r.paid_at && r.consent_at);
  if (!done) return c.json({ error: "No completed agreement yet" }, 404);
  return c.json({ html: renderAgreementDocument(toAgreement(done)), reference: done.reference });
});

coaching.get("/consent/:token", async (c) => {
  const { data, error } = await anon(c.env, c.req.header("Authorization")).rpc("coaching_consent_lookup", { p_token: c.req.param("token") });
  const r = one<{ state: string; needs_acceptance: boolean; reference: string | null; full_name: string | null }>(data);
  if (error || !r || r.state === "not_found") return c.json({ error: "Not found" }, 404);
  return c.json({
    state: r.state,
    needs_acceptance: r.needs_acceptance,
    reference: r.reference,
    first_name: (r.full_name || "").trim().split(/\s+/)[0] || "",
  });
});

coaching.post("/consent/:token", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const supabase = anon(c.env, c.req.header("Authorization"));
  const { data, error } = await supabase.rpc("coaching_confirm_consent", {
    p_token: c.req.param("token"),
    p_ip: clientIp(c),
    p_accept: body?.accept === true,
    p_start: body?.start_now === true,
  });
  const r = one<CoachingRow>(data);
  if (error || !r) return c.json({ error: "Not found" }, 404);
  switch (r.outcome) {
    case "confirmed": {
      const secret = c.env.NEWS_INGEST_SECRET;
      // Secret-gated functions are granted to anon only: never reuse the customer's signed-in client.
      if (secret) await sendFinalDocument(c.env, anon(c.env), secret, r.enrolment_id as string);
      return c.json({ state: "done" });
    }
    case "already":
      return c.json({ state: "done" });
    case "not_paid":
      return c.json({ error: "We have not recorded your payment yet." }, 409);
    case "wrong_account":
      return c.json({ error: "Please sign in with the account this agreement was set up for." }, 403);
    case "incomplete":
      return c.json({ error: "Please tick every box to continue." }, 400);
    default:
      return c.json({ error: "Not found" }, 404);
  }
});

coaching.post("/stripe-webhook", async (c) => {
  const whSecret = c.env.STRIPE_WEBHOOK_SECRET;
  const secret = c.env.NEWS_INGEST_SECRET;
  if (!whSecret || !secret) return c.json({ error: "not configured" }, 503);

  const raw = await c.req.text();
  if (!(await verifyStripeSignature(raw, c.req.header("stripe-signature"), whSecret))) {
    return c.json({ error: "bad signature" }, 400);
  }
  let event: { type?: string; data?: { object?: Record<string, any> } };
  try {
    event = JSON.parse(raw);
  } catch {
    return c.json({ error: "bad body" }, 400);
  }
  const s = event.data?.object ?? {};
  // Only completed, paid checkouts. (Async methods would arrive as a separate
  // event type; this Payment Link is card-only.)
  if (event.type !== "checkout.session.completed" || s.payment_status !== "paid") return c.json({ received: true });

  const supabase = anon(c.env);
  const { data, error } = await supabase.rpc("coaching_stripe_paid", {
    p_secret: secret,
    p_session_id: s.id,
    p_client_ref: s.client_reference_id ?? null,
    p_email: s.customer_details?.email ?? null,
    p_amount: s.amount_total,
    p_terms_accepted: s.consent?.terms_of_service === "accepted",
  });
  const r = one<CoachingRow>(data);
  if (error || !r) {
    // 500 so Stripe retries; nothing was recorded.
    console.error("[coaching] stripe_paid failed:", error?.message);
    return c.json({ error: "could not record" }, 500);
  }

  switch (r.outcome) {
    case "paid_consented":
      await sendFinalDocument(c.env, supabase, secret, r.enrolment_id as string);
      break;
    case "paid_awaiting_consent": {
      const { subject, html } = coachingConfirmRequestEmail(toAgreement(r), confirmUrl(r.consent_token as string));
      await sendTransactionalEmail(c.env, r.email as string, subject, html).catch(() => undefined);
      break;
    }
    case "orphan":
      await alertFounder(c.env, "Coaching payment received without an enrolment", [
        `Stripe session ${s.id} for ${r.amount_pennies ?? "?"} pence, email ${r.email ?? "unknown"}, reference ${r.reference ?? "none"}.`,
        "The payer has no matching enrolment (or it was already paid). Contact them and use /admin → Coaching → record payment.",
      ]);
      break;
    case "amount_mismatch":
      await alertFounder(c.env, "Coaching payment amount did not match", [
        `Stripe session ${s.id}, enrolment ${r.reference}, amount ${r.amount_pennies} pence (expected 49900). Not sending the final document: please review.`,
      ]);
      break;
    default:
      break; // duplicate: nothing to do
  }
  return c.json({ received: true });
});

export default coaching;
