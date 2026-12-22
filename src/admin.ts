import { Hono } from "hono";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { requireAuth } from "./middleware";
import { adminOnly } from "./sourcing-admin";
import { sendTransactionalEmail } from "./email";
import { jobsAccessApprovedEmail } from "./emails/jobs-access";
import { COACHING_TERMS_VERSION } from "./coaching-terms";
import { coachingAgreeAndStartEmail } from "./emails/coaching-agree-and-start";
import { coachingConfirmRequestEmail } from "./emails/coaching-confirm-request";
import { anonClient, confirmUrl, one, sendFinalDocument, toAgreement, tokenFor, type CoachingRow } from "./coaching-core";

// Admin portal (/admin), phase 1 — migration 0067. Everything runs as the
// signed-in admin with the publishable key: each admin_* database function
// checks is_app_admin() itself, and adminOnly checks it again up front, so a
// non-admin gets 403 at both layers. This portal never exposes candidate
// scores or rankings (HANDOVER non-negotiable #5).

type Bindings = {
  MEDIA: R2Bucket;
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  SENDER_API_KEY?: string;
  SENDER_FROM_EMAIL?: string;
  SENDER_FROM_NAME?: string;
  NEWS_INGEST_SECRET?: string;
};
type Variables = { supabase: SupabaseClient; userId: string; user: User };

const admin = new Hono<{ Bindings: Bindings; Variables: Variables }>();

admin.use("*", requireAuth);
admin.use("*", adminOnly);

const PAGE_SIZE = 50;

admin.get("/overview", async (c) => {
  const { data, error } = await c.get("supabase").rpc("admin_overview");
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ overview: (data as unknown[])?.[0] ?? null });
});

admin.get("/members", async (c) => {
  const q = (c.req.query("q") || "").trim().slice(0, 100);
  const page = Math.max(0, Math.min(500, parseInt(c.req.query("page") || "0", 10) || 0));
  const { data, error } = await c.get("supabase").rpc("admin_members", {
    p_q: q || null,
    p_limit: PAGE_SIZE,
    p_offset: page * PAGE_SIZE,
  });
  if (error) return c.json({ error: error.message }, 500);
  const rows = (data || []) as Array<{ total: number } & Record<string, unknown>>;
  return c.json({
    members: rows.map(({ total: _total, ...m }) => m),
    total: rows.length ? Number(rows[0].total) : 0,
    page,
    page_size: PAGE_SIZE,
  });
});

admin.get("/access", async (c) => {
  const status = c.req.query("status");
  const { data, error } = await c.get("supabase").rpc("admin_access_requests", {
    p_status: status === "requested" || status === "approved" || status === "declined" ? status : null,
  });
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ requests: data || [] });
});

// Approve or decline from the portal. Same behaviour as the emailed link
// (src/jobs-access.ts): the member is emailed only when this press actually
// opened the door, so a double-click can't email twice.
admin.post("/access/:id/decide", async (c) => {
  const id = c.req.param("id");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return c.json({ error: "Not found" }, 404);
  const body = await c.req.json().catch(() => ({}));
  if (typeof body.approve !== "boolean") return c.json({ error: "approve must be true or false" }, 400);

  const { data, error } = await c.get("supabase").rpc("admin_decide_jobs_access", {
    p_candidate_id: id,
    p_approve: body.approve,
  });
  if (error) return c.json({ error: error.message }, 500);
  const row = (data as Array<{ full_name: string; email: string; status: string; changed: boolean }> | null)?.[0];
  if (!row) return c.json({ error: "No access request for that member" }, 404);

  let emailed = false;
  if (row.changed && row.status === "approved" && row.email) {
    const { subject, html } = jobsAccessApprovedEmail(row.full_name, new URL(c.req.url).origin);
    emailed = (await sendTransactionalEmail(c.env, row.email, subject, html)).sent;
  }
  return c.json({ status: row.status, changed: row.changed, emailed });
});

// Give a member jobs-board access even though their profile isn't finished, or
// take it away (migration 0068). Granting emails the member only when it
// actually changed something; the wording differs if they never asked.
admin.post("/members/:id/jobs-access", async (c) => {
  const id = c.req.param("id");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return c.json({ error: "Not found" }, 404);
  const body = await c.req.json().catch(() => ({}));
  if (typeof body.grant !== "boolean") return c.json({ error: "grant must be true or false" }, 400);

  const { data, error } = await c.get("supabase").rpc("admin_set_jobs_access", {
    p_candidate_id: id,
    p_grant: body.grant,
  });
  if (error) {
    if (error.code === "P0002") return c.json({ error: "No such member" }, 404);
    if (error.code === "22023") return c.json({ error: "That account is closed" }, 409);
    return c.json({ error: error.message }, 500);
  }
  const row = (data as Array<{ full_name: string; email: string; status: string; changed: boolean; had_request: boolean; profile_waived: boolean }> | null)?.[0];
  if (!row) return c.json({ error: "This member has no jobs board access to remove" }, 404);

  let emailed = false;
  if (body.grant && row.changed && row.email) {
    const { subject, html } = jobsAccessApprovedEmail(row.full_name, new URL(c.req.url).origin, row.had_request);
    emailed = (await sendTransactionalEmail(c.env, row.email, subject, html)).sent;
  }
  return c.json({ status: row.status, changed: row.changed, emailed, profile_waived: row.profile_waived });
});

admin.get("/applications", async (c) => {
  const { data, error } = await c.get("supabase").rpc("admin_applications", { p_limit: 200 });
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ applications: data || [] });
});

// ---- Career Coaching agreement (migration 0069) ---------------------------
// Admin can record a payment but can NEVER tick agreement or consent for the
// customer: they are emailed a link and must do that themselves.

const UUID = /^[0-9a-f-]{36}$/i;
const COACHING_METHODS = ["bank_transfer", "cash", "paypal", "other"];

function parsePayment(body: any): { ok: true; amount: number; paidOn: string; method: string; ref: string; note: string } | { ok: false; error: string } {
  const amount = body?.amount_pennies;
  if (!Number.isInteger(amount) || amount <= 0 || amount > 10_000_000) return { ok: false, error: "amount_pennies must be a whole number of pence above 0" };
  const paidOn = body?.paid_on;
  const when = typeof paidOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(paidOn) ? new Date(paidOn + "T00:00:00Z") : null;
  if (!when || Number.isNaN(when.getTime()) || when.toISOString().slice(0, 10) !== paidOn) return { ok: false, error: "paid_on must be a real date (YYYY-MM-DD)" };
  if (when.getTime() > Date.now() + 86_400_000) return { ok: false, error: "paid_on cannot be in the future" };
  if (!COACHING_METHODS.includes(body?.method)) return { ok: false, error: "method must be bank_transfer, cash, paypal or other" };
  const ref = typeof body?.ref === "string" ? body.ref.trim().slice(0, 100) : "";
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : "";
  return { ok: true, amount, paidOn, method: body.method, ref, note };
}

admin.get("/coaching", async (c) => {
  const q = (c.req.query("q") || "").trim().slice(0, 100);
  const { data, error } = await c.get("supabase").rpc("admin_coaching_list", { p_q: q || null });
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ enrolments: data || [] });
});

// An enrolled customer paid by bank transfer (or similar): record it, then ask
// them to confirm they want the service to start. Service starts only once
// both are recorded.
admin.post("/coaching/:id/mark-paid", async (c) => {
  const id = c.req.param("id");
  if (!UUID.test(id)) return c.json({ error: "Not found" }, 404);
  const p = parsePayment(await c.req.json().catch(() => ({})));
  if (!p.ok) return c.json({ error: p.error }, 400);

  const { data, error } = await c.get("supabase").rpc("admin_coaching_mark_paid", {
    p_id: id, p_amount: p.amount, p_paid_on: p.paidOn, p_method: p.method, p_ref: p.ref,
  });
  if (error) return c.json({ error: error.message }, 500);
  const r = one<CoachingRow>(data);
  if (!r || r.outcome === "not_found") return c.json({ error: "Not found" }, 404);
  if (r.outcome === "already_paid") return c.json({ error: "This enrolment is already marked as paid" }, 409);

  const token = c.env.NEWS_INGEST_SECRET ? await tokenFor(c.env, c.env.NEWS_INGEST_SECRET, r.enrolment_id as string) : null;
  if (!token) return c.json({ status: "paid", emailed: false });
  const { subject, html } = coachingConfirmRequestEmail(toAgreement(r), confirmUrl(token));
  const emailed = (await sendTransactionalEmail(c.env, r.email as string, subject, html)).sent;
  return c.json({ status: "paid", emailed });
});

// Payment received outside the normal flow (cash, PayPal, before this system
// existed, never enrolled). Creates the paid record and emails the customer to
// sign in and agree. Members only: the agreement needs an iCare account.
admin.post("/coaching/manual-trigger", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (typeof body.account_id !== "string" || !UUID.test(body.account_id)) return c.json({ error: "account_id must be a member id" }, 400);
  const p = parsePayment(body);
  if (!p.ok) return c.json({ error: p.error }, 400);

  const { data, error } = await c.get("supabase").rpc("admin_coaching_manual_trigger", {
    p_account_id: body.account_id, p_terms_version: COACHING_TERMS_VERSION, p_amount: p.amount,
    p_paid_on: p.paidOn, p_method: p.method, p_ref: p.ref, p_note: p.note,
  });
  if (error) return c.json({ error: error.message }, 500);
  const r = one<CoachingRow>(data);
  if (!r || r.outcome === "no_account") return c.json({ error: "That person has no iCare account yet: ask them to sign up first" }, 404);
  if (r.outcome === "already_paid") return c.json({ error: "This customer is already marked as paid" }, 409);

  const token = c.env.NEWS_INGEST_SECRET ? await tokenFor(c.env, c.env.NEWS_INGEST_SECRET, r.enrolment_id as string) : null;
  if (!token) return c.json({ status: "paid", needs_agreement: !r.accepted_at, emailed: false });
  const a = toAgreement(r);
  const url = confirmUrl(token);
  const { subject, html } = r.accepted_at ? coachingConfirmRequestEmail(a, url) : coachingAgreeAndStartEmail(a, url);
  const emailed = (await sendTransactionalEmail(c.env, r.email as string, subject, html)).sent;
  return c.json({ status: "paid", needs_agreement: !r.accepted_at, emailed });
});

// Founder has reviewed a Stripe payment of an unexpected amount and accepts it.
// Clears the flag; if the customer already ticked the Stripe checkbox the final
// document goes out, otherwise they are asked to confirm.
admin.post("/coaching/:id/resolve-mismatch", async (c) => {
  const id = c.req.param("id");
  if (!UUID.test(id)) return c.json({ error: "Not found" }, 404);
  const { data, error } = await c.get("supabase").rpc("admin_coaching_resolve_mismatch", { p_id: id });
  if (error) return c.json({ error: error.message }, 500);
  const r = one<CoachingRow>(data);
  if (!r || r.outcome === "not_found") return c.json({ error: "Not found" }, 404);
  if (r.outcome === "no_mismatch") return c.json({ error: "There is no amount mismatch to resolve here" }, 409);

  const secret = c.env.NEWS_INGEST_SECRET;
  if (!secret) return c.json({ status: "resolved", emailed: false });
  if (r.consent_at) {
    const emailed = await sendFinalDocument(c.env, anonClient(c.env), secret, id);
    return c.json({ status: "resolved", emailed });
  }
  const token = await tokenFor(c.env, secret, id);
  if (!token) return c.json({ status: "resolved", emailed: false });
  const { subject, html } = coachingConfirmRequestEmail(toAgreement(r), confirmUrl(token));
  const emailed = (await sendTransactionalEmail(c.env, r.email as string, subject, html)).sent;
  return c.json({ status: "resolved", emailed });
});

// Ireland interest form (migration 0071). Files are fetched by application id
// only, so no storage path ever comes from the request or a table row.
admin.get("/ireland", async (c) => {
  const { data, error } = await c.get("supabase").rpc("admin_ireland_applications");
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ applications: data || [] });
});

admin.get("/ireland/:id/:file{cv|licence}", async (c) => {
  const { id, file } = c.req.param();
  if (!UUID.test(id)) return c.json({ error: "Not found" }, 404);
  const object = await c.env.MEDIA.get(`ireland/${id}/${file}`);
  if (!object) return c.json({ error: "File not found" }, 404);
  return new Response(object.body, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType || "application/octet-stream",
      "Content-Disposition": "attachment",
      "Cache-Control": "no-store",
    },
  });
});

export default admin;
