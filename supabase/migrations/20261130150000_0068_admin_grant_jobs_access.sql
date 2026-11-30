-- =============================================================================
-- 0068 — Admin can give a member jobs-board access without a finished profile
-- (founder, 2026-11-30).
--
-- Before: candidate_jobs_access() = finished profile AND approved (0062), and
-- only members who had a finished profile could even request access.
-- Now: approved AND (finished profile OR profile_waived). profile_waived is set
-- only by admin_set_jobs_access(), which is gated by is_app_admin(). A member
-- cannot set it for themselves: jobs_board_access has no client policies, and
-- request_jobs_access() still needs a finished profile.
--
-- Create-only (no drops or deletes). Revoking marks the row 'declined' rather
-- than deleting it, so there is a record of who had access and who removed it.
-- =============================================================================

alter table jobs_board_access
  add column if not exists profile_waived boolean not null default false,
  add column if not exists granted_by uuid;

create or replace function candidate_jobs_access()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from jobs_board_access j
     where j.candidate_id = auth.uid()
       and j.status = 'approved'
       and (j.profile_waived or candidate_onboarding_done())
  );
$$;

-- Grant or remove access for one member. Candidates only; closed accounts can't
-- be granted. Returns nothing if there is nothing to remove.
-- changed   : false when nothing moved (already granted / already removed)
-- had_request: the member had asked for access themselves (wording of the email)
create or replace function admin_set_jobs_access(p_candidate_id uuid, p_grant boolean)
returns table (full_name text, email text, status text, changed boolean, had_request boolean, profile_waived boolean)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_acc accounts%rowtype;
  v_old text;
  v_requested boolean;
  v_new text;
  v_waive boolean;
begin
  if not is_app_admin() then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_acc from accounts a where a.id = p_candidate_id;
  if not found or v_acc.role::text <> 'candidate' then
    raise exception 'No such member' using errcode = 'P0002';
  end if;

  -- v_requested: the member asked for access themselves (an admin grant leaves granted_by set).
  select j.status, (j.granted_by is null) into v_old, v_requested
    from jobs_board_access j where j.candidate_id = p_candidate_id;

  if p_grant then
    if v_acc.status::text <> 'active' then
      raise exception 'This account is closed' using errcode = '22023';
    end if;
    v_new := 'approved';
    v_waive := not coalesce((select c.onboarding_done from candidates c where c.id = p_candidate_id), false);
    insert into jobs_board_access (candidate_id, status, decided_at, claimed_at, notified_at, profile_waived, granted_by)
    values (p_candidate_id, 'approved', now(), now(), now(), v_waive, auth.uid())
    on conflict (candidate_id) do update
      set status = 'approved',
          decided_at = case when jobs_board_access.status = 'approved' then jobs_board_access.decided_at else now() end,
          profile_waived = jobs_board_access.profile_waived or excluded.profile_waived,
          granted_by = coalesce(jobs_board_access.granted_by, excluded.granted_by),
          notified_at = coalesce(jobs_board_access.notified_at, now());
  else
    if v_old is null then return; end if;
    v_new := 'declined';
    update jobs_board_access
       set status = 'declined', decided_at = now(), profile_waived = false
     where candidate_id = p_candidate_id and status <> 'declined';
  end if;

  return query
  select v_acc.full_name, v_acc.email::text, v_new,
         (v_old is distinct from v_new),
         coalesce(v_requested, false),
         coalesce((select j.profile_waived from jobs_board_access j where j.candidate_id = p_candidate_id), false);
end;
$$;

revoke all on function admin_set_jobs_access from public, anon;
grant execute on function admin_set_jobs_access(uuid, boolean) to authenticated;
