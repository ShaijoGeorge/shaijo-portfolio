-- M5.3 Migration 0004: Admin allowlist helper, minimum schema/function grants,
-- table-level RLS policies, and direct browser write revocations.

-- Minimal schema access for internal private helpers: authenticated needs USAGE solely to
-- evaluate private.is_portfolio_admin() inside RLS policies; anon has zero access.
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- Returns true iff the current authenticated caller exists in public.portfolio_admins.
-- Narrowly scoped SECURITY DEFINER prevents non-owners from reading the allowlist directly.
CREATE OR REPLACE FUNCTION private.is_portfolio_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.portfolio_admins pa
     WHERE pa.user_id = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION private.is_portfolio_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_portfolio_admin() TO authenticated, service_role;

-- Ensure existing internal trigger helpers in private cannot be invoked directly by PUBLIC or anon.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_portfolio_admin() TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO service_role;

-- Revoke default public/anon access and all direct client write privileges on all nine tables.
-- Authenticated writes will be routed through narrowly scoped RPCs in later milestones.
REVOKE ALL ON TABLE
  public.portfolio_admins,
  public.content_items,
  public.content_revisions,
  public.project_revision_skills,
  public.skill_category_memberships,
  public.content_slug_redirects,
  public.content_audit_events,
  public.media_assets,
  public.content_revision_media
FROM PUBLIC, anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE
  public.portfolio_admins,
  public.content_items,
  public.content_revisions,
  public.project_revision_skills,
  public.skill_category_memberships,
  public.content_slug_redirects,
  public.content_audit_events,
  public.media_assets,
  public.content_revision_media
FROM authenticated;

GRANT SELECT ON TABLE
  public.portfolio_admins,
  public.content_items,
  public.content_revisions,
  public.project_revision_skills,
  public.skill_category_memberships,
  public.content_slug_redirects,
  public.content_audit_events,
  public.media_assets,
  public.content_revision_media
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER, TRUNCATE ON TABLE
  public.portfolio_admins,
  public.content_items,
  public.content_revisions,
  public.project_revision_skills,
  public.skill_category_memberships,
  public.content_slug_redirects,
  public.content_audit_events,
  public.media_assets,
  public.content_revision_media
TO service_role;

-- Enable Row Level Security on every application table.
ALTER TABLE public.portfolio_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_revision_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skill_category_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_slug_redirects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_revision_media ENABLE ROW LEVEL SECURITY;

-- Owner-only SELECT policies. Non-owners and unauthenticated callers are denied all direct reads.
CREATE POLICY portfolio_admins_owner_select
  ON public.portfolio_admins
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_portfolio_admin()));

CREATE POLICY content_items_owner_select
  ON public.content_items
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_portfolio_admin()));

CREATE POLICY content_revisions_owner_select
  ON public.content_revisions
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_portfolio_admin()));

CREATE POLICY project_revision_skills_owner_select
  ON public.project_revision_skills
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_portfolio_admin()));

CREATE POLICY skill_category_memberships_owner_select
  ON public.skill_category_memberships
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_portfolio_admin()));

CREATE POLICY content_slug_redirects_owner_select
  ON public.content_slug_redirects
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_portfolio_admin()));

CREATE POLICY content_audit_events_owner_select
  ON public.content_audit_events
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_portfolio_admin()));

CREATE POLICY media_assets_owner_select
  ON public.media_assets
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_portfolio_admin()));

CREATE POLICY content_revision_media_owner_select
  ON public.content_revision_media
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_portfolio_admin()));
