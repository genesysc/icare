-- =============================================================================
-- 0067 — Admin portal (/admin), phase 1: read-only member and application
-- views plus approve/decline of jobs-board access requests.
--
-- Same model as 0065: no service key. Every function is SECURITY DEFINER and
-- starts with an is_app_admin() check (fails closed with 42501), so a
-- signed-in non-admin gets 'forbidden' and nothing else. Create-only: no
-- drops or deletes.
-- =============================================================================

create or replace function admin_overview()
returns table (
  members integer, members_onboarded integer, members_published integer,
  access_requested integer, access_approved integer, access_declined integer,
  open_jobs integer, applications_new integer, waitlist integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_app_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select
    (select count(*)::int from accounts where role = 'candidate' and status = 'active'),
    (select count(*)::int from candidates c join accounts a on a.id = c.id where c.onboarding_done and a.status = 'active'),
    (select count(*)::int from candidates c join accounts a on a.id = c.id where c.is_published and a.status = 'active'),
    (select count(*)::int from jobs_board_access where status = 'requested'),
    (select count(*)::int from jobs_board_access where status = 'approved'),
    (select count(*)::int from jobs_board_access where status = 'declined'),
    (select count(*)::int from sponsored_jobs where status = 'open'),
    (select count(*)::int from sponsored_job_applications where status = 'new'),
    (select count(*)::int from waitlist);
end;
$$;

create or replace function admin_members(p_q text default null, p_limit integer default 50, p_offset integer default 0)
returns table (
  id uuid, role text, full_name text, email text, phone text, status text,
  created_at timestamptz, last_active_at timestamptz, town text,
  onboarding_done boolean, onboarding_step integer, completeness integer, is_published boolean,
  jobs_access text, jobs_access_requested_at timestamptz, total bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q text := nullif(btrim(p_q), '');
begin
  if not is_app_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select a.id, a.role::text, a.full_name, a.email::text, a.phone, a.status::text,
         a.created_at, a.last_active_at, c.town,
         coalesce(c.onboarding_done, false), c.onboarding_step, c.completeness, coalesce(c.is_published, false),
         j.status, j.requested_at,
         count(*) over ()
    from accounts a
    left join candidates c on c.id = a.id
    left join jobs_board_access j on j.candidate_id = a.id
   where v_q is null or a.full_name ilike '%' || v_q || '%' or a.email::text ilike '%' || v_q || '%'
   order by a.created_at desc
   limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end;
$$;

create or replace function admin_access_requests(p_status text default null)
returns table (
  candidate_id uuid, full_name text, email text, town text, status text,
  requested_at timestamptz, decided_at timestamptz, onboarding_done boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_app_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select j.candidate_id, a.full_name, a.email::text, c.town, j.status,
         j.requested_at, j.decided_at, coalesce(c.onboarding_done, false)
    from jobs_board_access j
    join accounts a on a.id = j.candidate_id
    left join candidates c on c.id = j.candidate_id
   where p_status is null or j.status = p_status
   order by (j.status = 'requested') desc, j.requested_at desc;
end;
$$;

-- Same rules as decide_jobs_access(token) (0062), keyed by member id instead.
-- Approve works from requested or declined; decline only from requested.
-- `changed` is false when nothing moved, so a double-click can't email twice.
create or replace function admin_decide_jobs_access(p_candidate_id uuid, p_approve boolean)
returns table (full_name text, email text, status text, changed boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old text;
  v_new text;
begin
  if not is_app_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select j.status into v_old from jobs_board_access j where j.candidate_id = p_candidate_id;
  if v_old is null then return; end if;

  v_new := case when p_approve then 'approved' else 'declined' end;
  if v_old = v_new or (not p_approve and v_old <> 'requested') then
    v_new := v_old;
  else
    update jobs_board_access set status = v_new, decided_at = now() where candidate_id = p_candidate_id;
  end if;

  return query
  select a.full_name, a.email::text, v_new, (v_new is distinct from v_old)
    from accounts a where a.id = p_candidate_id;
end;
$$;

-- Newest first; no scores or ranking (HANDOVER non-negotiable #5).
create or replace function admin_applications(p_limit integer default 200)
returns table (
  id uuid, created_at timestamptz, status text, note text,
  job_id uuid, job_title text, employer_name text,
  candidate_id uuid, full_name text, email text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_app_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select p.id, p.created_at, p.status, p.note, p.job_id, s.title, s.employer_name,
         p.candidate_id, a.full_name, a.email::text
    from sponsored_job_applications p
    join sponsored_jobs s on s.id = p.job_id
    join accounts a on a.id = p.candidate_id
   order by p.created_at desc
   limit least(greatest(p_limit, 1), 500);
end;
$$;

revoke all on function admin_overview, admin_members, admin_access_requests,
  admin_decide_jobs_access, admin_applications from public, anon;
grant execute on function admin_overview() to authenticated;
grant execute on function admin_members(text, integer, integer) to authenticated;
grant execute on function admin_access_requests(text) to authenticated;
grant execute on function admin_decide_jobs_access(uuid, boolean) to authenticated;
grant execute on function admin_applications(integer) to authenticated;
