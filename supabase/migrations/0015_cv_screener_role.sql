-- CV-screener role + who sees screening results.
--
-- Run AFTER 0014_cv_screening_access_area (in a separate run - the enum value
-- must already exist) and 0013_recruitment_access_policies.
-- Safe to re-run: create or replace / drop+create.
--
-- Roles (all through public.access_grants; profiles.is_admin = everything):
--   cv_screening + write = CV screener: fills in their own screener profile
--                          (skills, capacity) and reviews ONLY the CVs
--                          assigned to them. Only screeners get CVs from
--                          "Distribute".
--   recruitment  + read  = recruitment viewer: sees all applications, CVs,
--                          reviews (rated CVs + dashboard).
--   recruitment  + write = recruitment admin (today: department
--                          operational, 0013): also sees screeners' profiles
--                          and progress, distributes CVs, changes statuses.
--
-- Changes against 0013: screening_can_screen() now means the CV-screener role
-- instead of recruitment read, and recruitment read can see all applications
-- and reviews. "All areas" grants (area = null) cover neither recruitment nor
-- cv_screening.
--
-- No screener grants are created here. Make someone a screener with e.g.
--   insert into public.access_grants (area, level, member_id)
--   values ('cv_screening', 'write', '<members_personal.id>');
-- (or project_id / department_slug / membership_type for a whole group).

-- ── 0. "All areas" grants cover neither recruitment nor cv_screening ────
-- Same as 0013, with 'cv_screening' added to the exception.
create or replace function public.member_has_access(
  p_member_id uuid,
  p_area      public.access_area default null,
  p_level     public.access_level default 'read'
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.members_personal m
    join public.access_grants g on true
    where m.id = p_member_id
      and m.status in ('active', 'inactive')
      and (
        p_area is null
        or g.area = p_area
        or (g.area is null and p_area not in ('recruitment', 'cv_screening'))
      )
      and (p_level = 'read' or g.level = 'write')
      and (g.member_id is null or g.member_id = m.id)
      and (g.membership_type is null or exists (
            select 1 from public.member_memberships mm
            where mm.member_id = m.id and mm.membership_type = g.membership_type))
      and (g.department_slug is null or exists (
            select 1 from public.member_projects mp
            where mp.member_id = m.id and mp.department_slug = g.department_slug))
      and (g.project_id is null or exists (
            select 1 from public.member_projects mp
            where mp.member_id = m.id and mp.project_id = g.project_id))
  );
$$;

revoke all on function public.member_has_access(uuid, public.access_area, public.access_level)
  from public, anon, authenticated;

-- ── 1. Permission checks ────────────────────────────────────────────────
-- CV screener (is_admin included through can_access).
create or replace function public.screening_can_screen()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.can_access('cv_screening', 'write');
$$;

-- Sees all applications and reviews: recruitment read (or write, or admin).
create or replace function public.screening_can_view()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.can_access('recruitment', 'read');
$$;

-- screening_can_manage() stays as in 0013: can_access('recruitment', 'write').

-- Same as screening_can_screen(), for ANOTHER user (used by auto-assign:
-- someone whose screener role was taken away gets no new CVs).
create or replace function public.screening_user_can_screen(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = p_user_id), false)
      or coalesce(public.member_has_access(
           (select m.id
              from public.members_personal m
              join auth.users u on lower(u.email) = lower(m.robotum_email)
             where u.id = p_user_id
               and m.robotum_email is not null
             limit 1),
           'cv_screening', 'write'), false);
$$;

revoke all on function public.screening_user_can_screen(uuid) from public, anon, authenticated;
grant execute on function public.screening_can_view() to authenticated;

-- ── 2. Applications + CVs: viewers all, screeners only assigned ones ────
drop policy if exists "applications recruitment read" on public.applications;
create policy "applications recruitment read"
  on public.applications for select
  to authenticated
  using (
    public.screening_can_view()
    or (
      public.screening_can_screen()
      and exists (
        select 1 from public.screening_assignments s
        where s.application_id = applications.id
          and s.reviewer_id = auth.uid()
      )
    )
  );

drop policy if exists "applications cv recruitment read" on storage.objects;
create policy "applications cv recruitment read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'applications-cv'
    and (
      public.screening_can_view()
      or (
        public.screening_can_screen()
        and exists (
          select 1
          from public.applications a
          join public.screening_assignments s on s.application_id = a.id
          where a.cv_path = storage.objects.name
            and s.reviewer_id = auth.uid()
        )
      )
    )
  );

-- ── 3. Assignments + reviews: own (screener) or all (viewer) ────────────
drop policy if exists "assignments read" on public.screening_assignments;
create policy "assignments read"
  on public.screening_assignments for select
  to authenticated
  using (
    (reviewer_id = auth.uid() and public.screening_can_screen())
    or public.screening_can_view()
  );

drop policy if exists "reviews read" on public.screening_reviews;
create policy "reviews read"
  on public.screening_reviews for select
  to authenticated
  using (
    (reviewer_id = auth.uid() and public.screening_can_screen())
    or public.screening_can_view()
  );

-- Screener profiles: unchanged (0011): own profile, or recruitment admins.

-- ── 4. Auto-assign: only people who still have the screener role ───────
-- Same as 0011, plus "and public.screening_user_can_screen(s.user_id)".
create or replace function public.screening_auto_assign(p_round text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app record;
  v_pick uuid;
  v_matched text[];
  v_assigned integer := 0;
  v_unmatched integer := 0;
begin
  if not public.screening_can_manage() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  -- Two people clicking at once must not push anyone over capacity.
  perform pg_advisory_xact_lock(hashtext('screening_auto_assign'));

  for v_app in
    select a.id,
           array_remove(array[
             nullif(trim(a.main_skill_area), ''),
             nullif(trim(a.answers ->> 'secondSkillArea'), '')
           ], null) as areas
      from public.applications a
     where a.round is not distinct from p_round
       and a.status not in ('rejected', 'withdrawn')
       and not exists (
         select 1 from public.screening_assignments s
          where s.application_id = a.id and s.kind = 'hard'
       )
     order by a.created_at
  loop
    v_pick := null;

    select s.user_id into v_pick
      from public.screening_screeners s
      cross join lateral (
        select count(*)::integer as n
          from public.screening_assignments x
          join public.applications xa on xa.id = x.application_id
         where x.reviewer_id = s.user_id
           and x.kind = 'hard'
           and xa.round is not distinct from p_round
      ) load
     where s.active
       and public.screening_user_can_screen(s.user_id)
       and s.capacity > 0
       and load.n < s.capacity
       and s.skill_areas && v_app.areas
     order by load.n::numeric / s.capacity,
              cardinality(array(
                select unnest(s.skill_areas)
                intersect
                select unnest(v_app.areas)
              )) desc,
              random()
     limit 1;

    if v_pick is null then
      v_unmatched := v_unmatched + 1;
    else
      select array(
        select unnest(s.skill_areas) intersect select unnest(v_app.areas)
      ) into v_matched
        from public.screening_screeners s
       where s.user_id = v_pick;

      insert into public.screening_assignments
        (application_id, reviewer_id, kind, matched_areas, source, assigned_by)
      values
        (v_app.id, v_pick, 'hard', v_matched, 'auto', auth.uid());
      v_assigned := v_assigned + 1;
    end if;
  end loop;

  return jsonb_build_object('assigned', v_assigned, 'unmatched', v_unmatched);
end;
$$;

revoke all on function public.screening_auto_assign(text) from public, anon;
grant execute on function public.screening_auto_assign(text) to authenticated;

notify pgrst, 'reload schema';
