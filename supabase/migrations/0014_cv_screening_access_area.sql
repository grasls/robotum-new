-- Adds 'cv_screening' to public.access_area: the CV-screener role.
-- A grant ('cv_screening', 'write') = may fill in a screener profile and
-- review the CVs assigned to them (see 0015).
--
-- Run after 0013_recruitment_access_policies. Safe to re-run.
--
-- Its own file on purpose: Postgres cannot use a new enum value in the same
-- transaction that adds it, so run this file on its own FIRST, then
-- 0015_cv_screener_role.sql right after.
--
-- Between 0014 and 0015 the "all areas" grants (area = null) would count as
-- screeners in the admin nav; 0015 excludes cv_screening from them. Nobody can
-- review anything in between: the screening checks still use 0013's rules.

alter type public.access_area add value if not exists 'cv_screening';

notify pgrst, 'reload schema';
