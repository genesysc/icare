import { beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { readFileSync } from "node:fs";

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

const updates: any[] = [];
const rpcCalls: Array<{ fn: string; args: any }> = [];
function setSb(rpcAnswers: Record<string, boolean>) {
  updates.length = 0;
  rpcCalls.length = 0;
  (globalThis as any).__sb = {
    rpc: async (fn: string, args: any) => {
      rpcCalls.push({ fn, args });
      return { data: rpcAnswers[fn] ?? false, error: null };
    },
    from: () => ({
      update: (vals: any) => {
        updates.push(vals);
        return { eq: () => ({ select: () => ({ single: async () => ({ data: { id: "me", ...vals }, error: null }) }) }) };
      },
    }),
  };
}
const env = (obj: any = null) => ({
  SUPABASE_URL: "x",
  SUPABASE_PUBLISHABLE_KEY: "y",
  MEDIA: { get: async () => obj },
});
const call = (path: string, init?: RequestInit, e: any = env()) => {
  const app = new Hono<any>();
  app.route("/candidates", candidates);
  return app.request("/candidates" + path, init, e);
};

beforeEach(() => setSb({}));

describe("PATCH /candidates/me peer_discoverable", () => {
  it("lets a member switch their Network visibility off and on", async () => {
    for (const v of [false, true]) {
      setSb({});
      const r = await call("/me", { method: "PATCH", body: JSON.stringify({ peer_discoverable: v }) });
      expect(r.status).toBe(200);
      expect(updates).toEqual([{ peer_discoverable: v }]);
    }
  });
  it("rejects a non-boolean value without writing", async () => {
    for (const v of ["no", 0, null, "false"]) {
      setSb({});
      const r = await call("/me", { method: "PATCH", body: JSON.stringify({ peer_discoverable: v }) });
      expect(r.status, String(v)).toBe(400);
      expect(updates.length).toBe(0);
    }
  });
});

describe("GET /candidates/:id/photo (peer photo)", () => {
  const photo = { body: "bytes", httpMetadata: { contentType: "image/jpeg" } };
  it("serves the photo of a member the caller may see, even if their profile is unfinished", async () => {
    setSb({ current_role_is: true, candidate_peer_visible: true });
    const r = await call("/11111111-2222-3333-4444-555555555555/photo", undefined, env(photo));
    expect(r.status).toBe(200);
    expect(rpcCalls.some((c) => c.fn === "candidate_peer_visible")).toBe(true);
    expect(rpcCalls.some((c) => c.fn === "candidate_is_published")).toBe(false);
  });
  it("still serves the photo of someone who opted out of the Network but is already connected (visible = discoverable OR connected)", async () => {
    // The database answers "visible" true for an existing connection; the route must trust that answer
    // and must not fall back to the stricter discoverable-only rule.
    setSb({ current_role_is: true, candidate_peer_visible: true, candidate_peer_discoverable: false });
    expect((await call("/11111111-2222-3333-4444-555555555555/photo", undefined, env(photo))).status).toBe(200);
    expect(rpcCalls.some((c) => c.fn === "candidate_peer_discoverable")).toBe(false);
  });
  it("404s a member who has switched Network visibility off and is not connected", async () => {
    setSb({ current_role_is: true, candidate_peer_visible: false });
    expect((await call("/11111111-2222-3333-4444-555555555555/photo", undefined, env(photo))).status).toBe(404);
  });
  it("404s a caller who is not a candidate (e.g. an employer)", async () => {
    setSb({ current_role_is: false, candidate_peer_visible: true });
    expect((await call("/11111111-2222-3333-4444-555555555555/photo", undefined, env(photo))).status).toBe(404);
  });
});

describe("pages", () => {
  const visibility = readFileSync("src/visibility.html", "utf8");
  it("Visibility page has a separate Network switch that saves peer_discoverable", () => {
    expect(visibility).toContain("Show me in Network");
    expect(visibility).toContain("peer_discoverable");
    expect(visibility).toContain("data-network-switch");
    expect(visibility).toContain('"PATCH"');
  });
  it("explains it is separate from employer visibility and what members can see", () => {
    expect(visibility.toLowerCase()).toContain("other members");
    expect(visibility.toLowerCase()).toContain("separate from");
  });
});
