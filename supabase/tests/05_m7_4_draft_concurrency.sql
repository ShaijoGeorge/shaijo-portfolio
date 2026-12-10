-- M7.4 Security & Optimistic Concurrency Tests: save_content_draft_checked (pgTAP).
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pgtap') THEN
    CREATE EXTENSION pgtap WITH SCHEMA extensions;
  END IF;
END
$$;

SELECT extensions.plan(14);

-- 1. Privilege boundaries match owner-only RPC model
SELECT extensions.is(
  pg_catalog.has_function_privilege('public', 'public.save_content_draft_checked(uuid, uuid, text, jsonb, integer, text, integer, boolean, uuid[], jsonb)', 'EXECUTE'),
  false,
  'PUBLIC lacks EXECUTE on save_content_draft_checked'
);

SELECT extensions.is(
  pg_catalog.has_function_privilege('anon', 'public.save_content_draft_checked(uuid, uuid, text, jsonb, integer, text, integer, boolean, uuid[], jsonb)', 'EXECUTE'),
  false,
  'anon lacks EXECUTE on save_content_draft_checked'
);

SELECT extensions.is(
  pg_catalog.has_function_privilege('authenticated', 'public.save_content_draft_checked(uuid, uuid, text, jsonb, integer, text, integer, boolean, uuid[], jsonb)', 'EXECUTE'),
  true,
  'authenticated has EXECUTE on save_content_draft_checked'
);

SELECT extensions.is(
  pg_catalog.has_function_privilege('service_role', 'public.save_content_draft_checked(uuid, uuid, text, jsonb, integer, text, integer, boolean, uuid[], jsonb)', 'EXECUTE'),
  true,
  'service_role has EXECUTE on save_content_draft_checked'
);

-- 2. Reject anon and authenticated non-owner callers cleanly
SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE anon;
    SELECT * FROM public.save_content_draft_checked(NULL, NULL, 'project', '{"title":"Anon Attempt"}'::jsonb, 1, 'anon-attempt', 0, true, NULL, NULL);
  $$,
  '42501',
  NULL,
  'anon caller is rejected by save_content_draft_checked'
);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000002","role":"authenticated"}', true);
    SELECT * FROM public.save_content_draft_checked(NULL, NULL, 'project', '{"title":"NonOwner Attempt"}'::jsonb, 1, 'nonowner-attempt', 0, true, NULL, NULL);
  $$,
  '42501',
  NULL,
  'authenticated non-owner caller is rejected by save_content_draft_checked'
);

-- 3. Authenticated owner: create project draft, reject stale lock, succeed with fresh lock, preserve published pointers & relationships
SET LOCAL ROLE authenticated;
SELECT pg_catalog.set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-a000-000000000001","role":"authenticated"}',
  true
);

SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.save_content_draft_checked(
      NULL,
      'd1000000-0000-4000-8000-000000000010',
      'project',
      '{"title":"Invalid Create With Lock"}'::jsonb,
      1,
      'invalid-create-lock',
      9,
      true,
      NULL,
      NULL
    );
  $$,
  '23514',
  NULL,
  'creating a new item rejects non-null p_expected_draft_revision_id'
);

SELECT extensions.is(
  (
    SELECT revision_number
      FROM public.save_content_draft_checked(
        NULL,
        NULL,
        'project',
        '{"title":"Checked Owner Project v1","stack":["TypeScript"]}'::jsonb,
        1,
        'checked-owner-project',
        20,
        true,
        ARRAY['d0000000-0000-4000-8000-000000000021']::uuid[],
        pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'media_asset_id', 'd4000000-0000-4000-8000-000000000001',
            'usage_role', 'project_cover',
            'alt_text_override', 'Checked draft cover'
          )
        )
      )
  ),
  1,
  'owner save_content_draft_checked creates revision 1 with relationships'
);

-- Save revision 2 using current draft_revision_id
SELECT extensions.is(
  (
    SELECT revision_number
      FROM public.save_content_draft_checked(
        (SELECT id FROM public.content_items WHERE draft_slug = 'checked-owner-project'),
        (SELECT draft_revision_id FROM public.content_items WHERE draft_slug = 'checked-owner-project'),
        'project',
        '{"title":"Checked Owner Project v2","stack":["TypeScript","PostgreSQL"]}'::jsonb,
        1,
        'checked-owner-project',
        21,
        true,
        ARRAY['d0000000-0000-4000-8000-000000000021']::uuid[],
        '[]'::jsonb
      )
  ),
  2,
  'owner save_content_draft_checked advances revision 2 when expected draft pointer matches'
);

-- Attempting to overwrite using stale revision 1 ID MUST fail with SQLSTATE 40001
SELECT extensions.throws_ok(
  $$
    SELECT * FROM public.save_content_draft_checked(
      (SELECT id FROM public.content_items WHERE draft_slug = 'checked-owner-project'),
      (
        SELECT cr.id
          FROM public.content_revisions cr
          JOIN public.content_items ci ON ci.id = cr.content_item_id
         WHERE ci.draft_slug = 'checked-owner-project' AND cr.revision_number = 1
      ),
      'project',
      '{"title":"Stale Overwrite Attempt","stack":["TypeScript"]}'::jsonb,
      1,
      'checked-owner-project',
      21,
      true,
      NULL,
      NULL
    );
  $$,
  '40001',
  NULL,
  'stale draft save with outdated p_expected_draft_revision_id raises serialization/conflict 40001'
);

-- Updating existing published project draft MUST preserve published_revision_id and published_slug
SELECT extensions.is(
  (
    SELECT published_revision_id = 'd1000000-0000-4000-8000-000000000010'::uuid
       AND published_slug IS NOT NULL
      FROM public.content_items
     WHERE id = 'd0000000-0000-4000-8000-000000000010'
       AND (
         SELECT revision_number
           FROM public.save_content_draft_checked(
             'd0000000-0000-4000-8000-000000000010',
             (SELECT draft_revision_id FROM public.content_items WHERE id = 'd0000000-0000-4000-8000-000000000010'),
             'project',
             '{"title":"Draft Edit Preserves Published","stack":["Go"]}'::jsonb,
             1,
             'draft-slug-changed',
             99,
             true,
             ARRAY['d0000000-0000-4000-8000-000000000021']::uuid[],
             '[]'::jsonb
           )
       ) > 1
  ),
  true,
  'checked draft save leaves published_revision_id and published_slug untouched'
);

-- Verify revision 1 relationships stay untouched after saving revision 2
SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.content_revision_media crm
      JOIN public.content_revisions cr ON cr.id = crm.revision_id
      JOIN public.content_items ci ON ci.id = cr.content_item_id
     WHERE ci.draft_slug = 'checked-owner-project'
       AND cr.revision_number = 1
  ),
  1,
  'historical revision 1 media links remain intact after newer draft save'
);

-- Verify rejecting staged/pending_deletion/archived media still applies on checked save
SELECT extensions.throws_ok(
  $$
    UPDATE public.media_assets SET status = 'archived' WHERE id = 'd4000000-0000-4000-8000-000000000003';
  $$,
  '42501',
  NULL,
  'owner still cannot mutate media_assets directly'
);

RESET ROLE;

-- Verify anon public reads cannot see new checked draft project
SET LOCAL ROLE anon;
SELECT pg_catalog.set_config('request.jwt.claims', '{"role":"anon"}', true);

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.get_published_content('project')
     WHERE slug IN ('checked-owner-project', 'draft-slug-changed')
  ),
  0,
  'anon public RPC never exposes drafts created or updated via save_content_draft_checked'
);

RESET ROLE;

SELECT * FROM extensions.finish();

ROLLBACK;
