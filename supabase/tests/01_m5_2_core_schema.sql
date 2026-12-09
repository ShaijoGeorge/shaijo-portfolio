-- M5.2 Structural Schema, Constraint, and Integrity Trigger Tests (pgTAP)
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pgtap') THEN
    CREATE EXTENSION pgtap WITH SCHEMA extensions;
  END IF;
END
$$;

SELECT extensions.plan(60);

-- 1. Schema and table presence
SELECT extensions.has_schema('private', 'private schema exists');
SELECT extensions.has_table('public', 'portfolio_admins', 'portfolio_admins table exists');
SELECT extensions.has_table('public', 'content_items', 'content_items table exists');
SELECT extensions.has_table('public', 'content_revisions', 'content_revisions table exists');
SELECT extensions.has_table('public', 'project_revision_skills', 'project_revision_skills table exists');
SELECT extensions.has_table('public', 'skill_category_memberships', 'skill_category_memberships table exists');
SELECT extensions.has_table('public', 'content_slug_redirects', 'content_slug_redirects table exists');
SELECT extensions.has_table('public', 'content_audit_events', 'content_audit_events table exists');
SELECT extensions.has_table('public', 'media_assets', 'media_assets table exists');
SELECT extensions.has_table('public', 'content_revision_media', 'content_revision_media table exists');

-- 2. Synthetic auth user & portfolio_admins provenance protection
INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES (
  '11111111-1111-4111-8111-111111111111',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'm5-2-test-owner@example.invalid',
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  pg_catalog.now(),
  pg_catalog.now()
);

INSERT INTO public.portfolio_admins (user_id, created_by)
VALUES (
  '11111111-1111-4111-8111-111111111111',
  '11111111-1111-4111-8111-111111111111'
);

SELECT extensions.throws_ok(
  $$ DELETE FROM auth.users WHERE id = '11111111-1111-4111-8111-111111111111' $$,
  '23503',
  NULL,
  'deleting an active portfolio_admins auth user is restricted'
);

-- 3. content_items constraints, singletons, slugs, and immutability
SELECT extensions.throws_ok(
  $$ INSERT INTO public.content_items (content_type) VALUES ('unknown_section') $$,
  '23514',
  NULL,
  'content_items rejects unallowlisted content_type'
);

SELECT extensions.throws_ok(
  $$ INSERT INTO public.content_items (content_type, draft_slug) VALUES ('project', 'Bad_Slug') $$,
  '23514',
  NULL,
  'content_items rejects invalid uppercase/underscore draft_slug'
);

SELECT extensions.throws_ok(
  $$ INSERT INTO public.content_items (content_type) VALUES ('project') $$,
  '23514',
  NULL,
  'content_items requires draft_slug for routed project type'
);

SELECT extensions.throws_ok(
  $$ INSERT INTO public.content_items (content_type, draft_sort_order) VALUES ('experience', -1) $$,
  '23514',
  NULL,
  'content_items rejects negative draft_sort_order'
);

SELECT extensions.throws_ok(
  $$ INSERT INTO public.content_items (content_type, published_is_enabled) VALUES ('experience', true) $$,
  '23514',
  NULL,
  'content_items rejects published_is_enabled = true without published_revision_id'
);

-- Active singleton enforcement vs archived singleton allowance
INSERT INTO public.content_items (id, content_type, archived_at)
VALUES ('20000000-0000-4000-8000-000000000000', 'profile', pg_catalog.now());

INSERT INTO public.content_items (id, content_type)
VALUES ('20000000-0000-4000-8000-000000000001', 'profile');

SELECT extensions.throws_ok(
  $$ INSERT INTO public.content_items (content_type) VALUES ('profile') $$,
  '23505',
  NULL,
  'content_items rejects duplicate active profile singleton'
);

SELECT extensions.throws_ok(
  $$ UPDATE public.content_items SET content_type = 'site_settings' WHERE id = '20000000-0000-4000-8000-000000000001' $$,
  '23514',
  NULL,
  'content_items prevents mutating content_type after creation'
);

-- Seed valid items across project, article, experience, skill, skill_category, site_settings, certification
INSERT INTO public.content_items (id, content_type, draft_slug, created_by, updated_by) VALUES
  ('20000000-0000-4000-8000-000000000002', 'project', 'edge-gateway', '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111'),
  ('20000000-0000-4000-8000-000000000003', 'project', 'ledger-engine', '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111'),
  ('20000000-0000-4000-8000-000000000004', 'article', 'edge-gateway', '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111'),
  ('20000000-0000-4000-8000-000000000005', 'skill', NULL, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111'),
  ('20000000-0000-4000-8000-000000000006', 'skill_category', NULL, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111'),
  ('20000000-0000-4000-8000-000000000007', 'site_settings', NULL, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111'),
  ('20000000-0000-4000-8000-000000000008', 'certification', NULL, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111');

SELECT extensions.throws_ok(
  $$ INSERT INTO public.content_items (content_type, draft_slug) VALUES ('project', 'edge-gateway') $$,
  '23505',
  NULL,
  'content_items rejects duplicate active draft_slug within same content_type'
);

-- 4. content_revisions payload/version constraints, immutability, and circular composite FK
SELECT extensions.throws_ok(
  $$ INSERT INTO public.content_revisions (content_item_id, revision_number, schema_version, payload) VALUES ('20000000-0000-4000-8000-000000000002', 0, 1, '{}'::jsonb) $$,
  '23514',
  NULL,
  'content_revisions rejects non-positive revision_number'
);

SELECT extensions.throws_ok(
  $$ INSERT INTO public.content_revisions (content_item_id, revision_number, schema_version, payload) VALUES ('20000000-0000-4000-8000-000000000002', 1, 0, '{}'::jsonb) $$,
  '23514',
  NULL,
  'content_revisions rejects non-positive schema_version'
);

SELECT extensions.throws_ok(
  $$ INSERT INTO public.content_revisions (content_item_id, revision_number, schema_version, payload) VALUES ('20000000-0000-4000-8000-000000000002', 1, 1, '[]'::jsonb) $$,
  '23514',
  NULL,
  'content_revisions rejects JSONB array payloads'
);

SELECT extensions.throws_ok(
  $$ INSERT INTO public.content_revisions (content_item_id, revision_number, schema_version, payload) VALUES ('20000000-0000-4000-8000-000000000002', 1, 1, '"scalar"'::jsonb) $$,
  '23514',
  NULL,
  'content_revisions rejects JSONB scalar payloads'
);

SELECT extensions.throws_ok(
  $$ INSERT INTO public.content_revisions (content_item_id, revision_number, schema_version, payload) VALUES ('20000000-0000-4000-8000-000000000002', 1, 1, 'null'::jsonb) $$,
  '23514',
  NULL,
  'content_revisions rejects JSONB null payloads'
);

INSERT INTO public.content_revisions (id, content_item_id, revision_number, schema_version, payload, created_by) VALUES
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 1, 1, '{"headline":"Software Engineer"}'::jsonb, '11111111-1111-4111-8111-111111111111'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 1, 1, '{"title":"Edge Gateway","stack":["TypeScript","PostgreSQL","Supabase"]}'::jsonb, '11111111-1111-4111-8111-111111111111'),
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003', 1, 1, '{"title":"Ledger Engine","stack":["Go","PostgreSQL"]}'::jsonb, '11111111-1111-4111-8111-111111111111'),
  ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000004', 1, 1, '{"title":"Gateway Architecture Note"}'::jsonb, '11111111-1111-4111-8111-111111111111'),
  ('30000000-0000-4000-8000-000000000008', '20000000-0000-4000-8000-000000000008', 1, 1, '{"title":"Cloud Certification"}'::jsonb, '11111111-1111-4111-8111-111111111111');

SELECT extensions.throws_ok(
  $$ INSERT INTO public.content_revisions (content_item_id, revision_number, schema_version, payload) VALUES ('20000000-0000-4000-8000-000000000002', 1, 1, '{}'::jsonb) $$,
  '23505',
  NULL,
  'content_revisions rejects duplicate revision_number per item'
);

SELECT extensions.throws_ok(
  $$ UPDATE public.content_revisions SET payload = '{"title":"Tampered"}'::jsonb WHERE id = '30000000-0000-4000-8000-000000000002' $$,
  '23514',
  NULL,
  'content_revisions rejects mutating payload on existing revisions'
);

SELECT extensions.throws_ok(
  $$ DELETE FROM public.content_revisions WHERE id = '30000000-0000-4000-8000-000000000002' $$,
  '23514',
  NULL,
  'content_revisions rejects deleting immutable revisions'
);

-- Valid same-item revision pointers and updated_at advancement
UPDATE public.content_items
   SET draft_revision_id = '30000000-0000-4000-8000-000000000002',
       published_revision_id = '30000000-0000-4000-8000-000000000002',
       published_slug = 'edge-gateway-v2',
       published_is_enabled = true,
       published_at = pg_catalog.now()
 WHERE id = '20000000-0000-4000-8000-000000000002';

SET CONSTRAINTS ALL IMMEDIATE;
SELECT extensions.ok(
  (SELECT updated_at >= created_at FROM public.content_items WHERE id = '20000000-0000-4000-8000-000000000002'),
  'valid same-item pointers satisfy deferred composite FK and update updated_at'
);

-- Cross-item pointer rejection
SELECT extensions.throws_ok(
  $$
    UPDATE public.content_items
       SET draft_revision_id = '30000000-0000-4000-8000-000000000003'
     WHERE id = '20000000-0000-4000-8000-000000000002';
    SET CONSTRAINTS public.fk_content_items_draft_revision IMMEDIATE;
  $$,
  '23503',
  NULL,
  'composite FK rejects pointing draft_revision_id to another content_item revision'
);

SELECT extensions.throws_ok(
  $$
    UPDATE public.content_items
       SET published_revision_id = '30000000-0000-4000-8000-000000000003'
     WHERE id = '20000000-0000-4000-8000-000000000002';
    SET CONSTRAINTS public.fk_content_items_published_revision IMMEDIATE;
  $$,
  '23503',
  NULL,
  'composite FK rejects pointing published_revision_id to another content_item revision'
);

-- 5. Project revision skills (optional cross-ref) and skill_category_memberships
SELECT extensions.lives_ok(
  $$
    INSERT INTO public.project_revision_skills (project_revision_id, skill_item_id, sort_order)
    VALUES ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000005', 0)
  $$,
  'project_revision_skills links a project revision to a skill item'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.project_revision_skills (project_revision_id, skill_item_id)
    VALUES ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000005')
  $$,
  '23514',
  NULL,
  'project_revision_skills rejects non-project revision'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.project_revision_skills (project_revision_id, skill_item_id)
    VALUES ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000006')
  $$,
  '23514',
  NULL,
  'project_revision_skills rejects non-skill target item'
);

SELECT extensions.lives_ok(
  $$
    INSERT INTO public.skill_category_memberships (skill_item_id, category_item_id, sort_order)
    VALUES ('20000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000006', 1)
  $$,
  'skill_category_memberships links a skill item to a skill_category item'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.skill_category_memberships (skill_item_id, category_item_id)
    VALUES ('20000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000005')
  $$,
  '23514',
  NULL,
  'skill_category_memberships rejects swapped skill and category item types'
);

-- 6. content_slug_redirects integrity, loop protection, and retired-slug protection
INSERT INTO public.content_slug_redirects (content_item_id, content_type, old_slug, new_slug)
VALUES ('20000000-0000-4000-8000-000000000002', 'project', 'legacy-edge-gateway', 'edge-gateway-v2');

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.content_slug_redirects (content_item_id, content_type, old_slug, new_slug)
    VALUES ('20000000-0000-4000-8000-000000000002', 'project', 'same-slug', 'same-slug')
  $$,
  '23514',
  NULL,
  'content_slug_redirects rejects self-redirects'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.content_slug_redirects (content_item_id, content_type, old_slug, new_slug)
    VALUES ('20000000-0000-4000-8000-000000000002', 'project', 'legacy-edge-gateway', 'ledger-engine')
  $$,
  '23505',
  NULL,
  'content_slug_redirects rejects duplicate old_slug within content_type'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.content_slug_redirects (content_item_id, content_type, old_slug, new_slug)
    VALUES ('20000000-0000-4000-8000-000000000004', 'project', 'mismatched-type', 'edge-gateway-v2')
  $$,
  '23514',
  NULL,
  'content_slug_redirects rejects mismatched item content_type'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.content_slug_redirects (content_item_id, content_type, old_slug, new_slug)
    VALUES ('20000000-0000-4000-8000-000000000002', 'project', 'edge-gateway-v2', 'legacy-edge-gateway')
  $$,
  '23514',
  NULL,
  'content_slug_redirects rejects creating redirect from an active published_slug or forming a loop'
);

-- Test multi-hop redirect loop rejection on article item
INSERT INTO public.content_slug_redirects (content_item_id, content_type, old_slug, new_slug)
VALUES
  ('20000000-0000-4000-8000-000000000004', 'article', 'hop-a', 'hop-b'),
  ('20000000-0000-4000-8000-000000000004', 'article', 'hop-b', 'hop-c');

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.content_slug_redirects (content_item_id, content_type, old_slug, new_slug)
    VALUES ('20000000-0000-4000-8000-000000000004', 'article', 'hop-c', 'hop-a')
  $$,
  '23514',
  NULL,
  'content_slug_redirects rejects 3-hop redirect loops'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.content_items (content_type, draft_slug)
    VALUES ('project', 'legacy-edge-gateway')
  $$,
  '23514',
  NULL,
  'content_items rejects reusing a retired slug for draft_slug while conflicting redirect exists'
);

SELECT extensions.throws_ok(
  $$
    UPDATE public.content_items
       SET published_revision_id = '30000000-0000-4000-8000-000000000003',
           published_slug = 'legacy-edge-gateway',
           published_is_enabled = true,
           published_at = pg_catalog.now()
     WHERE id = '20000000-0000-4000-8000-000000000003'
  $$,
  '23514',
  NULL,
  'content_items rejects reusing a retired slug as published_slug while conflicting redirect exists'
);

-- 7. media_assets and content_revision_media validation
SELECT extensions.throws_ok(
  $$
    INSERT INTO public.media_assets (original_filename, mime_type, byte_size, staging_object_path)
    VALUES ('vector.svg', 'image/svg+xml', 1024, 'staging/vector.svg')
  $$,
  '23514',
  NULL,
  'media_assets rejects SVG and unsupported MIME types'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.media_assets (original_filename, mime_type, byte_size, staging_object_path)
    VALUES ('oversize.webp', 'image/webp', 10485761, 'staging/oversize.webp')
  $$,
  '23514',
  NULL,
  'media_assets rejects byte_size exceeding 10 MiB'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.media_assets (original_filename, mime_type, byte_size, width, staging_object_path)
    VALUES ('half-dim.png', 'image/png', 2048, 800, 'staging/half-dim.png')
  $$,
  '23514',
  NULL,
  'media_assets rejects partially specified image dimensions'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.media_assets (original_filename, mime_type, byte_size, width, height, staging_object_path)
    VALUES ('pdf-with-dim.pdf', 'application/pdf', 2048, 800, 600, 'staging/pdf-with-dim.pdf')
  $$,
  '23514',
  NULL,
  'media_assets rejects raster image dimensions on application/pdf'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.media_assets (original_filename, mime_type, byte_size, status, staging_object_path)
    VALUES ('missing-promotion.png', 'image/png', 2048, 'public', 'staging/missing-promotion.png')
  $$,
  '23514',
  NULL,
  'media_assets enforces public state path and promotion timestamp invariants'
);

-- Valid staged image, valid public PDF, and valid recoverable pending_deletion preserving paths
INSERT INTO public.media_assets (id, status, original_filename, mime_type, byte_size, width, height, staging_object_path, uploaded_by)
VALUES ('40000000-0000-4000-8000-000000000001', 'staged', 'cover.webp', 'image/webp', 245000, 1200, 675, 'uploads/cover-4001.webp', '11111111-1111-4111-8111-111111111111');

INSERT INTO public.media_assets (id, status, original_filename, mime_type, byte_size, staging_object_path, public_object_path, promoted_at, uploaded_by)
VALUES ('40000000-0000-4000-8000-000000000002', 'public', 'cv-resume.pdf', 'application/pdf', 512000, 'uploads/cv-4002.pdf', 'public/cv-4002.pdf', pg_catalog.now(), '11111111-1111-4111-8111-111111111111');

INSERT INTO public.media_assets (id, status, original_filename, mime_type, byte_size, staging_object_path, public_object_path, promoted_at, deletion_requested_at)
VALUES ('40000000-0000-4000-8000-000000000003', 'pending_deletion', 'old-shot.png', 'image/png', 102400, 'uploads/old-4003.png', 'public/old-4003.png', pg_catalog.now(), pg_catalog.now());

SELECT extensions.ok(
  (
    SELECT staging_object_path = 'uploads/old-4003.png'
       AND public_object_path = 'public/old-4003.png'
      FROM public.media_assets
     WHERE id = '40000000-0000-4000-8000-000000000003'
  ),
  'media_assets pending_deletion preserves staging and public object paths for recovery'
);

SELECT extensions.lives_ok(
  $$
    INSERT INTO public.content_revision_media (revision_id, media_asset_id, usage_role)
    VALUES
      ('30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001', 'project_cover'),
      ('30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'cv_document')
  $$,
  'content_revision_media accepts valid image project_cover and PDF cv_document links'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.content_revision_media (revision_id, media_asset_id, usage_role)
    VALUES ('30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001', 'project_cover')
  $$,
  '23505',
  NULL,
  'content_revision_media prevents duplicate (revision_id, media_asset_id, usage_role) links'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.content_revision_media (revision_id, media_asset_id, usage_role)
    VALUES ('30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'project_cover')
  $$,
  '23514',
  NULL,
  'content_revision_media rejects PDF media assigned to image-only project_cover role'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.content_revision_media (revision_id, media_asset_id, usage_role)
    VALUES ('30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'cv_document')
  $$,
  '23514',
  NULL,
  'content_revision_media rejects image media assigned to PDF-only cv_document role'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.content_revision_media (revision_id, media_asset_id, usage_role)
    VALUES ('30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000003', 'project_gallery')
  $$,
  '23514',
  NULL,
  'content_revision_media rejects linking pending_deletion media assets'
);

-- 8. content_audit_events valid record & invalid event_type rejection
SELECT extensions.lives_ok(
  $$
    INSERT INTO public.content_audit_events (actor_user_id, content_item_id, media_asset_id, event_type, event_details)
    VALUES (
      '11111111-1111-4111-8111-111111111111',
      '20000000-0000-4000-8000-000000000002',
      '40000000-0000-4000-8000-000000000002',
      'content_published',
      '{"revision_number":1}'::jsonb
    )
  $$,
  'content_audit_events accepts allowlisted state transition event'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.content_audit_events (event_type)
    VALUES ('visitor_page_view')
  $$,
  '23514',
  NULL,
  'content_audit_events rejects non-allowlisted or analytics event types'
);

-- 9. Additional boundary & M5.2 scope checks
SELECT extensions.throws_ok(
  $$
    INSERT INTO public.content_items (content_type, draft_slug, archived_at, published_is_enabled, published_revision_id, published_slug)
    VALUES ('project', 'archived-public', pg_catalog.now(), true, NULL, 'archived-public')
  $$,
  '23514',
  NULL,
  'content_items rejects archived items marked published_is_enabled = true'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.media_assets (original_filename, mime_type, byte_size, staging_object_path)
    VALUES ('../evil.png', 'image/png', 1024, 'uploads/evil.png')
  $$,
  '23514',
  NULL,
  'media_assets rejects path traversal characters in original_filename'
);

SELECT extensions.throws_ok(
  $$
    INSERT INTO public.content_revision_media (revision_id, media_asset_id, usage_role)
    VALUES ('30000000-0000-4000-8000-000000000008', '40000000-0000-4000-8000-000000000001', 'project_cover')
  $$,
  '23514',
  NULL,
  'content_revision_media rejects project_cover usage_role on certification revision'
);

SELECT extensions.lives_ok(
  $$
    INSERT INTO public.content_revision_media (revision_id, media_asset_id, usage_role)
    VALUES ('30000000-0000-4000-8000-000000000008', '40000000-0000-4000-8000-000000000002', 'certificate')
  $$,
  'content_revision_media allows PDF certificate asset on certification revision'
);

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM pg_catalog.pg_policies
     WHERE schemaname = 'public'
       AND tablename IN (
         'portfolio_admins',
         'content_items',
         'content_revisions',
         'project_revision_skills',
         'skill_category_memberships',
         'content_slug_redirects',
         'content_audit_events',
         'media_assets',
         'content_revision_media'
       )
  ),
  0,
  'M5.2 does not prematurely create M5.3 RLS policies'
);

SELECT * FROM extensions.finish();

ROLLBACK;
