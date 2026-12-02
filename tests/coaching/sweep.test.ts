import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: Array<{ to: string; subject: string; html: string }> = [];
let emailOk = true;
vi.mock("../../src/email", () => ({
  sendTransactionalEmail: async (_e: unknown, to: string, subject: string, html: string) => {
    sent.push({ to, subject, html });
    return { sent: emailOk };
  },
}));
const calls: Array<{ fn: string; args: any }> = [];
let handlers: Record<string, (a: any) => unknown> = {};
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: async (fn: string, args: any) => {
      calls.push({ fn, args });
      if (fn === "coaching_claim_reminders" && args.p_secret !== "S3CRET") return { data: null, error: { message: "forbidden" } };
      return { data: handlers[fn] ? handlers[fn](args) : [], error: null };
    },
  }),
}));

import { flushCoaching } from "../../src/coaching-sweep";

const env = { SUPABASE_URL: "x", SUPABASE_PUBLISHABLE_KEY: "y" };
const row = (o: Record<string, unknown> = {}) => ({
  outcome: "reminder", enrolment_id: "e1", account_id: "a1", full_name: "Ada Lovelace", email: "ada@example.com", reference: "ICC-ABC234",
  terms_version: "v1", accepted_at: "2026-12-01T10:00:00Z", accepted_ip: "1.1.1.1", paid_at: "2026-11-25T00:00:00Z", amount_pennies: 49900,
  payment_method: "bank_transfer", payment_ref: "R", consent_at: null, consent_source: null, consent_token: "tok123", amount_mismatch: false, ...o,
});

beforeEach(() => { sent.length = 0; calls.length = 0; handlers = {}; emailOk = true; });

describe("flushCoaching", () => {
  it("sends one reminder per claimed row", async () => {
    handlers.coaching_claim_reminders = () => [row(), row({ enrolment_id: "e2", email: "bo@example.com", consent_token: "tok456" })];
    const r = await flushCoaching(env, "S3CRET", "https://icareltd.com");
    expect(r).toEqual({ reminders: 2, finals: 0 });
    expect(sent.map((s) => s.to)).toEqual(["ada@example.com", "bo@example.com"]);
    expect(sent[0].subject.toLowerCase()).toContain("reminder");
    expect(sent[0].html).toContain("/career-coaching/confirm/tok123");
  });
  it("uses the agree-and-start wording for a paid-outside customer who has not agreed", async () => {
    handlers.coaching_claim_reminders = () => [row({ accepted_at: null })];
    await flushCoaching(env, "S3CRET", "https://icareltd.com");
    expect(sent[0].html).toContain("agree to the services");
  });
  it("sends nothing when nothing is claimed", async () => {
    expect(await flushCoaching(env, "S3CRET", "https://icareltd.com")).toEqual({ reminders: 0, finals: 0 });
    expect(sent.length).toBe(0);
  });
  it("sends nothing with the wrong secret and does not throw", async () => {
    handlers.coaching_claim_reminders = () => [row()];
    const r = await flushCoaching(env, "WRONG", "https://icareltd.com");
    expect(r.reminders).toBe(0);
    expect(sent.length).toBe(0);
  });
  it("retries final documents missed earlier and releases the claim if the email fails", async () => {
    const fin = row({ outcome: "final", consent_at: "2026-12-02T00:00:00Z", consent_source: "email_confirmation" });
    handlers.coaching_claim_final = () => [fin];
    emailOk = false;
    const r = await flushCoaching(env, "S3CRET", "https://icareltd.com");
    expect(r.finals).toBe(0);
    expect(calls.some((c) => c.fn === "coaching_release_final")).toBe(true);
    emailOk = true;
    calls.length = 0;
    expect((await flushCoaching(env, "S3CRET", "https://icareltd.com")).finals).toBe(1);
  });
  it("does not throw when an email send throws", async () => {
    handlers.coaching_claim_reminders = () => [row()];
    emailOk = false;
    await expect(flushCoaching(env, "S3CRET", "https://icareltd.com")).resolves.toBeDefined();
  });
});
