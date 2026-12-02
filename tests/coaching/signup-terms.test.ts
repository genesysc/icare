import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { Hono } from "hono";

vi.mock("../../src/middleware", () => ({
  requireAuth: async (c: any, next: any) => {
    c.set("supabase", (globalThis as any).__sb);
    c.set("userId", "u1");
    await next();
  },
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: {} }) }));

import auth from "../../src/auth";
import { CURRENT_SIGNUP_TERMS_VERSION, KNOWN_SIGNUP_TERMS_VERSIONS } from "../../src/terms-versions";

const read = (p: string) => readFileSync(p, "utf8");
const signIn = read("src/sign-in.html");
const employerSignIn = read("src/employer-sign-in.html");
const terms = read("src/terms.html");
const verify = read("src/verify.html");

describe("candidate sign-up wording", () => {
  it("asks candidates to agree to the optional coaching terms in the same tick-box", () => {
    const label = signIn.slice(signIn.indexOf('<label for="terms">'), signIn.indexOf("</label>", signIn.indexOf('<label for="terms">')));
    expect(label).toContain("/terms");
    expect(label).toContain("/privacy");
    expect(label).toContain("optional Career Coaching");
    expect(label).toContain("/career-coaching/terms");
    expect(label.toLowerCase()).toContain("no refund");
  });
  it("sends the bumped terms version, shared with the server allow-list", () => {
    expect(CURRENT_SIGNUP_TERMS_VERSION).toBe("2026-12-02-coaching");
    expect(KNOWN_SIGNUP_TERMS_VERSIONS).toContain(CURRENT_SIGNUP_TERMS_VERSION);
    expect(KNOWN_SIGNUP_TERMS_VERSIONS).toContain("2026-08-26-draft");
    expect(signIn).toContain(`var TERMS_VERSION = "${CURRENT_SIGNUP_TERMS_VERSION}"`);
  });
  it("leaves employer sign-up unchanged (coaching is for jobseekers)", () => {
    expect(employerSignIn).not.toContain("Career Coaching");
    expect(employerSignIn).toContain('var TERMS_VERSION = "2026-08-26-draft"');
  });
});

describe("/terms page", () => {
  it("describes optional paid Career Coaching with the refund terms and links to the full coaching terms", () => {
    expect(terms).toContain("Career Coaching");
    expect(terms).toContain("/career-coaching/terms");
    expect(terms.toLowerCase()).toContain("no refund");
    expect(terms).toContain("optional");
  });
  it("no longer claims candidates are never charged for anything, but keeps the no-boost promise", () => {
    expect(terms).not.toContain("never charges candidates for anything");
    expect(terms).toContain("no way to pay for better visibility");
    expect(terms).toContain("DRAFT");
  });
  it("says finding work stays free and coaching never affects visibility", () => {
    expect(terms.toLowerCase()).toContain("finding work");
    expect(terms).toContain("never affects");
  });
});

describe("OAuth sign-up records the terms version", () => {
  it("verify.html sends terms_version to PATCH /auth/me for a candidate OAuth sign-up", () => {
    expect(verify).toContain("recordTermsIfNeeded");
    expect(verify).toMatch(/terms_version:\s*CANDIDATE_TERMS_VERSION/);
    expect(verify).toContain(`var CANDIDATE_TERMS_VERSION = "${CURRENT_SIGNUP_TERMS_VERSION}"`);
    expect(verify).toContain('flow === "oauth-signup"');
  });
});

function fakeSb(existing: Record<string, unknown>) {
  const updates: any[] = [];
  const sb = {
    updates,
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: existing, error: null }) }) }),
      update: (vals: any) => {
        updates.push(vals);
        return { eq: () => ({ select: () => ({ single: async () => ({ data: { id: "u1", ...existing, ...vals }, error: null }) }) }) };
      },
    }),
  };
  (globalThis as any).__sb = sb;
  return sb;
}
const patch = (body: unknown) => {
  const app = new Hono<any>();
  app.route("/auth", auth);
  return app.request("/auth/me", { method: "PATCH", headers: { Authorization: "Bearer t" }, body: JSON.stringify(body) }, { SUPABASE_URL: "x", SUPABASE_PUBLISHABLE_KEY: "y" });
};

describe("PATCH /auth/me terms_version", () => {
  it("records a known version once, with a timestamp, when none is stored", async () => {
    const sb = fakeSb({ full_name: "Ada", terms_version: null });
    const r = await patch({ terms_version: CURRENT_SIGNUP_TERMS_VERSION });
    expect(r.status).toBe(200);
    expect(sb.updates.length).toBe(1);
    expect(sb.updates[0].terms_version).toBe(CURRENT_SIGNUP_TERMS_VERSION);
    expect(typeof sb.updates[0].terms_accepted_at).toBe("string");
    expect("full_name" in sb.updates[0]).toBe(false);
  });
  it("never overwrites a version already recorded", async () => {
    const sb = fakeSb({ full_name: "Ada", terms_version: "2026-08-26-draft" });
    const r = await patch({ terms_version: CURRENT_SIGNUP_TERMS_VERSION });
    expect(r.status).toBe(200);
    expect(sb.updates.length).toBe(0);
  });
  it("rejects an unknown version without writing", async () => {
    const sb = fakeSb({ full_name: "Ada", terms_version: null });
    const r = await patch({ terms_version: "made-up" });
    expect(r.status).toBe(400);
    expect(sb.updates.length).toBe(0);
  });
  it("still requires something to update", async () => {
    fakeSb({ full_name: "Ada", terms_version: null });
    expect((await patch({})).status).toBe(400);
  });
  it("still backfills an empty full_name as before", async () => {
    const sb = fakeSb({ full_name: "", terms_version: null });
    const r = await patch({ full_name: "Ada Lovelace" });
    expect(r.status).toBe(200);
    expect(sb.updates[0]).toEqual({ full_name: "Ada Lovelace" });
  });
});
