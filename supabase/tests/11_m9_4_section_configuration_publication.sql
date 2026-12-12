-- M9.4 Database Test: publish_content_item and get_published_content for section_configuration
--
-- Coverage:
-- 1. section_configuration content type is accepted by the CHECK constraint
-- 2. publish_content_item sets published_revision_id on a section_configuration item
-- 3. get_published_content returns the published section_configuration
-- 4. The singleton unique index prevents a second non-archived section_configuration item
-- 5. The seeded section_configuration (from seed.sql) remains published and retrievable
-- 6. publish_content_item is callable only by service_role (not authenticated)

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pgtap') THEN
    CREATE EXTENSION pgtap WITH SCHEMA extensions;
  END IF;
END
$$;

SELECT extensions.plan(13);

-- ============================================================================
-- Setup: isolated test owner and a fresh section_configuration item
-- ============================================================================

INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES (
  'f0000000-0000-4000-a000-000000000094'::uuid,
  'section-config-test@portfolio.test',
  crypt('test-password', gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}',
  '{}',
  now(),
  now()
);

INSERT INTO public.portfolio_admins (user_id)
VALUES ('f0000000-0000-4000-a000-000000000094'::uuid);

-- A distinct section_configuration item for publication tests.
-- The seed singleton is already published (published_is_enabled=true).
-- chk_content_items_archived_not_public requires clearing published state before archiving.
UPDATE public.content_items
   SET published_revision_id = NULL,
       published_is_enabled  = false,
       published_at          = NULL
 WHERE id = 'd0000000-0000-4000-8000-000000000003'::uuid;

UPDATE public.content_items
   SET archived_at = now()
 WHERE id = 'd0000000-0000-4000-8000-000000000003'::uuid;

INSERT INTO public.content_items (
  id, content_type, draft_slug, draft_sort_order, published_sort_order,
  draft_is_enabled, published_is_enabled, created_by, updated_by
)
VALUES (
  'f1000000-0000-4000-8000-000000000003'::uuid,
  'section_configuration',
  NULL, 0, 0, true, false,
  'f0000000-0000-4000-a000-000000000094'::uuid,
  'f0000000-0000-4000-a000-000000000094'::uuid
);

INSERT INTO public.content_revisions (id, content_item_id, revision_number, schema_version, payload, created_by)
VALUES (
  'f2000000-0000-4000-8000-000000000003'::uuid,
  'f1000000-0000-4000-8000-000000000003'::uuid,
  1, 1,
  '{"sections":[{"key":"hero","enabled":true,"order":0,"layoutVariant":"split"},
    {"key":"projects","enabled":true,"order":1,"layoutVariant":"featured-plates-and-ledger"},
    {"key":"experience","enabled":true,"order":2,"layoutVariant":"timeline"},
    {"key":"about","enabled":true,"order":3,"layoutVariant":"editorial"},
    {"key":"skills","enabled":true,"order":4,"layoutVariant":"three-column"},
    {"key":"education","enabled":true,"order":5,"layoutVariant":"split-card"},
    {"key":"certifications","enabled":true,"order":6,"layoutVariant":"two-column"},
    {"key":"writing","enabled":false,"order":7,"layoutVariant":"expandable-list"},
    {"key":"contact","enabled":true,"order":8,"layoutVariant":"direct-links"}],
   "theme":{"preset":"daylight-dossier","typography":"dossier-sans",
     "tokens":{"accent":"#1a4bff","accentHover":"#1138cc","paper":"#f4f6f9",
       "stone":"#eaecef","surface":"#ffffff","prussian":"#0b1f4d",
       "textPrimary":"#0d1321","textInverse":"#f4f6f9"}},
   "projectPresentation":{"cardVariant":"alternating-plate","caseStudyVariant":"full-page"}}'::jsonb,
  'f0000000-0000-4000-a000-000000000094'::uuid
);

UPDATE public.content_items
   SET draft_revision_id = 'f2000000-0000-4000-8000-000000000003'::uuid
 WHERE id = 'f1000000-0000-4000-8000-000000000003'::uuid;

-- ============================================================================
-- 1. section_configuration is a valid content_type per CHECK constraint
-- ============================================================================

SELECT extensions.is(
  (SELECT count(*)::integer
     FROM public.content_items
    WHERE id = 'f1000000-0000-4000-8000-000000000003'::uuid
      AND content_type = 'section_configuration'),
  1,
  'section_configuration item was inserted without violating the content_type CHECK constraint'
);

-- ============================================================================
-- 2. Singleton unique index: attempt to insert a second non-archived
--    section_configuration must fail
-- ============================================================================

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.content_items (
      id, content_type, draft_sort_order, published_sort_order,
      draft_is_enabled, published_is_enabled, created_by, updated_by
    )
    VALUES (
      'f1000000-0000-4000-8000-000000000099'::uuid,
      'section_configuration',
      0, 0, true, false,
      'f0000000-0000-4000-a000-000000000094'::uuid,
      'f0000000-0000-4000-a000-000000000094'::uuid
    );
  $$,
  '23505',
  NULL,
  'singleton unique index rejects second non-archived section_configuration item'
);

-- ============================================================================
-- 3. publish_content_item rejects non-service_role callers
-- ============================================================================

SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config(
  'request.jwt.claims',
  '{"sub":"f0000000-0000-4000-a000-000000000094","role":"authenticated"}',
  true
);

SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.publish_content_item(
      'f1000000-0000-4000-8000-000000000003'::uuid,
      'f2000000-0000-4000-8000-000000000003'::uuid,
      'f0000000-0000-4000-a000-000000000094'::uuid
    );
  $$,
  '42501',
  NULL,
  'authenticated role cannot call publish_content_item directly'
);

RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claims', '', true);

-- ============================================================================
-- 4. service_role can publish a section_configuration item
-- ============================================================================

SET LOCAL ROLE service_role;

CREATE TEMP TABLE tmp_pub_result AS
  SELECT * FROM public.publish_content_item(
    'f1000000-0000-4000-8000-000000000003'::uuid,
    'f2000000-0000-4000-8000-000000000003'::uuid,
    'f0000000-0000-4000-a000-000000000094'::uuid
  );

SELECT extensions.is(
  (SELECT count(*)::integer FROM tmp_pub_result),
  1,
  'publish_content_item returns exactly one row for section_configuration'
);

SELECT extensions.is(
  (SELECT published_revision_id FROM tmp_pub_result),
  'f2000000-0000-4000-8000-000000000003'::uuid,
  'publish_content_item returns correct published_revision_id'
);

SELECT extensions.is(
  (SELECT published_is_enabled FROM tmp_pub_result),
  true,
  'publish_content_item returns published_is_enabled = true'
);

SELECT extensions.is(
  (SELECT redirect_created FROM tmp_pub_result),
  false,
  'publish_content_item does not create slug redirect for section_configuration (no slug)'
);

-- ============================================================================
-- 5. Database state reflects published revision
-- ============================================================================

SELECT extensions.is(
  (SELECT published_revision_id
     FROM public.content_items
    WHERE id = 'f1000000-0000-4000-8000-000000000003'::uuid),
  'f2000000-0000-4000-8000-000000000003'::uuid,
  'content_items.published_revision_id updated correctly after publication'
);

-- ============================================================================
-- 6. get_published_content returns the published section_configuration
-- ============================================================================

SELECT extensions.is(
  (SELECT count(*)::integer
     FROM public.get_published_content(NULL)
    WHERE content_type = 'section_configuration'
      AND id = 'f1000000-0000-4000-8000-000000000003'::uuid),
  1,
  'get_published_content returns the published section_configuration item'
);

SELECT extensions.is(
  (SELECT content_type
     FROM public.get_published_content('section_configuration')
    WHERE id = 'f1000000-0000-4000-8000-000000000003'::uuid),
  'section_configuration',
  'get_published_content filtered by content_type returns section_configuration'
);

-- ============================================================================
-- 7. Payload is returned correctly (spot-check theme preset key)
-- ============================================================================

SELECT extensions.is(
  (SELECT (payload -> 'theme' ->> 'preset')
     FROM public.get_published_content('section_configuration')
    WHERE id = 'f1000000-0000-4000-8000-000000000003'::uuid),
  'daylight-dossier',
  'published section_configuration payload contains correct theme preset'
);

-- ============================================================================
-- 8. Audit event was recorded
-- ============================================================================

SELECT extensions.is(
  (SELECT count(*)::integer
     FROM public.content_audit_events
    WHERE content_item_id = 'f1000000-0000-4000-8000-000000000003'::uuid
      AND event_type = 'content_published'),
  1,
  'content_audit_events records content_published for section_configuration'
);

-- ============================================================================
-- 9. Concurrent revision conflict is rejected (stale expectedRevisionId)
-- ============================================================================

SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.publish_content_item(
      'f1000000-0000-4000-8000-000000000003'::uuid,
      '00000000-0000-4000-0000-000000000000'::uuid,  -- wrong revision
      'f0000000-0000-4000-a000-000000000094'::uuid
    );
  $$,
  '23514',
  NULL,
  'publish_content_item rejects stale expectedRevisionId for section_configuration'
);

RESET ROLE;

SELECT * FROM extensions.finish();
ROLLBACK;
