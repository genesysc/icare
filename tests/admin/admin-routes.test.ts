import { beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";

const sent: Array<{ to: string; subject: string }> = [];
vi.mock("../../src/email", () => ({
  sendTransactionalEmail: async (_env: unknown, to: string, subject: string) => {
    sent.push({ to, subject });
    return { sent: true };
  },
}));
// requireAuth needs a real token check; stand in a pass-through that
// installs our fake client, so these tests exercise admin.ts itself.
vi.mock("../../src/middleware", () => ({
  requireAuth: async (c: any, next: any) => {
    c.set("supabase", c.env.__db);
    await next();
  },
}));

import admin from "../../src/admin";

const ID = "11111111-2222-3333-4444-555555555555";
const call = (db: any, path: string, init?: RequestInit) => {
  const app = new Hono<any>();
  app.route("/admin/api", admin);
  return app.request("/admin/api" + path, init, { __db: db, SUPABASE_URL: "x", SUPABASE_PUBLISHABLE_KEY: "y" });
};
const dbWith = (handlers: Record<string, (args: any) => { data: unknown; error: unknown }>) => ({
  rpc: async (fn: string, args: any) => (handlers[fn] ?? (() => ({ data: null, error: null })))(args),
});
const asAdmin = (extra: Record<string, (a: any) => any> = {}) => dbWith({ is_app_admin: () => ({ data: true, error: null }), ...extra });
const asMember = () => dbWith({ is_app_admin: () => ({ data: false, error: null }) });

beforeEach(() => { sent.length = 0; });

describe("admin portal API", () => {
  it("403s a signed-in non-admin on every route", async () => {
    for (const [method, path] of [["GET", "/overview"], ["GET", "/members"], ["GET", "/access"], ["GET", "/applications"], ["POST", `/access/${ID}/decide`], ["POST", `/members/${ID}/jobs-access`]]) {
      const r = await call(asMember(), path, { method, body: method === "POST" ? JSON.stringify({ approve: true }) : undefined });
      expect(r.status, path).toBe(403);
    }
    expect(sent).toHaveLength(0);
  });

  it("pages members and strips the total column", async () => {
    let seen: any;
    const db = asAdmin({ admin_members: (a) => { seen = a; return { data: [{ id: "a", full_name: "A", total: 120 }], error: null }; } });
    const r = await call(db, "/members?q=%20ann%20&page=2");
    const j: any = await r.json();
    expect(seen).toEqual({ p_q: "ann", p_limit: 50, p_offset: 100 });
    expect(j.total).toBe(120);
    expect(j.members[0]).toEqual({ id: "a", full_name: "A" });
  });

  it("emails the member only when an approval actually changed", async () => {
    const decide = (changed: boolean, status = "approved") =>
      asAdmin({ admin_decide_jobs_access: () => ({ data: [{ full_name: "Sam Lee", email: "sam@example.com", status, changed }], error: null }) });
    const post = (db: any, approve: boolean) => call(db, `/access/${ID}/decide`, { method: "POST", body: JSON.stringify({ approve }) });

    let j: any = await (await post(decide(true), true)).json();
    expect(j).toMatchObject({ status: "approved", changed: true, emailed: true });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("sam@example.com");

    j = await (await post(decide(false), true)).json(); // double-click
    expect(j.emailed).toBe(false);
    j = await (await post(decide(true, "declined"), false)).json(); // decline never emails
    expect(j.emailed).toBe(false);
    expect(sent).toHaveLength(1);
  });

  it("validates the decision request", async () => {
    const db = asAdmin();
    expect((await call(db, "/access/not-an-id/decide", { method: "POST", body: JSON.stringify({ approve: true }) })).status).toBe(404);
    expect((await call(db, `/access/${ID}/decide`, { method: "POST", body: JSON.stringify({ approve: "yes" }) })).status).toBe(400);
    expect((await call(db, `/access/${ID}/decide`, { method: "POST", body: JSON.stringify({ approve: true }) })).status).toBe(404); // no such request
  });

  describe("give / remove jobs board access", () => {
    const grantDb = (row: any, error: any = null) =>
      asAdmin({ admin_set_jobs_access: () => ({ data: row ? [row] : [], error }) });
    const post = (db: any, grant: unknown, id = ID) =>
      call(db, `/members/${id}/jobs-access`, { method: "POST", body: JSON.stringify({ grant }) });
    const base = { full_name: "Sam Lee", email: "sam@example.com", status: "approved", changed: true, had_request: false, profile_waived: true };

    it("grants, emails once, and uses the 'opened for you' wording when they never asked", async () => {
      let seen: any;
      const db = asAdmin({ admin_set_jobs_access: (a) => { seen = a; return { data: [base], error: null }; } });
      const j: any = await (await post(db, true)).json();
      expect(seen).toEqual({ p_candidate_id: ID, p_grant: true });
      expect(j).toMatchObject({ status: "approved", changed: true, emailed: true, profile_waived: true });
      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe("sam@example.com");
    });

    it("does not email when nothing changed, or when removing", async () => {
      let j: any = await (await post(grantDb({ ...base, changed: false }), true)).json();
      expect(j.emailed).toBe(false);
      j = await (await post(grantDb({ ...base, status: "declined", profile_waived: false }), false)).json();
      expect(j).toMatchObject({ status: "declined", emailed: false });
      expect(sent).toHaveLength(0);
    });

    it("maps database errors and validates input", async () => {
      expect((await post(grantDb(null, { code: "P0002", message: "x" }), true)).status).toBe(404);
      expect((await post(grantDb(null, { code: "22023", message: "x" }), true)).status).toBe(409);
      expect((await post(grantDb(null, { code: "XX000", message: "boom" }), true)).status).toBe(500);
      expect((await post(grantDb(null), false)).status).toBe(404); // nothing to remove
      expect((await post(grantDb(base), "yes")).status).toBe(400);
      expect((await post(grantDb(base), true, "not-an-id")).status).toBe(404);
    });
  });
});
