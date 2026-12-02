import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const sql = readFileSync("supabase/migrations/20261202100000_0069_coaching_enrolments.sql", "utf8");
const lower = sql.toLowerCase();
const fnBlocks = sql.split(/create or replace function /i).slice(1);
const fn = (name: string) => {
  const b = fnBlocks.find((x) => x.startsWith(`public.${name}(`) || x.startsWith(`${name}(`));
  if (!b) throw new Error(`function ${name} not found`);
  return b;
};

describe("migration 0069 coaching_enrolments", () => {
  it("enables RLS on both tables and defines no client policies", () => {
    expect(lower).toContain("alter table public.coaching_enrolments enable row level security");
    expect(lower).toContain("alter table public.coaching_orphan_payments enable row level security");
    expect(lower).not.toContain("create policy");
  });

  it("is create-only", () => {
    expect(lower).not.toMatch(/\bdrop\s+(table|column|function)/);
    expect(lower).not.toMatch(/\bdelete\s+from\b/);
    expect(lower).not.toMatch(/\btruncate\b/);
  });

  it("makes every function security definer with a pinned search_path", () => {
    expect(fnBlocks.length).toBeGreaterThanOrEqual(12);
    for (const b of fnBlocks) {
      const name = b.slice(0, 40);
      expect(b.toLowerCase(), name).toContain("security definer");
      expect(b.toLowerCase(), name).toContain("set search_path = public");
    }
  });

  it("gates admin functions on is_app_admin()", () => {
    for (const n of ["admin_coaching_list", "admin_coaching_mark_paid", "admin_coaching_manual_trigger"]) {
      expect(fn(n), n).toContain("is_app_admin()");
    }
  });

  it("gates machine functions on the shared app_secrets secret", () => {
    for (const n of ["coaching_stripe_paid", "coaching_claim_reminders", "coaching_claim_final", "coaching_claim_final_for", "coaching_release_final"]) {
      expect(fn(n), n).toContain("coaching_check_secret(p_secret)");
    }
    expect(fn("coaching_check_secret")).toContain("app_secrets");
    expect(fn("coaching_check_secret")).toContain("news_ingest_secret");
  });

  it("requires a signed-in matching account to accept via the consent token", () => {
    const b = fn("coaching_confirm_consent");
    expect(b).toContain("auth.uid()");
    expect(b).toContain("wrong_account");
  });

  it("enforces one row per account per terms version and unique tokens/references", () => {
    expect(lower).toContain("unique (account_id, terms_version)");
    expect(lower).toContain("consent_token");
    expect(lower).toMatch(/reference\s+text not null unique/);
    expect(lower).toMatch(/stripe_session_id\s+text unique/);
  });

  it("never hands out the admin-only consent token to the customer listing", () => {
    expect(fn("coaching_my_enrolments")).toContain("null::text");
  });

  it("never returns the consent token from admin functions (admin must not consent for the customer)", () => {
    for (const n of ["admin_coaching_mark_paid", "admin_coaching_manual_trigger", "admin_coaching_resolve_mismatch"]) {
      expect(fn(n), n).toContain("coaching_result_no_token(");
      expect(fn(n), n).not.toContain("coaching_result_for(");
    }
    expect(fn("coaching_result_no_token")).toContain("consent_token := null");
  });

  it("hands the token to the Worker only through a secret-gated function granted to anon alone", () => {
    expect(fn("coaching_token_for")).toContain("coaching_check_secret(p_secret)");
    expect(lower).toContain("grant execute on function public.coaching_token_for(text, uuid) to anon;");
  });

  it("separates amount-mismatch rows from active and lets admin resolve them", () => {
    const list = fn("admin_coaching_list");
    expect(list.indexOf("mismatch_review")).toBeGreaterThan(-1);
    expect(list.indexOf("mismatch_review")).toBeLessThan(list.indexOf("'active'"));
    expect(fn("admin_coaching_resolve_mismatch")).toContain("is_app_admin()");
  });
});
