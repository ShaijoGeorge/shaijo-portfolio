# Portfolio Database Architecture & RPC Reference (M5.1–M7.5)

This document describes the **currently implemented** PostgreSQL 17 / Supabase schema, Row Level Security (RLS), Storage buckets, RPC workflows, local seed data, and pgTAP verification suite under [supabase/](../supabase).

## 1. Migration Overview

| Migration | Scope | Implemented Objects |
|---|---|---|
| [0001_create_schemas_and_content_primitives.sql](../supabase/migrations/0001_create_schemas_and_content_primitives.sql) | Schemas & core content | `private` schema, `private.set_updated_at()`, `private.prevent_content_item_type_change()`, `private.prevent_content_revision_mutation()`, `public.portfolio_admins`, `public.content_items`, `public.content_revisions`, deferrable composite pointer FKs |
| [0002_create_relationships_redirects_and_audit.sql](../supabase/migrations/0002_create_relationships_redirects_and_audit.sql) | Relations, redirects & audit | `public.project_revision_skills`, `public.skill_category_memberships`, `public.content_slug_redirects`, `public.content_audit_events`, type/loop/retired-slug triggers in `private` |
| [0003_create_media_assets_and_links.sql](../supabase/migrations/0003_create_media_assets_and_links.sql) | Media registry & links | `public.media_assets`, `public.content_revision_media`, `fk_content_audit_events_media_asset`, `private.enforce_content_revision_media_integrity()` |
| [0004_create_admin_helper_and_rls.sql](../supabase/migrations/0004_create_admin_helper_and_rls.sql) | Admin check, RLS & write revocations | `private.is_portfolio_admin()`, RLS enabled across all 9 tables, owner-only `SELECT` policies, `anon` all-privilege revocation, `authenticated` write revocations |
| [0005_create_storage_buckets_and_policies.sql](../supabase/migrations/0005_create_storage_buckets_and_policies.sql) | Storage buckets & policies | `portfolio-staging` (private, 10 MiB, allowlisted MIME types), `portfolio-public` (public read, 10 MiB, allowlisted MIME types), owner-only bucket/object listing and staging upload policies |
| [0006_create_public_read_rpcs.sql](../supabase/migrations/0006_create_public_read_rpcs.sql) | Public read RPCs | `get_published_content`, `get_published_project_skills`, `get_published_content_media`, `get_published_slug_redirects` |
| [0007_create_owner_and_trusted_rpcs.sql](../supabase/migrations/0007_create_owner_and_trusted_rpcs.sql) | Owner & trusted RPCs | `save_content_draft`, `unpublish_content_item`, `register_staged_media`, `update_staged_media_metadata`, `publish_content_item`, `set_content_published_visibility`, `delete_unused_media` |
| [0008_create_portfolio_snapshots_bucket.sql](../supabase/migrations/0008_create_portfolio_snapshots_bucket.sql) | Published snapshots bucket & skill membership RPC | `portfolio-snapshots` bucket (`public = true`, 2 MiB, `application/json` only, owner-only listing, `service_role`-only writes/deletes), `get_published_skill_category_memberships()` |
| [0009_add_save_project_draft_concurrency.sql](../supabase/migrations/0009_add_save_project_draft_concurrency.sql) | Optimistic-concurrency draft saving | `save_content_draft_checked()` owner-only wrapper verifying `p_expected_draft_revision_id` under `FOR UPDATE` before delegating to `save_content_draft` |
| [0010_add_publish_snapshot_coordination.sql](../supabase/migrations/0010_add_publish_snapshot_coordination.sql) | Trusted publish lock & snapshot state | `public.portfolio_publish_state` singleton coordination table (owner `SELECT` RLS, zero direct writes), `acquire_snapshot_publish_lock()`, and `complete_snapshot_publish_lock()` (`service_role` only) |
| [0011_add_skill_category_revision_memberships.sql](../supabase/migrations/0011_add_skill_category_revision_memberships.sql) | Versioned skill category memberships | `public.skill_category_revision_skills` (immutable per-revision ordered skill links with owner `SELECT` RLS and direct writes revoked), `save_skill_category_draft_checked()` atomic owner draft RPC, and atomic `skill_category_memberships` sync inside `publish_content_item()` |
| [0014_add_trusted_media_promotion.sql](../supabase/migrations/0014_add_trusted_media_promotion.sql) | Trusted media promotion | `promoting` lease state, verified metadata, and service-role-only `reserve_media_promotion`, `complete_media_promotion`, and `fail_media_promotion` RPCs |

## 2. Schema & Integrity Guarantees

- **Permanent identity & separated draft/published pointers:** `public.content_items` separates `draft_slug`, `draft_revision_id`, `draft_sort_order`, and `draft_is_enabled` from `published_slug`, `published_revision_id`, `published_sort_order`, `published_is_enabled`, and `published_at`.
- **Same-item composite FKs:** `fk_content_items_draft_revision` and `fk_content_items_published_revision` (`DEFERRABLE INITIALLY DEFERRED`) enforce `(revision_id, content_item_id)` matching so a pointer can never reference another item's revision.
- **Immutable revision history:** `public.content_revisions` blocks `UPDATE` on payload/identity fields and blocks `DELETE` via `private.prevent_content_revision_mutation()`.
- **Singleton & slug guarantees:** Unarchived singletons (`profile`, `site_settings`, `section_configuration`) are unique per type via `uq_content_items_singletons`; slugs enforce `^[a-z0-9]+(?:-[a-z0-9]+)*$`; `content_slug_redirects` rejects self-redirects, active published-slug aliasing, multi-hop cycles, and retired-slug reuse while conflicting redirects exist.
- **Project stack labels:** `ProjectItem.stack: string[]` remains stored inside `project` JSONB payloads; `public.project_revision_skills` provides an optional normalized cross-reference without requiring every stack string to map to a global skill item.
- **Trusted promotion state:** `public.media_assets` adds `'promoting'` with a token-matched, server-controlled lease. The Edge Function verifies actual PNG/JPEG/WebP bytes, dimensions, size, and SHA-256 before a non-overwriting public upload; PDF promotion fails closed pending an approved parser/scanner. An ambiguous upload or completion failure remains `promoting` for safe reconciliation, while known pre-upload or verification failures return to `staged`.

## 3. Schema, Table, Storage & RPC Permission Matrix

`api.schemas` in [supabase/config.jsonc](../supabase/config.jsonc) exposes `public` only; `private` is excluded from PostgREST.

### Tables & Storage

| Surface | `PUBLIC` | `anon` | `authenticated` (non-owner) | `authenticated` (owner) | `service_role` |
|---|---|---|---|---|---|
| `private` schema & helpers | No access | No access | `USAGE` (`is_portfolio_admin()` returns `false`) | `USAGE` (`is_portfolio_admin()` returns `true`) | `USAGE` & `EXECUTE` |
| `public.portfolio_publish_state` & the 9 core `public.*` tables | No access | No access | `SELECT` granted, RLS returns `0` rows; no writes | `SELECT` permitted via RLS; **direct `INSERT`/`UPDATE`/`DELETE` revoked** | Full access |
| `storage.buckets` | No access | `0` rows | `0` rows | `SELECT` on portfolio buckets only | Full access |
| `storage.objects` (`portfolio-staging`) | No access | `0` rows, no writes | `0` rows, no writes | `SELECT` & `INSERT` only (no browser `UPDATE`/`DELETE`) | Full access |
| `storage.objects` (`portfolio-public`) | Public URL read (`public = true`) | Direct URL read only; `0` rows on listing, no writes | Direct URL read only; `0` rows on listing, no writes | Listing `SELECT` only; **no browser `INSERT`/`UPDATE`/`DELETE`** | Full access |
| `storage.objects` (`portfolio-snapshots`) | Public URL read (`public = true`) | Direct URL read only; `0` rows on listing, no writes | Direct URL read only; `0` rows on listing, no writes | Listing `SELECT` only; **no browser `INSERT`/`UPDATE`/`DELETE`** | Full access |

### Published Snapshot Versioning & Caching Design (`portfolio-snapshots`)

- **Immutable versioned snapshots:** `snapshots/v1/portfolio-<sha256>.json` contains validated `PublishedPortfolioData` JSON only (never draft, disabled, archived, or internal audit metadata) and is intended to be uploaded with long-lived immutable caching (`Cache-Control: public, max-age=31536000, immutable`).
- **Mutable active manifest:** `manifests/latest.json` points consumers to the active versioned snapshot path/checksum and publication timestamp using short revalidating cache headers (`Cache-Control: public, max-age=0, must-revalidate` or short CDN `s-maxage` + `stale-while-revalidate`) so builds and clients never serve stale cached payloads.
- **Public boundary:** `portfolio-snapshots` restricts uploads to `application/json` (2 MiB limit), disables object enumeration for anonymous/non-owner roles, and restricts writes/updates/deletes strictly to `service_role`.

### Implemented RPCs

All 15 functions pin `SET search_path = ''`, schema-qualify all objects, and revoke default `PUBLIC` execution.

| Function | Privilege Grant | Authorization Check | Purpose |
|---|---|---|---|
| `public.get_published_content(p_content_type text DEFAULT NULL)` | `anon`, `authenticated`, `service_role` | Public-safe read projection (`SECURITY DEFINER`) | Returns enabled, unarchived, currently published items and `published_revision_id` payloads only |
| `public.get_published_project_skills()` | `anon`, `authenticated`, `service_role` | Public-safe read projection (`SECURITY DEFINER`) | Returns published skills linked to published project revisions |
| `public.get_published_skill_category_memberships()` | `anon`, `authenticated`, `service_role` | Public-safe read projection (`SECURITY DEFINER`) | Returns normalized skill-to-category memberships strictly for published, enabled, non-archived skills and categories |
| `public.get_published_content_media()` | `anon`, `authenticated`, `service_role` | Public-safe read projection (`SECURITY DEFINER`) | Returns `'public'` media metadata (with `COALESCE(alt_text_override, default_alt_text)`) linked to published revisions; omits `staging_object_path` |
| `public.get_published_slug_redirects()` | `anon`, `authenticated`, `service_role` | Public-safe read projection (`SECURITY DEFINER`) | Returns active published redirects pointing to enabled items' current `published_slug` |
| `public.save_content_draft(...)` | `authenticated`, `service_role` | `private.is_portfolio_admin()` (or `service_role`) | Creates/updates item draft metadata and appends a new immutable revision (+ optional skill/media links); never alters `published_*` |
| `public.save_content_draft_checked(...)` | `authenticated`, `service_role` | `private.is_portfolio_admin()` (or `service_role`) | Enforces optimistic concurrency (`p_expected_draft_revision_id`) under `FOR UPDATE` (`40001` on stale conflict) before delegating to `save_content_draft(...)` |
| `public.save_skill_category_draft_checked(...)` | `authenticated`, `service_role` | `private.is_portfolio_admin()` (or `service_role`) | Atomically creates a `skill_category` revision + immutable `skill_category_revision_skills` ordered member rows without mutating published `skill_category_memberships` |
| `public.unpublish_content_item(p_content_item_id uuid)` | `authenticated`, `service_role` | `private.is_portfolio_admin()` (or `service_role`) | Clears `published_revision_id`, `published_slug`, `published_is_enabled`, and `published_at`; preserves drafts/history and logs `content_unpublished` |
| `public.register_staged_media(...)` | `authenticated`, `service_role` | `private.is_portfolio_admin()` (or `service_role`) | Registers newly uploaded `portfolio-staging` object metadata strictly in `staged` status |
| `public.update_staged_media_metadata(...)` | `authenticated`, `service_role` | `private.is_portfolio_admin()` (or `service_role`) | Updates `default_alt_text`, `caption`, and optional `original_filename` for `staged` assets only |
| `public.publish_content_item(p_content_item_id, p_expected_revision_id, p_actor_user_id)` | **`service_role` only** | Explicit `service_role` + allowlisted actor check | Atomically updates `published_*` from validated draft, verifies media is `public`, flattens/inserts redirects, logs `content_published` |
| `public.set_content_published_visibility(p_content_item_id, p_is_enabled, p_actor_user_id)` | **`service_role` only** | Explicit `service_role` + allowlisted actor check | Toggles `published_is_enabled` on already-published items and logs `content_published` / `content_unpublished` |
| `public.delete_unused_media(p_media_asset_id, p_actor_user_id)` | **`service_role` only** | Explicit `service_role` + allowlisted actor check | Verifies zero `content_revision_media` references across all revisions (draft, published, historical), sets `pending_deletion`, logs `media_deletion_requested`, returns paths without deleting Storage binaries |
| `public.acquire_snapshot_publish_lock(p_ttl_seconds)` | **`service_role` only** | Explicit `service_role` (`SECURITY DEFINER`) | Atomically claims an expiring DB-backed snapshot lock and increments monotonic `snapshot_generation` (`40001` if active lock held) |
| `public.complete_snapshot_publish_lock(...)` | **`service_role` only** | Explicit `service_role` + `p_lock_token` check | Persists committed snapshot manifest & deploy request outcome and releases the publish lock cleanly |

## 4. Public RPC Response Contracts

- `get_published_content(p_content_type)`: `(id uuid, content_type text, slug text, sort_order integer, schema_version integer, payload jsonb, published_at timestamptz)`
- `get_published_project_skills()`: `(project_item_id uuid, project_slug text, skill_item_id uuid, sort_order integer, skill_schema_version integer, skill_payload jsonb)`
- `get_published_content_media()`: `(content_item_id uuid, content_type text, slug text, media_asset_id uuid, usage_role text, sort_order integer, public_object_path text, mime_type text, byte_size bigint, width integer, height integer, alt_text text, caption text)`
- `get_published_skill_category_memberships()`: `(skill_item_id uuid, category_item_id uuid, sort_order integer)`
- `get_published_slug_redirects()`: `(content_item_id uuid, content_type text, old_slug text, new_slug text)`

## 5. Security Boundaries & Deferred Milestones

- **M7 Publishing Boundary (`assemblePublishedPortfolio()` + `validatePortfolioData()`):** `publish_content_item`, `set_content_published_visibility`, `acquire_snapshot_publish_lock`, and `complete_snapshot_publish_lock` are intentionally **not** callable by `authenticated` or `anon`. The M7.5 `publish-portfolio` Edge Function (`service_role`) coordinates owner JWT/admin checks, candidate validation, DB publishing RPCs, `@shaijo-portfolio/content-schema` snapshot assembly/SHA-256 verification, immutable Storage upload to `snapshots/v1/portfolio-<sha256>.json`, `manifests/latest.json` update, and optional deploy hook dispatch.
- **M7.6 / M8 / M9 Scope Still Pending:** Static build snapshot consumption (`M7.6`), archival workflows using `archived_at` (`M8`), Storage byte-level promotion from `portfolio-staging` to `portfolio-public`, and physical Storage object cleanup after `delete_unused_media` (`M9`) remain deferred.
- **Public App Boundary:** `apps/portfolio` retains zero runtime Supabase clients, dependencies, or `VITE_SUPABASE_*` variables.

## 6. Local Seed & pgTAP Verification Workflow

Local development seed data lives in [supabase/seed.sql](../supabase/seed.sql) (`.test` local-only GoTrue identities in `auth.users` / `auth.identities`, complete public portfolio content derived from `mockPortfolio.ts`, plus synthetic draft/disabled/archived negative fixtures—never real owner credentials or production secrets).

```powershell
corepack pnpm db:start
corepack pnpm db:reset                   # Applies 0001..0011 migrations and seeds supabase/seed.sql
corepack pnpm exec supabase test db      # Runs pgTAP suites in supabase/tests/
corepack pnpm db:stop
```

Current pgTAP test suites under [supabase/tests/](../supabase/tests):
1. `01_m5_2_core_schema.sql` — table constraints, JSONB checks, composite FK pointers, redirects, media invariants.
2. `02_m5_3_security_storage.sql` — `private.is_portfolio_admin()`, RLS isolation, direct-write revocations, Storage buckets and object policies.
3. `03_m5_4_rpcs_seed.sql` — function `EXECUTE` privilege matrix, public/owner/`service_role` RPC behaviour, M7 boundary checks, and seed invariants.
4. `04_m7_2_snapshots_seed.sql` — `portfolio-snapshots` bucket configuration/RLS boundaries, `get_published_skill_category_memberships()`, and complete seed visibility checks.
5. `05_m7_4_draft_concurrency.sql` — `save_content_draft_checked()` owner/non-owner/anon privilege checks, stale-draft conflict (`40001`), relationship preservation, and public-read isolation.
6. `06_m7_5_publishing_snapshots.sql` — `portfolio_publish_state` RLS/direct-write protection, `acquire_snapshot_publish_lock()` / `complete_snapshot_publish_lock()` privileges, lock conflict (`40001`), monotonic generation, and token check.
7. `07_m8_2_skills_memberships.sql` — `skill_category_revision_skills` RLS/immutability/direct-write protection, `save_skill_category_draft_checked()` owner grants/concurrency/duplicate-guard, atomic `publish_content_item()` membership sync, and draft membership isolation from `get_published_skill_category_memberships()`.
8. `09_m9_2_media_promotion.sql` — `promoting` lifecycle shape and service-role-only trusted promotion RPC privileges.
