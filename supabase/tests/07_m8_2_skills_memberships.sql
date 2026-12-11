-- M8.2 pgTAP Security & Membership Integrity Tests:
-- skill_category_revision_skills, save_skill_category_draft_checked, and atomic publish sync.

BEGIN;

SELECT extensions.plan(26);

-- 1. Table & privilege boundaries on public.skill_category_revision_skills
SELECT extensions.has_table(
  'public',
  'skill_category_revision_skills',
  'skill_category_revision_skills table exists'
);

SELECT extensions.is(
  (
    SELECT c.relrowsecurity
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = 'skill_category_revision_skills'
  ),
  true,
  'RLS is enabled on skill_category_revision_skills'
);

SELECT extensions.is(
  pg_catalog.has_table_privilege('anon', 'public.skill_category_revision_skills', 'SELECT'),
  false,
  'anon lacks SELECT privilege on skill_category_revision_skills'
);

SELECT extensions.is(
  pg_catalog.has_table_privilege('authenticated', 'public.skill_category_revision_skills', 'INSERT'),
  false,
  'authenticated lacks INSERT privilege on skill_category_revision_skills'
);

SELECT extensions.is(
  pg_catalog.has_table_privilege('authenticated', 'public.skill_category_revision_skills', 'UPDATE'),
  false,
  'authenticated lacks UPDATE privilege on skill_category_revision_skills'
);

SELECT extensions.is(
  pg_catalog.has_table_privilege('authenticated', 'public.skill_category_revision_skills', 'DELETE'),
  false,
  'authenticated lacks DELETE privilege on skill_category_revision_skills'
);

-- 2. RPC execution grants for save_skill_category_draft_checked
SELECT extensions.is(
  pg_catalog.has_function_privilege(
    'public',
    'public.save_skill_category_draft_checked(uuid, uuid, jsonb, integer, integer, boolean, uuid[])',
    'EXECUTE'
  ),
  false,
  'PUBLIC lacks EXECUTE on save_skill_category_draft_checked'
);

SELECT extensions.is(
  pg_catalog.has_function_privilege(
    'anon',
    'public.save_skill_category_draft_checked(uuid, uuid, jsonb, integer, integer, boolean, uuid[])',
    'EXECUTE'
  ),
  false,
  'anon lacks EXECUTE on save_skill_category_draft_checked'
);

SELECT extensions.is(
  pg_catalog.has_function_privilege(
    'authenticated',
    'public.save_skill_category_draft_checked(uuid, uuid, jsonb, integer, integer, boolean, uuid[])',
    'EXECUTE'
  ),
  true,
  'authenticated has EXECUTE on save_skill_category_draft_checked'
);

SELECT extensions.is(
  pg_catalog.has_function_privilege(
    'service_role',
    'public.save_skill_category_draft_checked(uuid, uuid, jsonb, integer, integer, boolean, uuid[])',
    'EXECUTE'
  ),
  true,
  'service_role has EXECUTE on save_skill_category_draft_checked'
);

-- 3. Non-owner / anon callers rejected by RPC and direct reads
SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE anon;
    SELECT * FROM public.save_skill_category_draft_checked(
      NULL, NULL, '{"name":"Anon Cat","description":"Blocked"}'::jsonb, 1, 0, true, NULL
    );
  $$,
  '42501',
  NULL,
  'anon caller is rejected by save_skill_category_draft_checked'
);

SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000002","role":"authenticated"}', true);
SELECT pg_catalog.set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000002', true);

SELECT extensions.throws_ok(
  $$
    SET LOCAL ROLE authenticated;
    SELECT * FROM public.save_skill_category_draft_checked(
      NULL, NULL, '{"name":"NonOwner Cat","description":"Blocked"}'::jsonb, 1, 0, true, NULL
    );
  $$,
  '42501',
  NULL,
  'authenticated non-owner is rejected by save_skill_category_draft_checked'
);

SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.skill_category_revision_skills),
  0,
  'authenticated non-owner reads zero rows from skill_category_revision_skills'
);
RESET ROLE;

RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000001","role":"authenticated"}', true);
SELECT pg_catalog.set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000001', true);

-- Create two isolated skills and an isolated category as owner
CREATE TEMP TABLE _m82_ids (
  k text PRIMARY KEY,
  v uuid NOT NULL
);
GRANT ALL ON TABLE _m82_ids TO PUBLIC;

DO $$
DECLARE
  v_skill_1 record;
  v_skill_2 record;
  v_skill_draft record;
  v_cat record;
BEGIN
  SET LOCAL ROLE authenticated;

  SELECT * INTO v_skill_1 FROM public.save_content_draft_checked(
    NULL, NULL, 'skill', '{"name":"M82 Rust","proficiencyLabel":"Core"}'::jsonb, 1, NULL, 0, true, NULL, NULL
  );
  SELECT * INTO v_skill_2 FROM public.save_content_draft_checked(
    NULL, NULL, 'skill', '{"name":"M82 Postgres"}'::jsonb, 1, NULL, 1, true, NULL, NULL
  );
  SELECT * INTO v_skill_draft FROM public.save_content_draft_checked(
    NULL, NULL, 'skill', '{"name":"M82 Draft Only Skill"}'::jsonb, 1, NULL, 2, true, NULL, NULL
  );

  SELECT * INTO v_cat FROM public.save_skill_category_draft_checked(
    NULL,
    NULL,
    '{"name":"M82 Systems","description":"Isolated category test."}'::jsonb,
    1,
    90,
    true,
    ARRAY[v_skill_1.content_item_id]
  );

  RESET ROLE;

  INSERT INTO _m82_ids (k, v) VALUES
    ('skill_1_id', v_skill_1.content_item_id),
    ('skill_1_rev1', v_skill_1.revision_id),
    ('skill_2_id', v_skill_2.content_item_id),
    ('skill_2_rev1', v_skill_2.revision_id),
    ('skill_draft_id', v_skill_draft.content_item_id),
    ('cat_id', v_cat.content_item_id),
    ('cat_rev1', v_cat.revision_id);
END;
$$;

-- 4. Draft save does NOT touch skill_category_memberships
SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.skill_category_memberships
     WHERE category_item_id = (SELECT v FROM _m82_ids WHERE k = 'cat_id')
  ),
  0,
  'saving category draft does not insert into published skill_category_memberships'
);

-- Reject duplicate skill IDs in category draft
SELECT extensions.throws_ok(
  format(
    $$
      SET LOCAL ROLE authenticated;
      SELECT * FROM public.save_skill_category_draft_checked(
        %L::uuid,
        %L::uuid,
        '{"name":"M82 Systems","description":"Dup check."}'::jsonb,
        1,
        90,
        true,
        ARRAY[%L::uuid, %L::uuid]
      );
    $$,
    (SELECT v FROM _m82_ids WHERE k = 'cat_id'),
    (SELECT v FROM _m82_ids WHERE k = 'cat_rev1'),
    (SELECT v FROM _m82_ids WHERE k = 'skill_1_id'),
    (SELECT v FROM _m82_ids WHERE k = 'skill_1_id')
  ),
  '23514',
  NULL,
  'save_skill_category_draft_checked rejects duplicate skill_item_ids in same category revision'
);

-- Reject non-skill UUID (e.g. passing category ID as skill ID)
SELECT extensions.throws_ok(
  format(
    $$
      SET LOCAL ROLE authenticated;
      SELECT * FROM public.save_skill_category_draft_checked(
        %L::uuid,
        %L::uuid,
        '{"name":"M82 Systems","description":"Type check."}'::jsonb,
        1,
        90,
        true,
        ARRAY[%L::uuid]
      );
    $$,
    (SELECT v FROM _m82_ids WHERE k = 'cat_id'),
    (SELECT v FROM _m82_ids WHERE k = 'cat_rev1'),
    (SELECT v FROM _m82_ids WHERE k = 'cat_id')
  ),
  '23514',
  NULL,
  'save_skill_category_draft_checked rejects non-skill content_item_id references'
);

-- Stale revision concurrency rejection
SELECT extensions.throws_ok(
  format(
    $$
      SET LOCAL ROLE authenticated;
      SELECT * FROM public.save_skill_category_draft_checked(
        %L::uuid,
        '00000000-0000-4000-8000-000000000999'::uuid,
        '{"name":"Stale Write","description":"Should reject."}'::jsonb,
        1,
        90,
        true,
        ARRAY[%L::uuid]
      );
    $$,
    (SELECT v FROM _m82_ids WHERE k = 'cat_id'),
    (SELECT v FROM _m82_ids WHERE k = 'skill_1_id')
  ),
  '40001',
  NULL,
  'save_skill_category_draft_checked rejects stale expected_draft_revision_id'
);

-- Publishing category BEFORE publishing its member skill fails
RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claims', '', true);
SELECT pg_catalog.set_config('request.jwt.claim.sub', '', true);

SELECT extensions.throws_ok(
  format(
    $$
      SET LOCAL ROLE service_role;
      SELECT * FROM public.publish_content_item(
        %L::uuid,
        %L::uuid,
        '00000000-0000-4000-a000-000000000001'::uuid
      );
    $$,
    (SELECT v FROM _m82_ids WHERE k = 'cat_id'),
    (SELECT v FROM _m82_ids WHERE k = 'cat_rev1')
  ),
  '23514',
  NULL,
  'publish_content_item rejects skill_category whose member skill is unpublished'
);

-- Publish skill_1 and skill_2, then publish cat rev1
DO $$
BEGIN
  SET LOCAL ROLE service_role;
  PERFORM * FROM public.publish_content_item(
    (SELECT v FROM _m82_ids WHERE k = 'skill_1_id'),
    (SELECT v FROM _m82_ids WHERE k = 'skill_1_rev1'),
    '00000000-0000-4000-a000-000000000001'::uuid
  );
  PERFORM * FROM public.publish_content_item(
    (SELECT v FROM _m82_ids WHERE k = 'skill_2_id'),
    (SELECT v FROM _m82_ids WHERE k = 'skill_2_rev1'),
    '00000000-0000-4000-a000-000000000001'::uuid
  );
  PERFORM * FROM public.publish_content_item(
    (SELECT v FROM _m82_ids WHERE k = 'cat_id'),
    (SELECT v FROM _m82_ids WHERE k = 'cat_rev1'),
    '00000000-0000-4000-a000-000000000001'::uuid
  );
  RESET ROLE;
END;
$$;

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.skill_category_memberships
     WHERE category_item_id = (SELECT v FROM _m82_ids WHERE k = 'cat_id')
  ),
  1,
  'publish_content_item materializes rev1 skill_category_memberships'
);

-- Save rev2 draft with reordered skill_2 + skill_1 WITHOUT publishing rev2
SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000001","role":"authenticated"}', true);
SELECT pg_catalog.set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000001', true);

DO $$
DECLARE
  v_rev2 record;
BEGIN
  SET LOCAL ROLE authenticated;
  SELECT * INTO v_rev2 FROM public.save_skill_category_draft_checked(
    (SELECT v FROM _m82_ids WHERE k = 'cat_id'),
    (SELECT v FROM _m82_ids WHERE k = 'cat_rev1'),
    '{"name":"M82 Systems Draft v2","description":"Draft rev2 should not leak."}'::jsonb,
    1,
    90,
    true,
    ARRAY[(SELECT v FROM _m82_ids WHERE k = 'skill_2_id'), (SELECT v FROM _m82_ids WHERE k = 'skill_1_id')]
  );
  RESET ROLE;
  INSERT INTO _m82_ids (k, v) VALUES ('cat_rev2', v_rev2.revision_id);
END;
$$;

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.skill_category_memberships
     WHERE category_item_id = (SELECT v FROM _m82_ids WHERE k = 'cat_id')
  ),
  1,
  'saving rev2 draft keeps published skill_category_memberships unchanged at rev1'
);

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.get_published_skill_category_memberships()
     WHERE category_item_id = (SELECT v FROM _m82_ids WHERE k = 'cat_id')
  ),
  1,
  'public membership RPC returns only rev1 published membership while rev2 stays draft'
);

-- Historical rev1 revision links remain intact & immutable
SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.skill_category_revision_skills
     WHERE category_revision_id = (SELECT v FROM _m82_ids WHERE k = 'cat_rev1')
  ),
  1,
  'rev1 historical membership selection remains intact after rev2 draft save'
);

SELECT extensions.throws_ok(
  format(
    $$
      SET LOCAL ROLE service_role;
      DELETE FROM public.skill_category_revision_skills
       WHERE category_revision_id = %L::uuid;
    $$,
    (SELECT v FROM _m82_ids WHERE k = 'cat_rev1')
  ),
  '23514',
  NULL,
  'skill_category_revision_skills rows are immutable against delete'
);

-- Publishing rev2 atomically syncs skill_category_memberships to [skill_2 (0), skill_1 (1)]
RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claims', '', true);
SELECT pg_catalog.set_config('request.jwt.claim.sub', '', true);

DO $$
BEGIN
  SET LOCAL ROLE service_role;
  PERFORM * FROM public.publish_content_item(
    (SELECT v FROM _m82_ids WHERE k = 'cat_id'),
    (SELECT v FROM _m82_ids WHERE k = 'cat_rev2'),
    '00000000-0000-4000-a000-000000000001'::uuid
  );
  RESET ROLE;
END;
$$;

SELECT extensions.is(
  (
    SELECT string_agg(m.skill_item_id::text || ':' || m.sort_order::text, ',')
      FROM (
        SELECT skill_item_id, sort_order
          FROM public.get_published_skill_category_memberships()
         WHERE category_item_id = (SELECT v FROM _m82_ids WHERE k = 'cat_id')
         ORDER BY sort_order ASC
      ) m
  ),
  (SELECT v::text FROM _m82_ids WHERE k = 'skill_2_id') || ':0,' || (SELECT v::text FROM _m82_ids WHERE k = 'skill_1_id') || ':1',
  'publishing rev2 updates published memberships and preserves exact order'
);

-- Unpublishing skill_2 immediately excludes it from public membership RPC
SELECT pg_catalog.set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-a000-000000000001","role":"authenticated"}', true);
SELECT pg_catalog.set_config('request.jwt.claim.sub', '00000000-0000-4000-a000-000000000001', true);

DO $$
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM * FROM public.unpublish_content_item((SELECT v FROM _m82_ids WHERE k = 'skill_2_id'));
  RESET ROLE;
END;
$$;

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.get_published_skill_category_memberships()
     WHERE category_item_id = (SELECT v FROM _m82_ids WHERE k = 'cat_id')
       AND skill_item_id = (SELECT v FROM _m82_ids WHERE k = 'skill_2_id')
  ),
  0,
  'unpublishing member skill excludes it from get_published_skill_category_memberships'
);

-- Unpublishing category excludes all its memberships from public RPC without erasing revision history
DO $$
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM * FROM public.unpublish_content_item((SELECT v FROM _m82_ids WHERE k = 'cat_id'));
  RESET ROLE;
END;
$$;

SELECT extensions.is(
  (
    SELECT count(*)::integer
      FROM public.get_published_skill_category_memberships()
     WHERE category_item_id = (SELECT v FROM _m82_ids WHERE k = 'cat_id')
  ),
  0,
  'unpublishing skill_category excludes its memberships from get_published_skill_category_memberships'
);

SELECT * FROM extensions.finish();

ROLLBACK;
