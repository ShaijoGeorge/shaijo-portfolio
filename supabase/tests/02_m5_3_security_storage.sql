-- M5.3 Security Tests: Admin Allowlist, Private Auth Helper, RLS, Privilege Revocations & Storage (pgTAP)
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pgtap') THEN
    CREATE EXTENSION pgtap WITH SCHEMA extensions;
  END IF;
END
$$;

SELECT extensions.plan(74);

-- ============================================================================
-- Fixture setup as database superuser (rolled back cleanly at end of test)
-- ============================================================================
INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  (
    '11111111-1111-4111-8111-111111111111',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'owner@example.invalid',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    pg_catalog.now(),
    pg_catalog.now()
  ),
  (
    '99999999-9999-4999-8999-999999999999',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'non-owner@example.invalid',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    pg_catalog.now(),
    pg_catalog.now()
  );

INSERT INTO public.portfolio_admins (user_id, created_by)
VALUES ('11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111');

INSERT INTO public.content_items (id, content_type, draft_slug, created_by, updated_by) VALUES
  ('21000000-0000-4000-8000-000000000001', 'project', 'security-audit-project', '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111'),
  ('21000000-0000-4000-8000-000000000002', 'skill', NULL, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111'),
  ('21000000-0000-4000-8000-000000000003', 'skill_category', NULL, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111');

INSERT INTO public.content_revisions (id, content_item_id, revision_number, schema_version, payload, created_by) VALUES
  ('31000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', 1, 1, '{"title":"Security Audit Project","stack":["PostgreSQL"]}'::jsonb, '11111111-1111-4111-8111-111111111111');

UPDATE public.content_items
   SET draft_revision_id = '31000000-0000-4000-8000-000000000001'
 WHERE id = '21000000-0000-4000-8000-000000000001';

INSERT INTO public.project_revision_skills (project_revision_id, skill_item_id, sort_order)
VALUES ('31000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000002', 0);

INSERT INTO public.skill_category_memberships (skill_item_id, category_item_id, sort_order)
VALUES ('21000000-0000-4000-8000-000000000002', '21000000-0000-4000-8000-000000000003', 0);

INSERT INTO public.content_slug_redirects (content_item_id, content_type, old_slug, new_slug)
VALUES ('21000000-0000-4000-8000-000000000001', 'project', 'legacy-security-project', 'security-audit-project');

INSERT INTO public.media_assets (id, status, original_filename, mime_type, byte_size, width, height, staging_object_path, uploaded_by)
VALUES ('41000000-0000-4000-8000-000000000001', 'staged', 'staged-cover.webp', 'image/webp', 64000, 1200, 675, 'staging/staged-cover.webp', '11111111-1111-4111-8111-111111111111');

INSERT INTO public.content_revision_media (revision_id, media_asset_id, usage_role)
VALUES ('31000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000001', 'project_cover');

INSERT INTO public.content_audit_events (actor_user_id, content_item_id, media_asset_id, event_type, event_details)
VALUES ('11111111-1111-4111-8111-111111111111', '21000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000001', 'media_promoted', '{"seed":true}'::jsonb);

INSERT INTO storage.objects (bucket_id, name, owner, owner_id)
VALUES
  ('portfolio-staging', 'seed/existing-staged.webp', '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111'),
  ('portfolio-public', 'seed/existing-public.webp', '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111');

-- ============================================================================
-- 1. Schema, function, RLS enablement, and Storage bucket metadata checks
-- ============================================================================
SELECT extensions.is(pg_catalog.has_schema_privilege('public', 'private', 'USAGE'), false, 'PUBLIC lacks USAGE on private schema');
SELECT extensions.is(pg_catalog.has_schema_privilege('anon', 'private', 'USAGE'), false, 'anon lacks USAGE on private schema');
SELECT extensions.is(pg_catalog.has_schema_privilege('authenticated', 'private', 'USAGE'), true, 'authenticated has USAGE on private schema for RLS');
SELECT extensions.is(pg_catalog.has_function_privilege('anon', 'private.is_portfolio_admin()', 'EXECUTE'), false, 'anon lacks EXECUTE on private.is_portfolio_admin()');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated', 'private.is_portfolio_admin()', 'EXECUTE'), true, 'authenticated has EXECUTE on private.is_portfolio_admin()');

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM pg_catalog.pg_proc p
      JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname = 'is_portfolio_admin'
  ),
  0,
  'is_portfolio_admin is not placed in API-exposed public schema'
);

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind = 'r'
       AND c.relrowsecurity = true
       AND c.relname IN (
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
  9,
  'RLS is enabled on all 9 application tables'
);

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM information_schema.role_table_grants
     WHERE table_schema = 'public'
       AND grantee = 'anon'
       AND table_name IN (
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
  'anon holds zero table privileges on all 9 application tables'
);

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM information_schema.role_table_grants
     WHERE table_schema = 'public'
       AND grantee = 'authenticated'
       AND privilege_type <> 'SELECT'
       AND table_name IN (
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
  'authenticated holds no direct write/non-SELECT privileges on any of the 9 tables'
);

-- Storage bucket configuration verification
SELECT extensions.ok(
  (
    SELECT public = false
       AND file_size_limit = 10485760
       AND allowed_mime_types = ARRAY['image/webp', 'image/png', 'image/jpeg', 'application/pdf']::text[]
      FROM storage.buckets
     WHERE id = 'portfolio-staging'
  ),
  'portfolio-staging bucket is private with 10 MiB limit and allowlisted MIME types'
);

SELECT extensions.ok(
  (
    SELECT public = true
       AND file_size_limit = 10485760
       AND allowed_mime_types = ARRAY['image/webp', 'image/png', 'image/jpeg', 'application/pdf']::text[]
      FROM storage.buckets
     WHERE id = 'portfolio-public'
  ),
  'portfolio-public bucket is public-read with 10 MiB limit and allowlisted MIME types'
);

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM pg_catalog.pg_policies
     WHERE schemaname = 'storage'
       AND tablename IN ('objects', 'buckets')
       AND cmd IN ('UPDATE', 'DELETE')
  ),
  0,
  'storage.objects and storage.buckets have zero browser UPDATE or DELETE RLS policies'
);

-- ============================================================================
-- 2. Role: anon (unauthenticated visitor)
-- ============================================================================
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT private.is_portfolio_admin(); $$, '42501', NULL, 'anon cannot execute private.is_portfolio_admin()');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT count(*) FROM public.portfolio_admins; $$, '42501', NULL, 'anon cannot read portfolio_admins');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT count(*) FROM public.content_items; $$, '42501', NULL, 'anon cannot read content_items');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT count(*) FROM public.content_revisions; $$, '42501', NULL, 'anon cannot read content_revisions');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT count(*) FROM public.project_revision_skills; $$, '42501', NULL, 'anon cannot read project_revision_skills');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT count(*) FROM public.skill_category_memberships; $$, '42501', NULL, 'anon cannot read skill_category_memberships');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT count(*) FROM public.content_slug_redirects; $$, '42501', NULL, 'anon cannot read content_slug_redirects');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT count(*) FROM public.content_audit_events; $$, '42501', NULL, 'anon cannot read content_audit_events');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT count(*) FROM public.media_assets; $$, '42501', NULL, 'anon cannot read media_assets');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; SELECT count(*) FROM public.content_revision_media; $$, '42501', NULL, 'anon cannot read content_revision_media');
SELECT extensions.throws_ok($$ SET LOCAL ROLE anon; INSERT INTO public.content_items (content_type, draft_slug) VALUES ('project', 'anon-write'); $$, '42501', NULL, 'anon cannot insert into content_items');

SET LOCAL ROLE anon;
SELECT pg_catalog.set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT extensions.is((SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'portfolio-staging'), 0, 'anon cannot list portfolio-staging objects');
SELECT extensions.is((SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'portfolio-public'), 0, 'anon cannot list portfolio-public objects');
SELECT extensions.is((SELECT count(*)::integer FROM storage.buckets), 0, 'anon cannot list storage buckets');
RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claims', '', true);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE anon;
    INSERT INTO storage.objects (bucket_id, name) VALUES ('portfolio-staging', 'anon/attack.webp');
  $$,
  '42501',
  NULL,
  'anon cannot insert into portfolio-staging'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE anon;
    INSERT INTO storage.objects (bucket_id, name) VALUES ('portfolio-public', 'anon/attack.webp');
  $$,
  '42501',
  NULL,
  'anon cannot insert into portfolio-public'
);

-- ============================================================================
-- 3. Role: authenticated non-owner
-- ============================================================================
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config(
  'request.jwt.claims',
  '{"sub":"99999999-9999-4999-8999-999999999999","role":"authenticated"}',
  true
);

SELECT extensions.is(private.is_portfolio_admin(), false, 'non-owner receives false from private.is_portfolio_admin()');
SELECT extensions.is((SELECT count(*)::integer FROM public.portfolio_admins), 0, 'non-owner cannot enumerate portfolio_admins');
SELECT extensions.is((SELECT count(*)::integer FROM public.content_items), 0, 'non-owner cannot read content_items');
SELECT extensions.is((SELECT count(*)::integer FROM public.content_revisions), 0, 'non-owner cannot read content_revisions');
SELECT extensions.is((SELECT count(*)::integer FROM public.project_revision_skills), 0, 'non-owner cannot read project_revision_skills');
SELECT extensions.is((SELECT count(*)::integer FROM public.skill_category_memberships), 0, 'non-owner cannot read skill_category_memberships');
SELECT extensions.is((SELECT count(*)::integer FROM public.content_slug_redirects), 0, 'non-owner cannot read content_slug_redirects');
SELECT extensions.is((SELECT count(*)::integer FROM public.content_audit_events), 0, 'non-owner cannot read content_audit_events');
SELECT extensions.is((SELECT count(*)::integer FROM public.media_assets), 0, 'non-owner cannot read media_assets');
SELECT extensions.is((SELECT count(*)::integer FROM public.content_revision_media), 0, 'non-owner cannot read content_revision_media');
SELECT extensions.is((SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'portfolio-staging'), 0, 'non-owner cannot list portfolio-staging objects');
SELECT extensions.is((SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'portfolio-public'), 0, 'non-owner cannot list portfolio-public objects');
SELECT extensions.is((SELECT count(*)::integer FROM storage.buckets), 0, 'non-owner cannot list storage buckets');

RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claims', '', true);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"99999999-9999-4999-8999-999999999999","role":"authenticated"}', true);
    INSERT INTO public.content_items (content_type, draft_slug) VALUES ('project', 'non-owner-write');
  $$,
  '42501',
  NULL,
  'non-owner cannot insert into content_items'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"99999999-9999-4999-8999-999999999999","role":"authenticated"}', true);
    INSERT INTO storage.objects (bucket_id, name) VALUES ('portfolio-staging', 'non-owner/upload.webp');
  $$,
  '42501',
  NULL,
  'non-owner cannot upload into portfolio-staging'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"99999999-9999-4999-8999-999999999999","role":"authenticated"}', true);
    INSERT INTO storage.objects (bucket_id, name) VALUES ('portfolio-public', 'non-owner/upload.webp');
  $$,
  '42501',
  NULL,
  'non-owner cannot upload into portfolio-public'
);

-- ============================================================================
-- 4. Role: authenticated owner (allowlisted in portfolio_admins)
-- ============================================================================
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',
  true
);

SELECT extensions.is(private.is_portfolio_admin(), true, 'allowlisted owner receives true from private.is_portfolio_admin()');
SELECT extensions.is((SELECT count(*)::integer FROM public.portfolio_admins WHERE user_id = '11111111-1111-4111-8111-111111111111'), 1, 'owner can read own portfolio_admins entry');
SELECT extensions.is((SELECT count(*)::integer FROM public.content_items WHERE id IN ('21000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000002', '21000000-0000-4000-8000-000000000003')), 3, 'owner can read content_items');
SELECT extensions.is((SELECT count(*)::integer FROM public.content_revisions WHERE id = '31000000-0000-4000-8000-000000000001'), 1, 'owner can read content_revisions');
SELECT extensions.is((SELECT count(*)::integer FROM public.project_revision_skills WHERE project_revision_id = '31000000-0000-4000-8000-000000000001'), 1, 'owner can read project_revision_skills');
SELECT extensions.is((SELECT count(*)::integer FROM public.skill_category_memberships WHERE skill_item_id = '21000000-0000-4000-8000-000000000002'), 1, 'owner can read skill_category_memberships');
SELECT extensions.is((SELECT count(*)::integer FROM public.content_slug_redirects WHERE content_item_id = '21000000-0000-4000-8000-000000000001'), 1, 'owner can read content_slug_redirects');
SELECT extensions.is((SELECT count(*)::integer FROM public.content_audit_events WHERE content_item_id = '21000000-0000-4000-8000-000000000001'), 1, 'owner can read content_audit_events');
SELECT extensions.is((SELECT count(*)::integer FROM public.media_assets WHERE id = '41000000-0000-4000-8000-000000000001'), 1, 'owner can read media_assets');
SELECT extensions.is((SELECT count(*)::integer FROM public.content_revision_media WHERE revision_id = '31000000-0000-4000-8000-000000000001'), 1, 'owner can read content_revision_media');
SELECT extensions.is((SELECT count(*)::integer FROM storage.buckets WHERE id IN ('portfolio-staging', 'portfolio-public')), 2, 'owner can inspect configured portfolio buckets');
SELECT extensions.is((SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'portfolio-public'), 1, 'owner can list portfolio-public objects');

-- Owner CAN upload new objects into portfolio-staging
SELECT extensions.lives_ok(
  $$
    INSERT INTO storage.objects (bucket_id, name, owner, owner_id)
    VALUES ('portfolio-staging', 'uploads/owner-upload.webp', '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')
  $$,
  'owner can upload new object into portfolio-staging'
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'portfolio-staging'),
  2,
  'owner can list both seeded and newly staged objects in portfolio-staging'
);

-- Owner CANNOT delete or update staging objects or write/delete/update public objects
SELECT extensions.throws_ok(
  $$ DELETE FROM storage.objects WHERE bucket_id = 'portfolio-staging' $$,
  'Direct deletion from storage tables is not allowed. Use the Storage API instead.',
  'owner cannot directly SQL-delete objects from portfolio-staging'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'portfolio-staging'),
  2,
  'portfolio-staging objects remain intact after blocked delete'
);

UPDATE storage.objects
   SET name = 'tampered.webp'
 WHERE bucket_id = 'portfolio-staging'
   AND name = 'uploads/owner-upload.webp';
SELECT extensions.is(
  (SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'portfolio-staging' AND name = 'uploads/owner-upload.webp'),
  1,
  'owner cannot overwrite or rename existing portfolio-staging objects'
);

SELECT extensions.throws_ok(
  $$ DELETE FROM storage.objects WHERE bucket_id = 'portfolio-public' $$,
  'Direct deletion from storage tables is not allowed. Use the Storage API instead.',
  'owner cannot directly SQL-delete objects from portfolio-public'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM storage.objects WHERE bucket_id = 'portfolio-public'),
  1,
  'portfolio-public objects remain intact after blocked delete'
);

RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claims', '', true);

-- Direct client writes on base tables are strictly blocked even for authenticated owner
SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
    INSERT INTO public.content_items (content_type, draft_slug) VALUES ('project', 'direct-owner-insert');
  $$,
  '42501',
  NULL,
  'owner cannot directly insert into content_items'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
    UPDATE public.content_items
       SET published_revision_id = '31000000-0000-4000-8000-000000000001',
           published_slug = 'security-audit-project',
           published_is_enabled = true,
           published_at = pg_catalog.now()
     WHERE id = '21000000-0000-4000-8000-000000000001';
  $$,
  '42501',
  NULL,
  'owner cannot directly mutate published pointers on content_items'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
    INSERT INTO public.content_revisions (content_item_id, revision_number, schema_version, payload)
    VALUES ('21000000-0000-4000-8000-000000000001', 2, 1, '{"title":"Bypass"}'::jsonb);
  $$,
  '42501',
  NULL,
  'owner cannot directly insert into content_revisions'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
    UPDATE public.content_revisions
       SET payload = '{"title":"Tampered"}'::jsonb
     WHERE id = '31000000-0000-4000-8000-000000000001';
  $$,
  '42501',
  NULL,
  'owner cannot directly update content_revisions'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
    DELETE FROM public.content_revisions WHERE id = '31000000-0000-4000-8000-000000000001';
  $$,
  '42501',
  NULL,
  'owner cannot directly delete content_revisions'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
    UPDATE public.media_assets
       SET status = 'public',
           public_object_path = 'public/forged.webp',
           promoted_at = pg_catalog.now()
     WHERE id = '41000000-0000-4000-8000-000000000001';
  $$,
  '42501',
  NULL,
  'owner cannot directly promote media_assets rows'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
    INSERT INTO public.portfolio_admins (user_id) VALUES ('99999999-9999-4999-8999-999999999999');
  $$,
  '42501',
  NULL,
  'owner cannot directly insert into portfolio_admins'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
    INSERT INTO storage.objects (bucket_id, name, owner, owner_id)
    VALUES ('portfolio-public', 'uploads/direct-public.webp', '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111');
  $$,
  '42501',
  NULL,
  'owner cannot directly upload into portfolio-public'
);

-- ============================================================================
-- 5. Role: service_role (trusted server-side workflow boundary)
-- ============================================================================
SET LOCAL ROLE service_role;

SELECT extensions.lives_ok(
  $$
    UPDATE public.content_items
       SET published_revision_id = '31000000-0000-4000-8000-000000000001',
           published_slug = 'security-audit-project',
           published_is_enabled = true,
           published_at = pg_catalog.now()
     WHERE id = '21000000-0000-4000-8000-000000000001'
  $$,
  'service_role can perform trusted server-side publish pointer update'
);

SELECT extensions.lives_ok(
  $$
    INSERT INTO storage.objects (bucket_id, name)
    VALUES ('portfolio-public', 'promoted/public-cover.webp')
  $$,
  'service_role can promote/insert objects into portfolio-public'
);

-- Note: storage.objects has protect_delete() trigger preventing direct SQL DELETE
-- outside Storage API; verify service_role still respects M5.2 table invariants.
SELECT extensions.throws_ok(
  $$
    UPDATE public.content_revisions
       SET payload = '{"title":"Immutable Even For Service Role"}'::jsonb
     WHERE id = '31000000-0000-4000-8000-000000000001'
  $$,
  '23514',
  NULL,
  'M5.2 immutable content_revisions trigger protects history even under service_role'
);

RESET ROLE;

SELECT * FROM extensions.finish();

ROLLBACK;
