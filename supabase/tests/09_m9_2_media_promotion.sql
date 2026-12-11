-- M9.2 trusted media-promotion database boundary tests.
BEGIN;
SELECT extensions.plan(9);

SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid='public.media_assets'::regclass AND pg_get_constraintdef(oid) LIKE '%promoting%'), 'media_assets permits the promoting lifecycle state');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid='public.media_assets'::regclass AND attname='promotion_token'), 'media_assets stores the server reservation token');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid='public.media_assets'::regclass AND attname='verified_at'), 'media_assets records trusted verification separately from intake metadata');
SELECT extensions.is(pg_catalog.has_function_privilege('anon','public.reserve_media_promotion(uuid,uuid)','EXECUTE'),false,'anon cannot reserve promotion');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated','public.reserve_media_promotion(uuid,uuid)','EXECUTE'),false,'authenticated cannot reserve promotion');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated','public.complete_media_promotion(uuid,uuid,text,text,bigint,integer,integer,text,uuid)','EXECUTE'),false,'authenticated cannot complete promotion');
SELECT extensions.is(pg_catalog.has_function_privilege('authenticated','public.fail_media_promotion(uuid,uuid,uuid,boolean)','EXECUTE'),false,'authenticated cannot reset promotion');
SELECT extensions.ok(pg_catalog.has_function_privilege('service_role','public.reserve_media_promotion(uuid,uuid)','EXECUTE'),'service_role may reserve promotion');
SELECT extensions.ok(pg_catalog.has_function_privilege('service_role','public.complete_media_promotion(uuid,uuid,text,text,bigint,integer,integer,text,uuid)','EXECUTE'),'service_role may complete promotion');

SELECT * FROM extensions.finish();
ROLLBACK;
