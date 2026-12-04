import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const sql = readFileSync("supabase/migrations/20261204120000_0070_network_discoverability.sql", "utf8");
const lower = sql.toLowerCase();
const section = (startMarker: string, endMarker?: string) => {
  const a = lower.indexOf(startMarker.toLowerCase());
  if (a < 0) throw new Error(`missing: ${startMarker}`);
  const b = endMarker ? lower.indexOf(endMarker.toLowerCase(), a + 10) : lower.length;
  return lower.slice(a, b < 0 ? undefined : b);
};

describe("migration 0070 network discoverability", () => {
  it("adds a separate, default-on peer_discoverable setting", () => {
    expect(lower).toContain("add column if not exists peer_discoverable boolean not null default true");
  });

  it("is create-only: no drops or deletes", () => {
    expect(lower).not.toMatch(/\bdrop\s+(table|column|view|function|policy)/);
    expect(lower).not.toMatch(/\bdelete\s+from\b/);
    expect(lower).not.toMatch(/\btruncate\b/);
  });

  it("keeps the one unpublished test seed hidden (preserves today's visibility)", () => {
    expect(lower).toContain("icare-test.invalid");
    expect(lower).toMatch(/set peer_discoverable = false/);
  });

  it("Discover no longer requires is_published but still needs an active, named, discoverable (or already connected) member", () => {
    const view = section("create or replace view public.candidate_discover", "create or replace view public.candidate_peer_profile");
    // The WHERE clause (who is listed) must not depend on is_published; the identity tick column may.
    const where = view.slice(view.lastIndexOf("where current_role_is"));
    expect(where).not.toContain("is_published");
    expect(view).toContain("c.peer_discoverable");
    expect(view).toContain("a.status = 'active'");
    expect(view).toContain("btrim(coalesce(a.full_name");
    expect(view).toContain("current_role_is('candidate'::account_role)");
    expect(view).toContain("from public.connections");
  });

  it("the member profile view stops requiring is_published but only shows About once published", () => {
    const view = section("create or replace view public.candidate_peer_profile", "alter policy");
    expect(view).toContain("c.peer_discoverable");
    expect(view).toMatch(/case when c\.is_published then c\.about end as about/);
    expect(view).toContain("a.status = 'active'");
  });

  it("connection requests use the new discoverability rule", () => {
    const policy = section("alter policy connections_requester_insert", ";");
    expect(policy).toContain("candidate_peer_discoverable(addressee_id)");
    expect(policy).not.toContain("candidate_is_published");
  });

  it("the helper is security definer, pinned, and not callable by anon", () => {
    const fn = section("create or replace function public.candidate_peer_discoverable", "create or replace view");
    expect(fn).toContain("security definer");
    expect(fn).toContain("set search_path = public");
    expect(lower).toMatch(/revoke execute on function public\.candidate_peer_discoverable\(uuid\) from public, anon/);
  });

  it("leaves employer-facing objects alone", () => {
    const code = lower.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    for (const name of ["candidate_search", "candidate_post_search", "candidate_read_published", "candidate_peer_registrations", "candidate_peer_feed"]) {
      expect(code, name).not.toContain(name);
    }
  });

  it("hides the DBS-derived identity tick for unpublished members in Discover", () => {
    const view = section("create or replace view public.candidate_discover", "create or replace view public.candidate_peer_profile");
    expect(view).toMatch(/case when c\.is_published then .*dbs\.reviewed_at is not null else false end as identity_verified/s);
  });

  it("adds a 'visible' helper (discoverable OR already connected) for the photo route, and keeps requests on the stricter rule", () => {
    const fn = section("create or replace function public.candidate_peer_visible", "create or replace view");
    expect(fn).toContain("security definer");
    expect(fn).toContain("set search_path = public");
    expect(fn).toContain("c.peer_discoverable");
    expect(fn).toContain("from connections");
    expect(fn).toContain("a.status = 'active'");
    expect(lower).toMatch(/revoke execute on function public\.candidate_peer_visible\(uuid\) from public, anon/);
    const policy = section("alter policy connections_requester_insert", ";");
    expect(policy).toContain("candidate_peer_discoverable(addressee_id)");
    expect(policy).not.toContain("candidate_peer_visible");
  });

  it("both helpers answer false for anyone who is not a candidate (an employer calling the RPC directly learns nothing)", () => {
    for (const name of ["candidate_peer_discoverable", "candidate_peer_visible"]) {
      const fn = section(`create or replace function public.${name}`, "$$;\n\nrevoke");
      expect(fn, name).toContain("current_role_is('candidate'::account_role)");
    }
  });
});
