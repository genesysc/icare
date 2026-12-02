import { beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";

const sent: Array<{ to: string; subject: string; html: string }> = [];
vi.mock("../../src/email", () => ({
  sendTransactionalEmail: async (_env: unknown, to: string, subject: string, html: string) => {
    sent.push({ to, subject, html });
    return { sent: true };
  },
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (_u: string, _k: string, opts?: any) => ({
    rpc: async (fn: string, args: any) => {
      calls.push({ fn, args, anon: !opts?.global?.headers?.Authorization });
      return { data: fn === "coaching_token_for" ? "tok123" : null, error: null };
    },
  }),
}));
vi.mock("../../src/middleware", () => ({
  requireAuth: async (c: any, next: any) => {
    c.set("supabase", c.env.__db);
    await next();
  },
}));

import admin from "../../src/admin";

const ENR = "11111111-2222-3333-4444-555555555555";
const ACC = "99999999-2222-3333-4444-555555555555";
const calls: Array<{ fn: string; args: any; anon?: boolean }> = [];
const dbWith = (handlers: Record<string, (args: any) => unknown>) => ({
  rpc: async (fn: string, args: any) => {
    calls.push({ fn, args });
    return { data: handlers[fn] ? handlers[fn](args) : null, error: null };
  },
});
const asAdmin = (h: Record<string, (a: any) => unknown> = {}) => dbWith({ is_app_admin: () => true, ...h });
const asMember = () => dbWith({ is_app_admin: () => false });
const call = (db: any, path: string, init?: RequestInit) => {
  const app = new Hono<any>();
  app.route("/admin/api", admin);
  return app.request("/admin/api" + path, init, { __db: db, SUPABASE_URL: "x", SUPABASE_PUBLISHABLE_KEY: "y", NEWS_INGEST_SECRET: "S3CRET" });
};
const post = (body: unknown) => ({ method: "POST", body: JSON.stringify(body) });
const row = (o: Record<string, unknown> = {}) => ({
  outcome: "paid", enrolment_id: ENR, account_id: ACC, full_name: "Ada Lovelace", email: "ada@example.com", reference: "ICC-ABC234",
  terms_version: "v1", accepted_at: "2026-12-01T10:00:00Z", accepted_ip: "1.1.1.1", paid_at: "2026-12-01T00:00:00Z", amount_pennies: 49900,
  payment_method: "bank_transfer", payment_ref: "R1", consent_at: null, consent_source: null, consent_token: null, amount_mismatch: false, ...o,
});
const good = { amount_pennies: 49900, paid_on: "2026-12-01", method: "bank_transfer", ref: "R1" };

beforeEach(() => { sent.length = 0; calls.length = 0; });

describe("admin coaching routes", () => {
  it("403s a non-admin on every coaching route", async () => {
    for (const [method, path] of [["GET", "/coaching"], ["POST", `/coaching/${ENR}/mark-paid`], ["POST", "/coaching/manual-trigger"], ["POST", `/coaching/${ENR}/resolve-mismatch`]]) {
      const r = await call(asMember(), path, { method, body: method === "POST" ? JSON.stringify(good) : undefined });
      expect(r.status, path).toBe(403);
    }
    expect(calls.every((c) => c.fn === "is_app_admin")).toBe(true);
  });

  it("lists enrolments", async () => {
    const db = asAdmin({ admin_coaching_list: () => [{ id: ENR, phase: "paid_awaiting_consent" }] });
    const j: any = await (await call(db, "/coaching?q=ada")).json();
    expect(j.enrolments[0].phase).toBe("paid_awaiting_consent");
    expect(calls.find((c) => c.fn === "admin_coaching_list")!.args).toEqual({ p_q: "ada" });
  });

  describe("mark-paid", () => {
    it("404s a bad id and 400s invalid amount, date or method", async () => {
      expect((await call(asAdmin(), "/coaching/not-a-uuid/mark-paid", post(good))).status).toBe(404);
      for (const bad of [{ amount_pennies: 0 }, { amount_pennies: 1.5 }, { amount_pennies: "x" }, { paid_on: "01/12/2026" }, { paid_on: "2026-13-45" }, { method: "stripe" }, { method: "crypto" }]) {
        const r = await call(asAdmin(), `/coaching/${ENR}/mark-paid`, post({ ...good, ...bad }));
        expect(r.status, JSON.stringify(bad)).toBe(400);
      }
      expect(calls.filter((c) => c.fn === "admin_coaching_mark_paid").length).toBe(0);
    });
    it("rejects a second mark-paid with 409 and sends no email", async () => {
      const db = asAdmin({ admin_coaching_mark_paid: () => row({ outcome: "already_paid" }) });
      expect((await call(db, `/coaching/${ENR}/mark-paid`, post(good))).status).toBe(409);
      expect(sent.length).toBe(0);
    });
    it("404s an unknown enrolment", async () => {
      const db = asAdmin({ admin_coaching_mark_paid: () => row({ outcome: "not_found" }) });
      expect((await call(db, `/coaching/${ENR}/mark-paid`, post(good))).status).toBe(404);
    });
    it("records the payment and emails exactly one confirm-start request", async () => {
      const db = asAdmin({ admin_coaching_mark_paid: () => row() });
      const r = await call(db, `/coaching/${ENR}/mark-paid`, post(good));
      expect(r.status).toBe(200);
      expect(((await r.json()) as any).emailed).toBe(true);
      expect(calls.find((c) => c.fn === "admin_coaching_mark_paid")!.args).toEqual({ p_id: ENR, p_amount: 49900, p_paid_on: "2026-12-01", p_method: "bank_transfer", p_ref: "R1" });
      expect(sent.length).toBe(1);
      expect(sent[0].to).toBe("ada@example.com");
      expect(sent[0].html).toContain("/career-coaching/confirm/tok123");
    });
  });

  describe("manual-trigger", () => {
    const body = { account_id: ACC, ...good, method: "cash", note: "paid in person" };
    it("400s a bad account id or invalid fields", async () => {
      for (const bad of [{ account_id: "nope" }, { amount_pennies: -5 }, { method: "bitcoin" }, { paid_on: "yesterday" }]) {
        const r = await call(asAdmin(), "/coaching/manual-trigger", post({ ...body, ...bad }));
        expect(r.status, JSON.stringify(bad)).toBe(400);
      }
    });
    it("404s an account that has not registered, 409s one already paid, with no email", async () => {
      expect((await call(asAdmin({ admin_coaching_manual_trigger: () => row({ outcome: "no_account" }) }), "/coaching/manual-trigger", post(body))).status).toBe(404);
      expect((await call(asAdmin({ admin_coaching_manual_trigger: () => row({ outcome: "already_paid" }) }), "/coaching/manual-trigger", post(body))).status).toBe(409);
      expect(sent.length).toBe(0);
    });
    it("emails an agree-and-start link when the customer never accepted the services", async () => {
      const db = asAdmin({ admin_coaching_manual_trigger: () => row({ outcome: "triggered", accepted_at: null }) });
      const r = await call(db, "/coaching/manual-trigger", post(body));
      expect(r.status).toBe(200);
      expect(calls.find((c) => c.fn === "admin_coaching_manual_trigger")!.args).toMatchObject({ p_account_id: ACC, p_terms_version: "v1", p_method: "cash", p_note: "paid in person" });
      expect(sent.length).toBe(1);
      expect(sent[0].html).toContain("agree to the services");
      expect(sent[0].html).toContain("/career-coaching/confirm/tok123");
    });
    it("emails the shorter confirm request when they had already accepted the services", async () => {
      const db = asAdmin({ admin_coaching_manual_trigger: () => row({ outcome: "triggered" }) });
      await call(db, "/coaching/manual-trigger", post(body));
      expect(sent.length).toBe(1);
      expect(sent[0].html).not.toContain("agree to the services and refund terms, and to tell us");
    });
  });

  describe("consent token handling", () => {
    it("fetches the token through the secret-gated function using an anonymous client, never the admin's", async () => {
      const db = asAdmin({ admin_coaching_mark_paid: () => row() });
      await call(db, `/coaching/${ENR}/mark-paid`, post(good));
      const t = calls.find((c) => c.fn === "coaching_token_for")!;
      expect(t.args).toEqual({ p_secret: "S3CRET", p_id: ENR });
      expect(t.anon).toBe(true);
      expect(sent[0].html).toContain("/career-coaching/confirm/tok123");
    });
    it("never puts a token in an admin API response", async () => {
      const db = asAdmin({ admin_coaching_mark_paid: () => row() });
      const r = await call(db, `/coaching/${ENR}/mark-paid`, post(good));
      expect(JSON.stringify(await r.json())).not.toContain("tok123");
    });
  });

  describe("resolve-mismatch", () => {
    it("404s a bad id", async () => {
      expect((await call(asAdmin(), "/coaching/nope/resolve-mismatch", post({}))).status).toBe(404);
    });
    it("409s when there is no mismatch to resolve, sending nothing", async () => {
      const db = asAdmin({ admin_coaching_resolve_mismatch: () => row({ outcome: "no_mismatch" }) });
      expect((await call(db, `/coaching/${ENR}/resolve-mismatch`, post({}))).status).toBe(409);
      expect(sent.length).toBe(0);
    });
    it("sends the final document when the customer had already consented", async () => {
      const db = asAdmin({ admin_coaching_resolve_mismatch: () => row({ outcome: "resolved", consent_at: "2026-12-02T10:00:00Z", consent_source: "stripe_checkbox" }) });
      const r = await call(db, `/coaching/${ENR}/resolve-mismatch`, post({}));
      expect(r.status).toBe(200);
      expect(calls.some((c) => c.fn === "coaching_claim_final_for" && c.anon)).toBe(true);
    });
    it("asks the customer to confirm when they had not consented yet", async () => {
      const db = asAdmin({ admin_coaching_resolve_mismatch: () => row({ outcome: "resolved" }) });
      await call(db, `/coaching/${ENR}/resolve-mismatch`, post({}));
      expect(sent.length).toBe(1);
      expect(sent[0].html).toContain("/career-coaching/confirm/tok123");
    });
  });
});
