-- Synthetic local development and testing seed data (M5.4).
-- Contains fictional test identities (.test) and synthetic content only.
-- Safe to run repeatedly; excluded from production migrations.

BEGIN;

-- 1. Synthetic local auth identities (never real owner accounts or credentials)
-- LOCAL DEVELOPMENT ONLY: synthetic .test accounts and password hashes for local Supabase Auth testing.
-- Never reuse these synthetic credentials or seed rows in hosted staging or production projects.
INSERT INTO auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change,
  email_change_token_current,
  reauthentication_token,
  raw_app_meta_data,
  raw_user_meta_data,
  is_sso_user,
  is_anonymous,
  created_at,
  updated_at
)
VALUES
  (
    '00000000-0000-4000-a000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'owner.dev@portfolio.test',
    extensions.crypt('LocalDevCms!2026', extensions.gen_salt('bf')),
    pg_catalog.now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Synthetic Dev Owner"}'::jsonb,
    false,
    false,
    pg_catalog.now(),
    pg_catalog.now()
  ),
  (
    '00000000-0000-4000-a000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'nonowner.dev@portfolio.test',
    extensions.crypt('LocalDevCms!2026', extensions.gen_salt('bf')),
    pg_catalog.now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Synthetic Non-Owner"}'::jsonb,
    false,
    false,
    pg_catalog.now(),
    pg_catalog.now()
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.identities (
  id,
  user_id,
  provider_id,
  identity_data,
  provider,
  last_sign_in_at,
  created_at,
  updated_at
)
VALUES
  (
    '00000000-0000-4000-b000-000000000001',
    '00000000-0000-4000-a000-000000000001',
    '00000000-0000-4000-a000-000000000001',
    pg_catalog.jsonb_build_object(
      'sub', '00000000-0000-4000-a000-000000000001',
      'email', 'owner.dev@portfolio.test',
      'email_verified', true,
      'phone_verified', false
    ),
    'email',
    pg_catalog.now(),
    pg_catalog.now(),
    pg_catalog.now()
  ),
  (
    '00000000-0000-4000-b000-000000000002',
    '00000000-0000-4000-a000-000000000002',
    '00000000-0000-4000-a000-000000000002',
    pg_catalog.jsonb_build_object(
      'sub', '00000000-0000-4000-a000-000000000002',
      'email', 'nonowner.dev@portfolio.test',
      'email_verified', true,
      'phone_verified', false
    ),
    'email',
    pg_catalog.now(),
    pg_catalog.now(),
    pg_catalog.now()
  )
ON CONFLICT (provider_id, provider) DO NOTHING;

INSERT INTO public.portfolio_admins (user_id, created_by)
VALUES (
  '00000000-0000-4000-a000-000000000001',
  '00000000-0000-4000-a000-000000000001'
)
ON CONFLICT (user_id) DO NOTHING;

-- 2. Base content items (draft & published pointers linked after revisions exist)
INSERT INTO public.content_items (
  id,
  content_type,
  draft_slug,
  draft_sort_order,
  published_sort_order,
  draft_is_enabled,
  published_is_enabled,
  archived_at,
  created_by,
  updated_by
)
VALUES
  ('d0000000-0000-4000-8000-000000000001', 'profile', NULL, 0, 0, true, false, NULL, '00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000001'),
  ('d0000000-0000-4000-8000-000000000002', 'site_settings', NULL, 0, 0, true, false, NULL, '00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000001'),
  ('d0000000-0000-4000-8000-000000000003', 'section_configuration', NULL, 0, 0, true, false, NULL, '00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000001'),
  ('d0000000-0000-4000-8000-000000000010', 'project', 'synthetic-telemetry-pipeline-draft', 1, 1, true, false, NULL, '00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000001'),
  ('d0000000-0000-4000-8000-000000000011', 'project', 'unpublished-draft-project', 2, 2, true, false, NULL, '00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000001'),
  ('d0000000-0000-4000-8000-000000000012', 'project', 'hidden-published-project', 3, 3, false, false, NULL, '00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000001'),
  ('d0000000-0000-4000-8000-000000000013', 'project', 'archived-legacy-project', 4, 4, false, false, pg_catalog.now(), '00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000001'),
  ('d0000000-0000-4000-8000-000000000020', 'skill_category', NULL, 1, 1, true, false, NULL, '00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000001'),
  ('d0000000-0000-4000-8000-000000000021', 'skill', NULL, 1, 1, true, false, NULL, '00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000001'),
  ('d0000000-0000-4000-8000-000000000022', 'skill', NULL, 2, 2, true, false, NULL, '00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000001')
ON CONFLICT (id) DO NOTHING;

-- 3. Immutable revisions (published revisions vs unpublished draft revisions)
INSERT INTO public.content_revisions (
  id,
  content_item_id,
  revision_number,
  schema_version,
  payload,
  created_by
)
VALUES
  (
    'd1000000-0000-4000-8000-000000000001',
    'd0000000-0000-4000-8000-000000000001',
    1,
    1,
    '{"fullName":"Jordan Mercer","headline":"Systems Architect (Synthetic Seed)","locationLabel":"Example City"}'::jsonb,
    '00000000-0000-4000-a000-000000000001'
  ),
  (
    'd1000000-0000-4000-8000-000000000002',
    'd0000000-0000-4000-8000-000000000001',
    2,
    1,
    '{"fullName":"Jordan Mercer","headline":"DRAFT ONLY UNPUBLISHED HEADLINE","locationLabel":"Example City"}'::jsonb,
    '00000000-0000-4000-a000-000000000001'
  ),
  (
    'd1000000-0000-4000-8000-000000000003',
    'd0000000-0000-4000-8000-000000000002',
    1,
    1,
    '{"siteTitle":"Jordan Mercer — Synthetic Portfolio","canonicalBaseUrl":"https://portfolio.example.test"}'::jsonb,
    '00000000-0000-4000-a000-000000000001'
  ),
  (
    'd1000000-0000-4000-8000-000000000004',
    'd0000000-0000-4000-8000-000000000003',
    1,
    1,
    '{"sections":[{"key":"hero","enabled":true,"order":0,"layoutVariant":"split"},{"key":"projects","enabled":true,"order":1,"layoutVariant":"featured-and-grid"}]}'::jsonb,
    '00000000-0000-4000-a000-000000000001'
  ),
  (
    'd1000000-0000-4000-8000-000000000010',
    'd0000000-0000-4000-8000-000000000010',
    1,
    1,
    '{"title":"Synthetic Telemetry Pipeline","summary":"Published revision payload","category":"platform","stack":["Go","PostgreSQL","Kafka"]}'::jsonb,
    '00000000-0000-4000-a000-000000000001'
  ),
  (
    'd1000000-0000-4000-8000-000000000011',
    'd0000000-0000-4000-8000-000000000010',
    2,
    1,
    '{"title":"Synthetic Telemetry Pipeline (Unpublished Draft Rev 2)","summary":"Draft-only summary that must stay private","category":"platform","stack":["Go","PostgreSQL"]}'::jsonb,
    '00000000-0000-4000-a000-000000000001'
  ),
  (
    'd1000000-0000-4000-8000-000000000012',
    'd0000000-0000-4000-8000-000000000011',
    1,
    1,
    '{"title":"Unpublished Draft Project","summary":"Draft-only item never published","category":"systems","stack":["Rust"]}'::jsonb,
    '00000000-0000-4000-a000-000000000001'
  ),
  (
    'd1000000-0000-4000-8000-000000000013',
    'd0000000-0000-4000-8000-000000000012',
    1,
    1,
    '{"title":"Hidden Published Project","summary":"Published but disabled from public view","category":"tooling","stack":["TypeScript"]}'::jsonb,
    '00000000-0000-4000-a000-000000000001'
  ),
  (
    'd1000000-0000-4000-8000-000000000014',
    'd0000000-0000-4000-8000-000000000013',
    1,
    1,
    '{"title":"Archived Legacy Project","summary":"Archived item excluded from public results","category":"systems","stack":["C"]}'::jsonb,
    '00000000-0000-4000-a000-000000000001'
  ),
  (
    'd1000000-0000-4000-8000-000000000020',
    'd0000000-0000-4000-8000-000000000020',
    1,
    1,
    '{"name":"Backend & Databases (Seed)","description":"Core persistence and service technologies"}'::jsonb,
    '00000000-0000-4000-a000-000000000001'
  ),
  (
    'd1000000-0000-4000-8000-000000000021',
    'd0000000-0000-4000-8000-000000000021',
    1,
    1,
    '{"name":"PostgreSQL","category":"backend"}'::jsonb,
    '00000000-0000-4000-a000-000000000001'
  ),
  (
    'd1000000-0000-4000-8000-000000000022',
    'd0000000-0000-4000-8000-000000000022',
    1,
    1,
    '{"name":"Draft-Only Skill","category":"backend"}'::jsonb,
    '00000000-0000-4000-a000-000000000001'
  )
ON CONFLICT (id) DO NOTHING;

-- 4. Media assets (one promoted public asset, one draft staged asset, one unreferenced staged asset)
INSERT INTO public.media_assets (
  id,
  status,
  original_filename,
  mime_type,
  byte_size,
  width,
  height,
  staging_object_path,
  public_object_path,
  default_alt_text,
  caption,
  uploaded_by,
  promoted_at
)
VALUES
  (
    'd4000000-0000-4000-8000-000000000001',
    'public',
    'synthetic-telemetry-cover.webp',
    'image/webp',
    128000,
    1600,
    900,
    'seed/staging/synthetic-telemetry-cover.webp',
    'seed/public/synthetic-telemetry-cover.webp',
    'Synthetic telemetry pipeline architecture cover',
    'Published architecture diagram',
    '00000000-0000-4000-a000-000000000001',
    pg_catalog.now()
  ),
  (
    'd4000000-0000-4000-8000-000000000002',
    'staged',
    'synthetic-draft-gallery.png',
    'image/png',
    96000,
    1280,
    720,
    'seed/staging/synthetic-draft-gallery.png',
    NULL,
    'Draft gallery screenshot',
    'Must never leak publicly before promotion',
    '00000000-0000-4000-a000-000000000001',
    NULL
  ),
  (
    'd4000000-0000-4000-8000-000000000003',
    'staged',
    'synthetic-unused-upload.webp',
    'image/webp',
    48000,
    800,
    600,
    'seed/staging/synthetic-unused-upload.webp',
    NULL,
    'Unreferenced staged image',
    NULL,
    '00000000-0000-4000-a000-000000000001',
    NULL
  )
ON CONFLICT (id) DO NOTHING;

-- 5. Relationships across published vs draft revisions
INSERT INTO public.skill_category_memberships (skill_item_id, category_item_id, sort_order)
VALUES
  ('d0000000-0000-4000-8000-000000000021', 'd0000000-0000-4000-8000-000000000020', 0),
  ('d0000000-0000-4000-8000-000000000022', 'd0000000-0000-4000-8000-000000000020', 1)
ON CONFLICT (skill_item_id, category_item_id) DO NOTHING;

INSERT INTO public.project_revision_skills (project_revision_id, skill_item_id, sort_order)
VALUES
  -- Published rev 1 links both published skill #1 and unpublished skill #2 (public RPC filters #2 out)
  ('d1000000-0000-4000-8000-000000000010', 'd0000000-0000-4000-8000-000000000021', 0),
  ('d1000000-0000-4000-8000-000000000010', 'd0000000-0000-4000-8000-000000000022', 1),
  -- Draft rev 2 links skill #1 too
  ('d1000000-0000-4000-8000-000000000011', 'd0000000-0000-4000-8000-000000000021', 0)
ON CONFLICT (project_revision_id, skill_item_id) DO NOTHING;

INSERT INTO public.content_revision_media (revision_id, media_asset_id, usage_role, sort_order, alt_text_override)
VALUES
  ('d1000000-0000-4000-8000-000000000010', 'd4000000-0000-4000-8000-000000000001', 'project_cover', 0, 'Telemetry cover override alt text'),
  ('d1000000-0000-4000-8000-000000000011', 'd4000000-0000-4000-8000-000000000002', 'project_gallery', 0, NULL)
ON CONFLICT (revision_id, media_asset_id, usage_role) DO NOTHING;

-- 6. Set draft and published pointers cleanly
UPDATE public.content_items
   SET draft_revision_id = 'd1000000-0000-4000-8000-000000000002',
       published_revision_id = 'd1000000-0000-4000-8000-000000000001',
       published_is_enabled = true,
       published_at = COALESCE(published_at, pg_catalog.now())
 WHERE id = 'd0000000-0000-4000-8000-000000000001';

UPDATE public.content_items
   SET draft_revision_id = 'd1000000-0000-4000-8000-000000000003',
       published_revision_id = 'd1000000-0000-4000-8000-000000000003',
       published_is_enabled = true,
       published_at = COALESCE(published_at, pg_catalog.now())
 WHERE id = 'd0000000-0000-4000-8000-000000000002';

UPDATE public.content_items
   SET draft_revision_id = 'd1000000-0000-4000-8000-000000000004',
       published_revision_id = 'd1000000-0000-4000-8000-000000000004',
       published_is_enabled = true,
       published_at = COALESCE(published_at, pg_catalog.now())
 WHERE id = 'd0000000-0000-4000-8000-000000000003';

UPDATE public.content_items
   SET draft_revision_id = 'd1000000-0000-4000-8000-000000000011',
       published_revision_id = 'd1000000-0000-4000-8000-000000000010',
       published_slug = 'synthetic-telemetry-pipeline',
       published_is_enabled = true,
       published_at = COALESCE(published_at, pg_catalog.now())
 WHERE id = 'd0000000-0000-4000-8000-000000000010';

UPDATE public.content_items
   SET draft_revision_id = 'd1000000-0000-4000-8000-000000000012'
 WHERE id = 'd0000000-0000-4000-8000-000000000011';

UPDATE public.content_items
   SET draft_revision_id = 'd1000000-0000-4000-8000-000000000013',
       published_revision_id = 'd1000000-0000-4000-8000-000000000013',
       published_slug = 'hidden-published-project',
       published_is_enabled = false,
       published_at = COALESCE(published_at, pg_catalog.now())
 WHERE id = 'd0000000-0000-4000-8000-000000000012';

UPDATE public.content_items
   SET draft_revision_id = 'd1000000-0000-4000-8000-000000000014'
 WHERE id = 'd0000000-0000-4000-8000-000000000013';

UPDATE public.content_items
   SET draft_revision_id = 'd1000000-0000-4000-8000-000000000020',
       published_revision_id = 'd1000000-0000-4000-8000-000000000020',
       published_is_enabled = true,
       published_at = COALESCE(published_at, pg_catalog.now())
 WHERE id = 'd0000000-0000-4000-8000-000000000020';

UPDATE public.content_items
   SET draft_revision_id = 'd1000000-0000-4000-8000-000000000021',
       published_revision_id = 'd1000000-0000-4000-8000-000000000021',
       published_is_enabled = true,
       published_at = COALESCE(published_at, pg_catalog.now())
 WHERE id = 'd0000000-0000-4000-8000-000000000021';

UPDATE public.content_items
   SET draft_revision_id = 'd1000000-0000-4000-8000-000000000022'
 WHERE id = 'd0000000-0000-4000-8000-000000000022';

-- 7. Slug redirects (one active published redirect, one for a disabled/hidden item)
INSERT INTO public.content_slug_redirects (id, content_item_id, content_type, old_slug, new_slug)
VALUES
  (
    'd5000000-0000-4000-8000-000000000001',
    'd0000000-0000-4000-8000-000000000010',
    'project',
    'legacy-telemetry-pipeline',
    'synthetic-telemetry-pipeline'
  ),
  (
    'd5000000-0000-4000-8000-000000000002',
    'd0000000-0000-4000-8000-000000000012',
    'project',
    'old-hidden-project',
    'hidden-published-project'
  )
ON CONFLICT (id) DO NOTHING;

-- 8. Sample operational audit events
INSERT INTO public.content_audit_events (
  id,
  actor_user_id,
  content_item_id,
  media_asset_id,
  event_type,
  event_details
)
VALUES
  (
    'd6000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-a000-000000000001',
    'd0000000-0000-4000-8000-000000000010',
    NULL,
    'content_published',
    '{"seed":true,"published_slug":"synthetic-telemetry-pipeline"}'::jsonb
  ),
  (
    'd6000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-a000-000000000001',
    NULL,
    'd4000000-0000-4000-8000-000000000001',
    'media_promoted',
    '{"seed":true,"public_object_path":"seed/public/synthetic-telemetry-cover.webp"}'::jsonb
  )
ON CONFLICT (id) DO NOTHING;

COMMIT;
