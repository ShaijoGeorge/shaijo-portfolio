# Portfolio Database Architecture & RPC Reference (M5.1â€“M7.5)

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
| [0015_add_media_cleanup_workflow.sql](../supabase/migrations/0015_add_media_cleanup_workflow.sql) | Media cleanup workflow | Cleanup columns (`cleanup_token`, `cleanup_started_at`, `staging_cleanup_confirmed_at`, `public_cleanup_confirmed_at`, `deleted_at`), `pending_deletion` and `deleted` lifecycle states, state invariants, `claim_media_cleanup`, `record_media_object_cleanup`, `finalize_media_cleanup`, `fail_media_cleanup`, `delete_unused_media`, reference-integrity trigger |
| [0016_fix_media_deletion_audit_bug.sql](../supabase/migrations/0016_fix_media_deletion_audit_bug.sql) | Media deletion audit fix | `delete_unused_media` captures previous status before transition for truthful audit events |
| [0017_add_fix_claim_finalize_reference_check.sql](../supabase/migrations/0017_add_fix_claim_finalize_reference_check.sql) | Claim/finalize reference check fix | Qualifies `content_revision_media.media_asset_id` in `claim_media_cleanup` and `finalize_media_cleanup` to avoid ambiguous column errors |
| [0018_correct_media_cleanup_invariants_and_authorization.sql](../supabase/migrations/0018_correct_media_cleanup_invariants_and_authorization.sql) | Cleanup invariants and authorization | Restores lifecycle invariants, requires allowlisted admin for record/finalize/fail, rejects null/stale tokens, idempotent terminal replays |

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
- **M7.6 / M8 Scope Still Pending:** Static build snapshot consumption (`M7.6`) and archival workflows using `archived_at` (`M8`) remain deferred. Storage byte-level promotion from `portfolio-staging` to `portfolio-public` is promoted by the M9.3 trusted `promote-media` Edge Function; physical Storage object cleanup after `delete_unused_media` is performed by the M9.3 trusted `cleanup-media` Edge Function.
- **Public App Boundary:** `apps/portfolio` retains zero runtime Supabase clients, dependencies, or `VITE_SUPABASE_*` variables.

## 6. Local Seed & pgTAP Verification Workflow

Local development seed data lives in [supabase/seed.sql](../supabase/seed.sql) (`.test` local-only GoTrue identities in `auth.users` / `auth.identities`, complete public portfolio content derived from `mockPortfolio.ts`, plus synthetic draft/disabled/archived negative fixturesâ€”never real owner credentials or production secrets).

```powershell
corepack pnpm db:start
corepack pnpm db:reset                   # Applies 0001..0011 migrations and seeds supabase/seed.sql
corepack pnpm exec supabase test db      # Runs pgTAP suites in supabase/tests/
corepack pnpm db:stop
```

Current pgTAP test suites under [supabase/tests/](../supabase/tests):
1. `01_m5_2_core_schema.sql` â€” table constraints, JSONB checks, composite FK pointers, redirects, media invariants.
2. `02_m5_3_security_storage.sql` â€” `private.is_portfolio_admin()`, RLS isolation, direct-write revocations, Storage buckets and object policies.
3. `03_m5_4_rpcs_seed.sql` â€” function `EXECUTE` privilege matrix, public/owner/`service_role` RPC behaviour, M7 boundary checks, and seed invariants.
4. `04_m7_2_snapshots_seed.sql` â€” `portfolio-snapshots` bucket configuration/RLS boundaries, `get_published_skill_category_memberships()`, and complete seed visibility checks.
5. `05_m7_4_draft_concurrency.sql` â€” `save_content_draft_checked()` owner/non-owner/anon privilege checks, stale-draft conflict (`40001`), relationship preservation, and public-read isolation.
6. `06_m7_5_publishing_snapshots.sql` â€” `portfolio_publish_state` RLS/direct-write protection, `acquire_snapshot_publish_lock()` / `complete_snapshot_publish_lock()` privileges, lock conflict (`40001`), monotonic generation, and token check.
7. `07_m8_2_skills_memberships.sql` â€” `skill_category_revision_skills` RLS/immutability/direct-write protection, `save_skill_category_draft_checked()` owner grants/concurrency/duplicate-guard, atomic `publish_content_item()` membership sync, and draft membership isolation from `get_published_skill_category_memberships()`.
8. `09_m9_2_media_promotion.sql` â€” `promoting` lifecycle shape and service-role-only trusted promotion RPC privileges.
9. `10_m9_3_media_cleanup.sql` â€” media lifecycle state columns, cleanup invariants, `service_role`-only RPC privilege matrix, reference-integrity trigger guards, `delete_unused_media` transitions and audit truthfulness, `claim_media_cleanup` lease/token behavior, `record_media_object_cleanup` checkpoint guards, `finalize_media_cleanup` tombstone and audit, `fail_media_cleanup` lease release, and reference/promotion/publish guards for pending and deleted media.

## 7. M9.3 Media Cleanup: Lifecycle, Trusted Operations, and Boundaries

### 7.1 Complete Media Lifecycle

Every media asset progresses through a strictly ordered lifecycle enforced by database constraints and trusted RPCs:

| Status | Meaning | Owns Objects | Deletion Eligible | Cleanup Eligible |
|--------|---------|-------------|-------------------|------------------|
| `staged` | Privately uploaded, registered metadata only | Staging object | Yes (if unreferenced) | No |
| `promoting` | Trusted byte verification and public upload in progress | Staging object | No | No |
| `public` | Verified object available in public bucket | Public object (+ staging may remain) | Yes (if unreferenced) | No |
| `archived` | Withdrawn from public delivery, objects retained | Staging and/or public object | Yes (if unreferenced) | No |
| `pending_deletion` | Deletion requested, awaiting physical cleanup | Staging and/or public object | No | Yes (if unreferenced) |
| `deleted` | Physical cleanup complete; tombstone retained | None | No | No (idempotent replay only) |

**Intake:** The owner stages a file to `portfolio-staging` via the browser. The CMS registers metadata through `register_staged_media` (service-role RPC), creating a `staged` media asset record. Browser-reported dimensions and checksums are never trusted; they are intake hints only.

**Promotion:** Staged image assets may be promoted through the `promote-media` Edge Function. The server verifies actual image bytes, dimensions, size, and SHA-256 before creating a non-overwriting object in `portfolio-public`. The asset transitions to `public` only after successful verification and object creation. PDF promotion fails closed until an approved parser/scanner exists. An ambiguous promotion outcome leaves the asset `promoting` for safe reconciliation.

**Deletion request:** The owner requests deletion of an unreferenced `staged`, `public`, or `archived` asset through the `request-media-deletion` Edge Function. The browser sends only the opaque media asset UUID. The Edge Function validates the JWT, confirms the actor is an allowlisted portfolio admin, then calls `delete_unused_media` (service-role RPC). The RPC takes `FOR UPDATE` on the media asset row, checks zero `content_revision_media` references across all revisions (draft, published, historical), and transitions the asset to `pending_deletion`, recording `media_deletion_requested` in the audit log.

**Physical cleanup:** The owner completes cleanup through the `cleanup-media` Edge Function. The Edge Function claims a cleanup lease via `claim_media_cleanup`, removes Storage objects via the service-role client, checkpoints each removal via `record_media_object_cleanup`, and finalizes via `finalize_media_cleanup`. The asset transitions to `deleted`, recording `media_deleted` in the audit log. The tombstone (database row + audit history) is retained; only Storage objects are removed.

### 7.2 Trusted Promotion and Cleanup Operations

Both Edge Functions run in the Deno Edge Runtime and use `service_role` credentials exclusively on the server. The browser never receives service-role keys, Storage paths, or tokens.

**`request-media-deletion`:**
1. Validates CORS origin, JWT, and admin authorization.
2. Accepts only `{ mediaAssetId }` (UUID-v4 validated).
3. Calls `delete_unused_media(p_media_asset_id, p_actor_user_id)` as `service_role`.
4. Returns `deletion_requested` on success; `not_eligible`, `not_found`, `unauthorized`, `unavailable`, or `failed` otherwise.

**`cleanup-media`:**
1. Validates CORS origin, JWT, and admin authorization.
2. Accepts only `{ mediaAssetId }` (UUID-v4 validated).
3. Claims a cleanup lease via `claim_media_cleanup` (takes `FOR UPDATE`).
4. Receives authoritative work items (staging and/or public object paths) from the RPC response.
5. Removes each Storage object via the service-role client. `NoSuchKey`/404 "Object not found" is authoritative proof of absence; ambiguous errors preserve the lease for retry.
6. Checkpoints each confirmed removal via `record_media_object_cleanup`.
7. Finalizes via `finalize_media_cleanup`, which requires zero references and all applicable checkpoints.
8. Returns `cleanup_complete`, `already_deleted`, `cleanup_in_progress`, `not_eligible`, `not_found`, `reservation_expired`, `cleanup_incomplete`, `retry_required`, `unauthorized`, `unavailable`, or `failed`.

### 7.3 Deletion Request and Cleanup RPC Responsibilities

| RPC | Privilege | Key Lock | Reference Check | Storage Action | Audit Event |
|-----|-----------|----------|-----------------|----------------|-------------|
| `delete_unused_media` | `service_role` only | `FOR UPDATE` | Zero `content_revision_media` rows | None (marks pending only) | `media_deletion_requested` |
| `claim_media_cleanup` | `service_role` only | `FOR UPDATE` | Zero `content_revision_media` rows | None | None |
| `record_media_object_cleanup` | `service_role` only | `FOR UPDATE` | Not applicable (token-gated) | None | None |
| `finalize_media_cleanup` | `service_role` only | `FOR UPDATE` | Zero `content_revision_media` rows | None | `media_deleted` |
| `fail_media_cleanup` | `service_role` only | `FOR UPDATE` | Not applicable (token-gated) | None | None |

### 7.4 Lease, Token, and Checkpoint Behavior

- **Cleanup lease:** A 10-minute window (`cleanup_started_at` + 10 minutes) during which a cleanup is considered in progress. A second claim within the window returns `cleanup_in_progress` without rotating the token.
- **Cleanup token:** A random UUID generated by `claim_media_cleanup` and stored on the media asset row. Every subsequent checkpoint/finalize/fail call must present the current token; stale tokens are rejected with `40001`.
- **Checkpoints:** `record_media_object_cleanup` records that a specific bucket/object pair has been removed. Checkpoints are idempotent (repeated calls preserve the original timestamp). Checkpoints are only accepted for object paths the asset actually owns.
- **Lease release:** `fail_media_cleanup` with `p_clear_lease=true` clears the lease for retry. A failed release never mutates a newer reservation.

### 7.5 Tombstone Retention

When cleanup completes, the media asset row is **not** deleted. It becomes a `deleted` tombstone with:
- `deleted_at` set to the finalization timestamp
- `cleanup_token` and `cleanup_started_at` cleared
- `staging_object_path`/`public_object_path` may remain but must have corresponding `*_cleanup_confirmed_at` timestamps
- `deletion_requested_at` retained for audit traceability
- All `content_audit_events` rows retained

Tombstones prevent re-referencing: the `enforce_content_revision_media_integrity` trigger rejects any new `content_revision_media` link to a `deleted` asset.

### 7.6 Failure Recovery and Retry Semantics

| Failure Mode | Behavior | Retry Guidance |
|-------------|----------|---------------|
| Ambiguous Storage error (timeout, 5xx, generic 404) | Lease preserved; no checkpoint fabricated; returns `retry_required` | Refresh library and retry cleanup; do not re-upload |
| Definitive credential denial (401/403) | Lease released; returns `failed` | Re-verify owner session and retry |
| Stale token (40001) on checkpoint/finalize | No mutation; returns `reservation_expired` | Refresh library; claim a new lease and retry |
| Finalization blocked by reference (23514) | No mutation; returns `cleanup_incomplete` | Asset became referenced; deletion is blocked until unreferenced |
| Checkpoint write failure | Lease preserved; prior checkpoints kept; returns `retry_required` | Retry cleanup; prior checkpoints are not lost |
| Already-deleted tombstone | Idempotent replay; returns `already_deleted` / `deleted` | No action needed |

### 7.7 Reference-Locking Guarantees

Concurrent reference creation and deletion requests are serialized by PostgreSQL row locks:

- **`content_revision_media` INSERT** takes `FOR KEY SHARE` on the media asset row (via the integrity trigger). A deletion request (`FOR UPDATE`) blocks behind it and is rejected once the reference commits.
- **`delete_unused_media`** takes `FOR UPDATE` on the media asset row. A reference insert (`FOR KEY SHARE`) blocks behind it and is rejected once the asset transitions to `pending_deletion`.
- **`claim_media_cleanup` / `finalize_media_cleanup`** take `FOR UPDATE` and re-check references under the lock. An asset that becomes referenced after a deletion request cannot be cleaned up.

This guarantees that an asset can never be marked `pending_deletion` while referenced, and a reference can never be created for a `pending_deletion` or `deleted` asset.

### 7.8 Public CDN and Cache Limitations

Media cleanup removes Storage objects from `portfolio-staging` and `portfolio-public`, but it **cannot** guarantee immediate global erasure:

- **Removal from public portfolio content:** When an asset transitions to `deleted`, the database tombstone prevents new `content_revision_media` links. Published content that previously referenced the asset no longer resolves to it through the CMS.
- **Removal from public Storage:** The `cleanup-media` Edge Function deletes the actual objects from `portfolio-staging` and/or `portfolio-public` via `service_role`. Direct public URLs to those objects should resolve as missing after cleanup completes.
- **CDN edge caches:** Objects cached at CDN edge locations may remain reachable until cache TTL expires or invalidation propagates. CDN invalidation may take time and is outside system control.
- **Browser caches:** Browser caches, service worker caches, and IndexedDB copies cannot be reliably revoked.
- **Downloads and third-party copies:** Any client that has already downloaded the object retains it indefinitely. Third-party mirrors or archives are outside system control.
- **Immutable snapshots:** The `portfolio-snapshots` bucket stores versioned portfolio JSON snapshots with `Cache-Control: public, max-age=31536000, immutable`. These snapshot files may contain references to media object URLs that existed at snapshot time. The snapshot files themselves are immutable and are not modified or deleted by media cleanup.

Deletion is irreversible at the database and Storage-object level, but immediate global erasure cannot be guaranteed.

### 7.9 Local Reconciliation Procedure and Known Operational Limitations

**Reconciliation:** If a cleanup attempt fails ambiguously (lease preserved, retry_required), the operator should:
1. Refresh the media library to observe the current `pending_deletion` state and `cleanup_started_at`.
2. If the cleanup lease has expired (>10 minutes), the next `cleanup-media` invocation will claim a new lease and resume from persisted checkpoints.
3. If the lease is still active, wait for it to expire or invoke `cleanup-media` again; the in-progress guard prevents concurrent mutation.

**Known operational limitations:**
- **No scheduled worker:** There is no background reconciler. Stalled cleanups require manual `cleanup-media` reinvocation after lease expiry.
- **No automatic Storage recreation:** Deleted objects are never automatically recreated or overwritten. Re-uploading a replacement asset creates a new media record, not a restoration.
- **No browser Storage access:** The frontend never calls Storage `remove()`. All physical deletion is server-side via `service_role`.
- **Immutable snapshot cache:** Versioned snapshot files in `portfolio-snapshots` use `Cache-Control: public, max-age=31536000, immutable` and are not modified by media cleanup. Snapshot files may retain references to media object URLs that existed at snapshot time. Media objects in `portfolio-public` are removed by cleanup; how long any cached copy of those media objects remains reachable depends on CDN and browser cache behavior, which is outside system control.
- **Database not reset between runs:** pgTAP tests roll back all mutations within a transaction; the local database is not reset or reseeded by this increment.


