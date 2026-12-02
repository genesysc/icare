import { beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { createHmac } from "node:crypto";

const sent: Array<{ to: string; subject: string; html: string }> = [];
let emailOk = true;
vi.mock("../../src/email", () => ({
  sendTransactionalEmail: async (_env: unknown, to: string, subject: string, html: string) => {
    sent.push({ to, subject, html });
    return { sent: emailOk };
  },
}));
vi.mock("../../src/middleware", () => ({
  requireAuth: async (c: any, next: any) => {
    if (!c.req.header("Authorization")) return c.json({ error: "missing bearer token" }, 401);
    c.set("supabase", (globalThis as any).__db);
    c.set("userId", "u1");
    await next();
  },
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (_u: string, _k: string, opts?: any) => ({ rpc: (fn: string, args: any) => (globalThis as any).__db.rpc(fn, args, opts) }),
}));

import coaching from "../../src/coaching";

const SECRET = "S3CRET";
const WH = "whsec_x";
const env = { SUPABASE_URL: "x", SUPABASE_PUBLISHABLE_KEY: "y", NEWS_INGEST_SECRET: SECRET, STRIPE_WEBHOOK_SECRET: WH };
const calls: Array<{ fn: string; args: any; auth?: string }> = [];
const setDb = (h: Record<string, (a: any) => unknown>) => {
  (globalThis as any).__db = {
    rpc: async (fn: string, args: any, opts?: any) => {
      calls.push({ fn, args, auth: opts?.global?.headers?.Authorization });
      const r = h[fn] ? h[fn](args) : null;
      return { data: r, error: null };
    },
  };
};
const app = () => {
  const a = new Hono<any>();
  a.route("/coaching", coaching);
  return a;
};
const req = (path: string, init?: RequestInit) => app().request("/coaching" + path, init, env);
const row = (o: Record<string, unknown> = {}) => ({
  outcome: "created", enrolment_id: "11111111-2222-3333-4444-555555555555", account_id: "a1", full_name: "Ada Lovelace",
  email: "ada@example.com", reference: "ICC-ABC234", terms_version: "v1", accepted_at: "2026-12-01T10:00:00Z", accepted_ip: "1.2.3.4",
  paid_at: null, amount_pennies: null, payment_method: null, payment_ref: null, consent_at: null, consent_source: null,
  consent_token: "tok123", amount_mismatch: false, ...o,
});
const stripeBody = (o: Record<string, unknown> = {}) =>
  JSON.stringify({
    id: "evt_1", type: "checkout.session.completed",
    data: { object: { id: "cs_1", client_reference_id: "11111111-2222-3333-4444-555555555555", payment_status: "paid", amount_total: 49900,
      customer_details: { email: "ada@example.com" }, consent: { terms_of_service: "accepted" }, ...o } },
  });
const signed = (b: string, t = Math.floor(Date.now() / 1000)) => ({
  method: "POST", body: b, headers: { "stripe-signature": `t=${t},v1=${createHmac("sha256", WH).update(`${t}.${b}`).digest("hex")}` },
});
const final = (o = {}) => row({ outcome: "final", paid_at: "2026-12-02T09:00:00Z", amount_pennies: 49900, payment_method: "stripe", consent_at: "2026-12-02T09:00:00Z", consent_source: "stripe_checkbox", ...o });

beforeEach(() => { sent.length = 0; calls.length = 0; emailOk = true; });

describe("POST /coaching/enrol", () => {
  it("401s without a bearer token", async () => {
    setDb({});
    expect((await req("/enrol", { method: "POST", body: JSON.stringify({ accept: true }) })).status).toBe(401);
  });
  it("400s unless accept is exactly true, without touching the database", async () => {
    setDb({});
    for (const body of [{}, { accept: "true" }, { accept: false }]) {
      const r = await req("/enrol", { method: "POST", headers: { Authorization: "Bearer t" }, body: JSON.stringify(body) });
      expect(r.status).toBe(400);
    }
    expect(calls.length).toBe(0);
  });
  it("creates the enrolment, emails once, returns reference and a Stripe link carrying the enrolment id", async () => {
    setDb({ coaching_enroll: () => row() });
    const r = await req("/enrol", { method: "POST", headers: { Authorization: "Bearer t" }, body: JSON.stringify({ accept: true }) });
    expect(r.status).toBe(200);
    const j: any = await r.json();
    expect(j.enrolment.reference).toBe("ICC-ABC234");
    expect(j.pay.stripe_url).toContain("buy.stripe.com");
    expect(j.pay.stripe_url).toContain("client_reference_id=11111111-2222-3333-4444-555555555555");
    expect(j.pay.stripe_url).toContain("prefilled_email=ada%40example.com");
    expect(calls[0].args).toMatchObject({ p_terms_version: "v1" });
    expect(sent.length).toBe(1);
    expect(sent[0].to).toBe("ada@example.com");
  });
  it("withholds the card link until the Stripe webhook secret is configured (payments would go unrecorded)", async () => {
    setDb({ coaching_enroll: () => row() });
    const noSecret = { ...env, STRIPE_WEBHOOK_SECRET: undefined } as any;
    const a = new Hono<any>();
    a.route("/coaching", coaching);
    const r = await a.request("/coaching/enrol", { method: "POST", headers: { Authorization: "Bearer t" }, body: JSON.stringify({ accept: true }) }, noSecret);
    const j: any = await r.json();
    expect(j.pay.stripe_url).toBeNull();
    expect(j.pay.reference).toBe("ICC-ABC234");
    setDb({ coaching_my_enrolments: () => [row({ outcome: "ok", consent_token: null })] });
    const m: any = await (await a.request("/coaching/me", { headers: { Authorization: "Bearer t" } }, noSecret)).json();
    expect(m.enrolments[0].pay_stripe_url).toBeNull();
  });
  it("does not email again for an existing enrolment", async () => {
    setDb({ coaching_enroll: () => row({ outcome: "existing" }) });
    await req("/enrol", { method: "POST", headers: { Authorization: "Bearer t" }, body: JSON.stringify({ accept: true }) });
    expect(sent.length).toBe(0);
  });
});

describe("GET /coaching/me and /terms", () => {
  it("returns own enrolments with a pay link only while unpaid", async () => {
    setDb({ coaching_my_enrolments: () => [row({ outcome: "ok", consent_token: null }), row({ outcome: "ok", terms_version: "v0", paid_at: "2026-11-01T00:00:00Z", consent_token: null })] });
    const j: any = await (await req("/me", { headers: { Authorization: "Bearer t" } })).json();
    expect(j.enrolments[0].pay_stripe_url).toContain("buy.stripe.com");
    expect(j.enrolments[1].pay_stripe_url).toBeNull();
    expect(JSON.stringify(j)).not.toContain("tok123");
  });
  it("serves the terms publicly", async () => {
    const j: any = await (await req("/terms")).json();
    expect(j.version).toBe("v1");
    expect(j.services).toContain("UK opportunities bulletin");
  });
});

describe("POST /coaching/stripe-webhook", () => {
  it("400s on a bad signature and calls nothing", async () => {
    setDb({});
    const r = await req("/stripe-webhook", { method: "POST", body: stripeBody(), headers: { "stripe-signature": "t=1,v1=bad" } });
    expect(r.status).toBe(400);
    expect(calls.length).toBe(0);
  });
  it("400s on a stale timestamp", async () => {
    setDb({});
    const r = await req("/stripe-webhook", signed(stripeBody(), Math.floor(Date.now() / 1000) - 3600));
    expect(r.status).toBe(400);
    expect(calls.length).toBe(0);
  });
  it("records payment with checkbox consent and emails the final document once", async () => {
    setDb({
      coaching_stripe_paid: () => row({ outcome: "paid_consented" }),
      coaching_claim_final_for: () => [final()],
    });
    const r = await req("/stripe-webhook", signed(stripeBody()));
    expect(r.status).toBe(200);
    expect(calls[0].args).toMatchObject({ p_secret: SECRET, p_session_id: "cs_1", p_amount: 49900, p_terms_accepted: true });
    expect(sent.map((s) => s.to).sort()).toEqual(["ada@example.com", "info@icareltd.com"]);
    expect(sent[0].html).toContain("£499.00");
  });
  it("treats a replayed session as a no-op (no email)", async () => {
    setDb({ coaching_stripe_paid: () => row({ outcome: "duplicate" }) });
    const r = await req("/stripe-webhook", signed(stripeBody()));
    expect(r.status).toBe(200);
    expect(sent.length).toBe(0);
  });
  it("asks for confirmation when Stripe consent was not ticked", async () => {
    setDb({ coaching_stripe_paid: () => row({ outcome: "paid_awaiting_consent", paid_at: "2026-12-02T09:00:00Z", amount_pennies: 49900 }) });
    await req("/stripe-webhook", signed(stripeBody({ consent: null })));
    expect(calls[0].args.p_terms_accepted).toBe(false);
    expect(sent.length).toBe(1);
    expect(sent[0].html).toContain("/career-coaching/confirm/tok123");
  });
  it("alerts the founder about an orphan payment and still returns 200", async () => {
    setDb({ coaching_stripe_paid: () => ({ ...row({ outcome: "orphan", email: "who@x.test", amount_pennies: 49900 }) }) });
    const r = await req("/stripe-webhook", signed(stripeBody({ client_reference_id: null })));
    expect(r.status).toBe(200);
    expect(sent.length).toBe(1);
    expect(sent[0].to).toBe("info@icareltd.com");
    expect(sent[0].subject.toLowerCase()).toContain("without");
  });
  it("flags a wrong amount to the founder and sends no final document", async () => {
    setDb({ coaching_stripe_paid: () => row({ outcome: "amount_mismatch", amount_pennies: 100 }) });
    await req("/stripe-webhook", signed(stripeBody({ amount_total: 100 })));
    expect(sent.map((s) => s.to)).toEqual(["info@icareltd.com"]);
    expect(calls.find((c) => c.fn === "coaching_claim_final_for")).toBeUndefined();
  });
  it("ignores other event types and unpaid sessions", async () => {
    setDb({});
    const other = JSON.stringify({ id: "e", type: "customer.created", data: { object: {} } });
    expect((await req("/stripe-webhook", signed(other))).status).toBe(200);
    expect((await req("/stripe-webhook", signed(stripeBody({ payment_status: "unpaid" })))).status).toBe(200);
    expect(calls.length).toBe(0);
  });
  it("releases the final-document claim if the email fails, still 200", async () => {
    emailOk = false;
    setDb({ coaching_stripe_paid: () => row({ outcome: "paid_consented" }), coaching_claim_final_for: () => [final()], coaching_release_final: () => null });
    const r = await req("/stripe-webhook", signed(stripeBody()));
    expect(r.status).toBe(200);
    expect(calls.some((c) => c.fn === "coaching_release_final")).toBe(true);
  });
});

describe("consent by token", () => {
  it("404s an unknown token without hints", async () => {
    setDb({ coaching_consent_lookup: () => [{ state: "not_found", needs_acceptance: false, account_id: null, reference: null, full_name: null }] });
    const r = await req("/consent/nope");
    expect(r.status).toBe(404);
    expect(await r.text()).not.toContain("tok");
  });
  it("returns state for a valid token", async () => {
    setDb({ coaching_consent_lookup: () => [{ state: "awaiting", needs_acceptance: false, account_id: "a1", reference: "ICC-ABC234", full_name: "Ada Lovelace" }] });
    const j: any = await (await req("/consent/tok123")).json();
    expect(j).toMatchObject({ state: "awaiting", needs_acceptance: false, reference: "ICC-ABC234", first_name: "Ada" });
    expect(j.account_id).toBeUndefined();
  });
  it("confirms, then emails the final document once", async () => {
    setDb({ coaching_confirm_consent: () => row({ outcome: "confirmed" }), coaching_claim_final_for: () => [final({ consent_source: "email_confirmation" })] });
    const r = await req("/consent/tok123", { method: "POST", body: JSON.stringify({ start_now: true }) });
    expect(r.status).toBe(200);
    expect(sent.length).toBe(2);
  });
  it("claims and sends the final document with the anonymous client even when the customer is signed in", async () => {
    setDb({ coaching_confirm_consent: () => row({ outcome: "confirmed" }), coaching_claim_final_for: () => [final({ consent_source: "email_confirmation" })] });
    const r = await req("/consent/tok123", { method: "POST", headers: { Authorization: "Bearer cust" }, body: JSON.stringify({ accept: true, start_now: true }) });
    expect(r.status).toBe(200);
    expect(calls.find((c) => c.fn === "coaching_confirm_consent")!.auth).toBe("Bearer cust");
    const claim = calls.find((c) => c.fn === "coaching_claim_final_for")!;
    expect(claim.auth).toBeUndefined(); // secret-gated functions are granted to anon only
    expect(sent.length).toBe(2);
  });
  it("a second use reports already confirmed and sends nothing", async () => {
    setDb({ coaching_confirm_consent: () => row({ outcome: "already" }) });
    const r = await req("/consent/tok123", { method: "POST", body: JSON.stringify({ start_now: true }) });
    expect(r.status).toBe(200);
    expect(((await r.json()) as any).state).toBe("done");
    expect(sent.length).toBe(0);
  });
  it("maps wrong_account to 403, incomplete to 400, not_paid to 409, not_found to 404", async () => {
    for (const [outcome, status] of [["wrong_account", 403], ["incomplete", 400], ["not_paid", 409], ["not_found", 404]] as const) {
      setDb({ coaching_confirm_consent: () => row({ outcome }) });
      const r = await req("/consent/tok123", { method: "POST", body: JSON.stringify({ start_now: true }) });
      expect(r.status, outcome).toBe(status);
    }
    expect(sent.length).toBe(0);
  });
});

describe("GET /coaching/agreement", () => {
  it("401s without a bearer token", async () => {
    setDb({});
    expect((await req("/agreement")).status).toBe(401);
  });
  it("returns the escaped document for the latest paid and consented enrolment", async () => {
    setDb({
      coaching_my_enrolments: () => [
        row({ outcome: "ok", terms_version: "v2", full_name: "<b>Ada</b>" }),
        row({ outcome: "ok", paid_at: "2026-12-02T09:00:00Z", amount_pennies: 49900, payment_method: "bank_transfer", consent_at: "2026-12-02T10:00:00Z", consent_source: "email_confirmation", full_name: "<b>Ada</b>" }),
      ],
    });
    const r = await req("/agreement", { headers: { Authorization: "Bearer t" } });
    expect(r.status).toBe(200);
    const j: any = await r.json();
    expect(j.html).toContain("ICC-ABC234");
    expect(j.html).toContain("£499.00");
    expect(j.html).not.toContain("<b>Ada</b>");
  });
  it("404s when nothing is both paid and confirmed", async () => {
    setDb({ coaching_my_enrolments: () => [row({ outcome: "ok" })] });
    expect((await req("/agreement", { headers: { Authorization: "Bearer t" } })).status).toBe(404);
  });
});
