import { Hono } from "hono";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { requireAuth } from "./middleware";
import { adminOnly } from "./sourcing-admin";
import { sendTransactionalEmail } from "./email";
import { jobsAccessApprovedEmail } from "./emails/jobs-access";

// Admin portal (/admin), phase 1 — migration 0067. Everything runs as the
// signed-in admin with the publishable key: each admin_* database function
// checks is_app_admin() itself, and adminOnly checks it again up front, so a
// non-admin gets 403 at both layers. This portal never exposes candidate
// scores or rankings (HANDOVER non-negotiable #5).

type Bindings = {
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  SENDER_API_KEY?: string;
  SENDER_FROM_EMAIL?: string;
  SENDER_FROM_NAME?: string;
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

export default admin;
