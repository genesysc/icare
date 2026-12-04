-- =============================================================================
-- 0070 — Network discoverability, separate from employer visibility
-- (founder, 2026-12-04, "option A").
--
-- Until now every member-to-member feature (Discover, connection requests,
-- peer photos, member profile pages) required candidates.is_published, the SAME
-- flag as "Findable by employers", which only finished profiles can set. That
-- hid 28 of 38 members (everyone who hadn't finished onboarding) from the
-- Network. This adds a SEPARATE setting, candidates.peer_discoverable
-- (default on), that governs only the candidate-to-candidate Network:
--   * Employer visibility is untouched: candidate_search, candidate_post_search,
--     the employer RLS policies and the registrations/feed views still use
--     is_published exactly as before.
--   * A member can turn Network visibility off on /visibility.
--   * Closed accounts and members with no name are never listed.
--   * Someone who switches it off stays visible to members they are already
--     connected to (or have a pending request with), so existing connections and
--     message threads keep working.
--   * An unfinished profile shows only what the member entered themselves (name,
--     headline, town, profession, current job); "About" is shown only once
--     published, and experience/skills/qualifications/registrations stay behind
--     the existing published-only rules. The DBS-derived identity tick in Discover
--     is likewise shown for published members only.
-- Create-only: no drops or deletes (the policy is changed with ALTER POLICY).
-- Rollback: set peer_discoverable = false for everyone, or restore the 0047-era
-- definitions of candidate_discover / candidate_peer_profile.
-- =============================================================================

alter table public.candidates
  add column if not exists peer_discoverable boolean not null default true;

-- Preserve today's visibility for the one unpublished seeded test account, so a
-- fake member doesn't suddenly appear in real members' Discover.
update public.candidates c
   set peer_discoverable = false
  from public.accounts a
 where a.id = c.id
   and a.email::text ilike '%@icare-test.invalid'
   and not c.is_published;

-- Single place that answers "may other members see/contact this member?".
-- SECURITY DEFINER for the same reason as candidate_is_published (0029): the
-- caller's own RLS on candidates would otherwise hide the row.
create or replace function public.candidate_peer_discoverable(p_candidate_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select c.peer_discoverable
            and a.status = 'active'
            and btrim(coalesce(a.full_name, '')) <> ''
       from candidates c
       join accounts a on a.id = c.id
      where c.id = p_candidate_id),
    false)
    -- Network facts are for members only: an employer calling this RPC directly
    -- learns nothing about a member's Network visibility.
    and current_role_is('candidate'::account_role);
$$;

revoke execute on function public.candidate_peer_discoverable(uuid) from public, anon;
grant execute on function public.candidate_peer_discoverable(uuid) to authenticated;

-- "May the CALLER see this member?" = discoverable, OR an existing/pending
-- connection with the caller (so opting out never strands current connections),
-- and in both cases the account must be active and named. Matches the
-- candidate_discover / candidate_peer_profile views exactly; used by the peer
-- photo route. Connection REQUESTS deliberately keep the stricter
-- candidate_peer_discoverable rule above, so nobody can start a new connection
-- with a member who opted out.
create or replace function public.candidate_peer_visible(p_candidate_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select a.status = 'active'
            and btrim(coalesce(a.full_name, '')) <> ''
            and (c.peer_discoverable
                 or exists (select 1
                              from connections k
                             where k.status in ('pending', 'accepted')
                               and ((k.requester_id = auth.uid() and k.addressee_id = c.id)
                                 or (k.addressee_id = auth.uid() and k.requester_id = c.id))))
       from candidates c
       join accounts a on a.id = c.id
      where c.id = p_candidate_id),
    false)
    and current_role_is('candidate'::account_role);
$$;

revoke execute on function public.candidate_peer_visible(uuid) from public, anon;
grant execute on function public.candidate_peer_visible(uuid) to authenticated;

create or replace view public.candidate_discover as
 SELECT c.id,
    c.headline,
    c.town,
    c.availability,
    p.name AS primary_profession,
    a.full_name,
    c.photo_path IS NOT NULL AS has_photo,
    -- DBS-derived identity tick: published members only. An unfinished member's
    -- verification status is not something they chose to show other members.
    CASE WHEN c.is_published THEN c.right_to_work <> 'not_stated'::right_to_work AND dbs.certificate_number IS NOT NULL AND dbs.reviewed_at IS NOT NULL ELSE false END AS identity_verified,
    eh.job_title AS current_job_title,
    eh.employer AS current_employer,
    ( SELECT conn.status
           FROM connections conn
          WHERE (conn.status = ANY (ARRAY['pending'::text, 'accepted'::text])) AND (conn.requester_id = auth.uid() AND conn.addressee_id = c.id OR conn.addressee_id = auth.uid() AND conn.requester_id = c.id)
         LIMIT 1) AS connection_status,
    ( SELECT conn.requester_id
           FROM connections conn
          WHERE (conn.status = ANY (ARRAY['pending'::text, 'accepted'::text])) AND (conn.requester_id = auth.uid() AND conn.addressee_id = c.id OR conn.addressee_id = auth.uid() AND conn.requester_id = c.id)
         LIMIT 1) AS connection_requester_id,
    ( SELECT conn.id
           FROM connections conn
          WHERE (conn.status = ANY (ARRAY['pending'::text, 'accepted'::text])) AND (conn.requester_id = auth.uid() AND conn.addressee_id = c.id OR conn.addressee_id = auth.uid() AND conn.requester_id = c.id)
         LIMIT 1) AS connection_id
   FROM candidates c
     JOIN accounts a ON a.id = c.id
     LEFT JOIN candidate_professions cpr ON cpr.candidate_id = c.id AND cpr.is_primary
     LEFT JOIN professions p ON p.id = cpr.profession_id
     LEFT JOIN dbs_records dbs ON dbs.candidate_id = c.id
     LEFT JOIN LATERAL ( SELECT eh2.job_title,
            eh2.employer
           FROM employment_history eh2
          WHERE eh2.candidate_id = c.id AND eh2.is_current
          ORDER BY eh2.started_on DESC
         LIMIT 1) eh ON true
  WHERE current_role_is('candidate'::account_role)
    AND a.status = 'active'
    AND btrim(coalesce(a.full_name, '')) <> ''
    AND (c.peer_discoverable
         OR EXISTS ( SELECT 1
                       FROM public.connections k
                      WHERE k.status = ANY (ARRAY['pending'::text, 'accepted'::text])
                        AND (k.requester_id = auth.uid() AND k.addressee_id = c.id
                             OR k.addressee_id = auth.uid() AND k.requester_id = c.id)));

create or replace view public.candidate_peer_profile as
 SELECT c.id,
    a.full_name,
    c.photo_path IS NOT NULL AS has_photo,
    c.headline,
    CASE WHEN c.is_published THEN c.about END AS about,
    c.town,
    c.availability,
    p.name AS primary_profession,
    eh.job_title AS current_job_title,
    eh.employer AS current_employer,
    ( SELECT conn.status
           FROM connections conn
          WHERE (conn.status = ANY (ARRAY['pending'::text, 'accepted'::text])) AND (conn.requester_id = auth.uid() AND conn.addressee_id = c.id OR conn.addressee_id = auth.uid() AND conn.requester_id = c.id)
         LIMIT 1) AS connection_status,
    ( SELECT conn.requester_id
           FROM connections conn
          WHERE (conn.status = ANY (ARRAY['pending'::text, 'accepted'::text])) AND (conn.requester_id = auth.uid() AND conn.addressee_id = c.id OR conn.addressee_id = auth.uid() AND conn.requester_id = c.id)
         LIMIT 1) AS connection_requester_id,
    ( SELECT conn.id
           FROM connections conn
          WHERE (conn.status = ANY (ARRAY['pending'::text, 'accepted'::text])) AND (conn.requester_id = auth.uid() AND conn.addressee_id = c.id OR conn.addressee_id = auth.uid() AND conn.requester_id = c.id)
         LIMIT 1) AS connection_id
   FROM candidates c
     JOIN accounts a ON a.id = c.id
     LEFT JOIN candidate_professions cpr ON cpr.candidate_id = c.id AND cpr.is_primary
     LEFT JOIN professions p ON p.id = cpr.profession_id
     LEFT JOIN LATERAL ( SELECT eh2.job_title,
            eh2.employer
           FROM employment_history eh2
          WHERE eh2.candidate_id = c.id AND eh2.is_current
          ORDER BY eh2.started_on DESC
         LIMIT 1) eh ON true
  WHERE current_role_is('candidate'::account_role)
    AND a.status = 'active'
    AND btrim(coalesce(a.full_name, '')) <> ''
    AND (c.peer_discoverable
         OR EXISTS ( SELECT 1
                       FROM public.connections k
                      WHERE k.status = ANY (ARRAY['pending'::text, 'accepted'::text])
                        AND (k.requester_id = auth.uid() AND k.addressee_id = c.id
                             OR k.addressee_id = auth.uid() AND k.requester_id = c.id)));

alter policy connections_requester_insert on public.connections
  with check (
    requester_id = auth.uid()
    and current_role_is('candidate'::account_role)
    and candidate_peer_discoverable(addressee_id)
  );
