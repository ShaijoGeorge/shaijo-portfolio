-- M7.2 Migration 0008: Public-read snapshot Storage bucket (portfolio-snapshots)
-- and backward-compatible skill category membership public read RPC.

-- 1. Create public-read JSON snapshot Storage bucket.
-- Direct object reads for known snapshot/manifest paths work over public Storage URLs;
-- object listing and writes/updates/deletes are never open to public clients.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'portfolio-snapshots',
  'portfolio-snapshots',
  true,
  2097152,
  ARRAY['application/json']::text[]
)
ON CONFLICT (id) DO UPDATE
  SET name = EXCLUDED.name,
      public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Restrict bucket metadata inspection strictly to the authenticated portfolio owner.
CREATE POLICY portfolio_snapshots_buckets_owner_select
  ON storage.buckets
  FOR SELECT
  TO authenticated
  USING (
    id = 'portfolio-snapshots'
    AND (SELECT private.is_portfolio_admin())
  );

-- Restrict Storage object listing to the authenticated portfolio owner while keeping
-- public direct object downloads available via public = true and writes/deletes service_role only.
CREATE POLICY portfolio_snapshots_owner_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'portfolio-snapshots'
    AND (SELECT private.is_portfolio_admin())
  );

-- 2. Expose published, enabled, non-archived skill-to-category memberships cleanly
-- alongside the existing 0006 public read RPCs so the published portfolio assembler
-- can reconstruct SkillCategoryItem.skills without direct table access.
CREATE OR REPLACE FUNCTION public.get_published_skill_category_memberships()
RETURNS TABLE (
  skill_item_id uuid,
  category_item_id uuid,
  sort_order integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    scm.skill_item_id,
    scm.category_item_id,
    scm.sort_order
  FROM public.skill_category_memberships scm
  JOIN public.content_items cat
    ON cat.id = scm.category_item_id
  JOIN public.content_items sk
    ON sk.id = scm.skill_item_id
  WHERE cat.content_type = 'skill_category'
    AND cat.published_revision_id IS NOT NULL
    AND cat.published_is_enabled = true
    AND cat.archived_at IS NULL
    AND sk.content_type = 'skill'
    AND sk.published_revision_id IS NOT NULL
    AND sk.published_is_enabled = true
    AND sk.archived_at IS NULL
  ORDER BY
    cat.published_sort_order ASC,
    cat.id ASC,
    scm.sort_order ASC,
    scm.skill_item_id ASC;
$$;

REVOKE ALL ON FUNCTION public.get_published_skill_category_memberships() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_published_skill_category_memberships() TO anon, authenticated, service_role;

COMMENT ON FUNCTION public.get_published_skill_category_memberships() IS
  'Public read-only RPC returning normalized skill-to-category memberships for active published skill categories and skills.';
