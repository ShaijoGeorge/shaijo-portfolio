-- M5.4 Migration 0006: Safe public read RPC interfaces (no direct anon table SELECT required).
-- Exposes only currently published, enabled, unarchived content and promoted public media.

-- Return currently published and publicly enabled content items paired with their published revision payload.
CREATE OR REPLACE FUNCTION public.get_published_content(
  p_content_type text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  content_type text,
  slug text,
  sort_order integer,
  schema_version integer,
  payload jsonb,
  published_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    ci.id,
    ci.content_type,
    ci.published_slug AS slug,
    ci.published_sort_order AS sort_order,
    cr.schema_version,
    cr.payload,
    ci.published_at
  FROM public.content_items ci
  JOIN public.content_revisions cr
    ON cr.id = ci.published_revision_id
   AND cr.content_item_id = ci.id
  WHERE ci.archived_at IS NULL
    AND ci.published_is_enabled = true
    AND ci.published_revision_id IS NOT NULL
    AND (p_content_type IS NULL OR ci.content_type = p_content_type)
  ORDER BY ci.content_type ASC, ci.published_sort_order ASC, ci.id ASC;
$$;

-- Return published skills linked to currently published and enabled project revisions.
CREATE OR REPLACE FUNCTION public.get_published_project_skills()
RETURNS TABLE (
  project_item_id uuid,
  project_slug text,
  skill_item_id uuid,
  sort_order integer,
  skill_schema_version integer,
  skill_payload jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    pci.id AS project_item_id,
    pci.published_slug AS project_slug,
    sci.id AS skill_item_id,
    prs.sort_order,
    scr.schema_version AS skill_schema_version,
    scr.payload AS skill_payload
  FROM public.content_items pci
  JOIN public.project_revision_skills prs
    ON prs.project_revision_id = pci.published_revision_id
  JOIN public.content_items sci
    ON sci.id = prs.skill_item_id
  JOIN public.content_revisions scr
    ON scr.id = sci.published_revision_id
   AND scr.content_item_id = sci.id
  WHERE pci.content_type = 'project'
    AND pci.archived_at IS NULL
    AND pci.published_is_enabled = true
    AND pci.published_revision_id IS NOT NULL
    AND sci.content_type = 'skill'
    AND sci.archived_at IS NULL
    AND sci.published_is_enabled = true
    AND sci.published_revision_id IS NOT NULL
  ORDER BY pci.published_sort_order ASC, pci.id ASC, prs.sort_order ASC, sci.id ASC;
$$;

-- Return public-safe promoted media metadata linked to currently published revisions.
CREATE OR REPLACE FUNCTION public.get_published_content_media()
RETURNS TABLE (
  content_item_id uuid,
  content_type text,
  slug text,
  media_asset_id uuid,
  usage_role text,
  sort_order integer,
  public_object_path text,
  mime_type text,
  byte_size bigint,
  width integer,
  height integer,
  alt_text text,
  caption text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    ci.id AS content_item_id,
    ci.content_type,
    ci.published_slug AS slug,
    ma.id AS media_asset_id,
    crm.usage_role,
    crm.sort_order,
    ma.public_object_path,
    ma.mime_type,
    ma.byte_size,
    ma.width,
    ma.height,
    COALESCE(crm.alt_text_override, ma.default_alt_text) AS alt_text,
    ma.caption
  FROM public.content_items ci
  JOIN public.content_revision_media crm
    ON crm.revision_id = ci.published_revision_id
  JOIN public.media_assets ma
    ON ma.id = crm.media_asset_id
  WHERE ci.archived_at IS NULL
    AND ci.published_is_enabled = true
    AND ci.published_revision_id IS NOT NULL
    AND ma.status = 'public'
    AND ma.public_object_path IS NOT NULL
    AND ma.archived_at IS NULL
    AND ma.deletion_requested_at IS NULL
  ORDER BY ci.content_type ASC, ci.published_sort_order ASC, ci.id ASC, crm.usage_role ASC, crm.sort_order ASC, ma.id ASC;
$$;

-- Return valid published slug redirects, excluding stale, disabled, unpublished, or self-referencing entries.
CREATE OR REPLACE FUNCTION public.get_published_slug_redirects()
RETURNS TABLE (
  content_item_id uuid,
  content_type text,
  old_slug text,
  new_slug text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    r.content_item_id,
    r.content_type,
    r.old_slug,
    r.new_slug
  FROM public.content_slug_redirects r
  JOIN public.content_items ci
    ON ci.id = r.content_item_id
  WHERE ci.archived_at IS NULL
    AND ci.published_is_enabled = true
    AND ci.published_revision_id IS NOT NULL
    AND ci.content_type = r.content_type
    AND r.old_slug <> r.new_slug
    AND r.new_slug = ci.published_slug
    AND r.old_slug <> ci.published_slug
  ORDER BY r.content_type ASC, r.old_slug ASC;
$$;

-- Revoke default PUBLIC execution and grant public read RPCs explicitly.
REVOKE ALL ON FUNCTION public.get_published_content(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_published_project_skills() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_published_content_media() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_published_slug_redirects() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_published_content(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_published_project_skills() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_published_content_media() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_published_slug_redirects() TO anon, authenticated, service_role;
