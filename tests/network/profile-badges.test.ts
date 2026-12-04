import { beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";

vi.mock("../../src/middleware", () => ({
  requireAuth: async (c: any, next: any) => {
    c.set("supabase", (globalThis as any).__sb);
    c.set("userId", "me");
    await next();
  },
}));
vi.mock("../../src/email", () => ({ sendTransactionalEmail: async () => ({ sent: true }) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({}) }));

import candidates from "../../src/candidates";

const ID = "11111111-2222-3333-4444-555555555555";
const badge = { badge_code: "reg_nmc", awarded_at: "2026-11-01", expires_at: null, badges: { code: "reg_nmc", label: "NMC registered", grade: "verified", family: "registration", description: "" } };

function setSb(published: boolean) {
  const rows: Record<string, unknown> = {
    candidate_peer_profile: { id: ID, full_name: "Una Unfinished", headline: null, about: null, connection_status: null },
    candidate_professions: [],
    candidate_skills: [],
    employment_history: [],
    qualifications: [],
    candidate_peer_registrations: [],
    candidate_badges: [badge],
    candidate_peer_feed: [],
  };
  (globalThis as any).__sb = {
    rpc: async (fn: string) => ({ data: fn === "candidate_is_published" ? published : null, error: null }),
    from: (t: string) => {
      const q: any = {
        select: () => q, eq: () => q, order: () => q, limit: () => q,
        single: () => Promise.resolve({ data: rows[t], error: null }),
        then: (a: any, b: any) => Promise.resolve({ data: rows[t], error: null }).then(a, b),
      };
      return q;
    },
  };
}
const get = async () => {
  const app = new Hono<any>();
  app.route("/candidates", candidates);
  return app.request(`/candidates/${ID}/profile`, undefined, { SUPABASE_URL: "x", SUPABASE_PUBLISHABLE_KEY: "y" });
};

beforeEach(() => setSb(true));

describe("GET /candidates/:id/profile badges", () => {
  it("returns badges for a published profile", async () => {
    setSb(true);
    const j: any = await (await get()).json();
    expect(j.badges.length).toBe(1);
  });
  it("withholds badges while the profile is unfinished (they can reveal registrations and experience)", async () => {
    setSb(false);
    const r = await get();
    expect(r.status).toBe(200); // the basic profile is still visible
    const j: any = await r.json();
    expect(j.profile.full_name).toBe("Una Unfinished");
    expect(j.badges).toEqual([]);
  });
});
