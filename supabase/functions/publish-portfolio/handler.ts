import {
  PORTFOLIO_SCHEMA_VERSION,
  PortfolioValidationError,
  assemblePublishedPortfolio,
  buildSnapshotManifest,
  computeSha256Hex,
  serializePublishedSnapshot,
  validateCertificationItem,
  validateContactLink,
  validateEducationItem,
  validateExperienceItem,
  validateNavigationItem,
  validateProfileContent,
  validateProjectItem,
  validateSectionConfiguration,
  validateSiteSettings,
  validateSkillCategoryItem,
  validateSkillItem,
  validateSocialLink,
  IMMUTABLE_SNAPSHOT_CACHE_CONTROL,
  LATEST_MANIFEST_OBJECT_PATH,
  MANIFEST_CACHE_CONTROL,
  SNAPSHOT_BUCKET_ID,
  type PublishedContentMediaRpcRow,
  type PublishedContentRpcRow,
  type PublishedProjectSkillRpcRow,
  type PublishedSkillCategoryMembershipRpcRow,
  type PublishedSlugRedirectRpcRow,
  type PublishedSnapshotManifest,
} from '../../../packages/content-schema/src/index.ts';

export type PublishAction = 'publish' | 'unpublish' | 'set_visibility' | 'reconcile';

export type PublishWorkflowRequest =
  | {
      readonly action: 'publish';
      readonly contentItemId: string;
      readonly expectedRevisionId: string;
    }
  | {
      readonly action: 'unpublish';
      readonly contentItemId: string;
    }
  | {
      readonly action: 'set_visibility';
      readonly contentItemId: string;
      readonly isEnabled: boolean;
    }
  | {
      readonly action: 'reconcile';
    };

export type PublishOverallStatus =
  | 'complete'
  | 'partial_failure'
  | 'validation_failed'
  | 'conflict'
  | 'failed';

export type DeployHookStageStatus =
  | 'requested'
  | 'disabled'
  | 'not_configured'
  | 'failed'
  | 'skipped';

export interface PublishWorkflowResult {
  readonly overallStatus: PublishOverallStatus;
  readonly action: PublishAction | null;
  readonly contentItemId: string | null;
  readonly generation: number | null;
  readonly stages: {
    readonly auth: {
      readonly ok: boolean;
      readonly detail: string;
    };
    readonly database: {
      readonly ok: boolean;
      readonly status: 'committed' | 'unchanged' | 'skipped' | 'failed';
      readonly detail: string;
    };
    readonly lock: {
      readonly ok: boolean;
      readonly status:
        | 'acquired_and_released'
        | 'acquired_release_failed'
        | 'conflict'
        | 'skipped'
        | 'failed';
      readonly generation: number | null;
      readonly detail: string;
    };
    readonly snapshotBuild: {
      readonly ok: boolean;
      readonly status: 'built' | 'skipped' | 'failed';
      readonly byteSize: number | null;
      readonly sha256: string | null;
      readonly projectCount: number | null;
      readonly detail: string;
    };
    readonly immutableUpload: {
      readonly ok: boolean;
      readonly status: 'uploaded' | 'verified_existing' | 'skipped' | 'failed';
      readonly path: string | null;
      readonly sha256: string | null;
      readonly cacheControl: string | null;
      readonly detail: string;
    };
    readonly manifestUpdate: {
      readonly ok: boolean;
      readonly status: 'updated' | 'skipped' | 'failed';
      readonly path: string | null;
      readonly cacheControl: string | null;
      readonly manifest: PublishedSnapshotManifest | null;
      readonly detail: string;
    };
    readonly deployHook: {
      readonly ok: boolean;
      readonly status: DeployHookStageStatus;
      readonly requestedAt: string | null;
      readonly detail: string;
    };
  };
  readonly message: string;
  readonly issues: readonly string[];
}

export interface SupabaseErrorLike {
  readonly message?: string;
  readonly code?: string;
  readonly details?: string | null;
  readonly statusCode?: string | number;
}

export interface StorageObjectBucketLike {
  upload(
    path: string,
    fileBody: Uint8Array,
    fileOptions: {
      contentType: string;
      cacheControl: string;
      upsert: boolean;
    },
  ): Promise<{ data: unknown; error: SupabaseErrorLike | null }>;
  download(path: string): Promise<{
    data: { arrayBuffer(): Promise<ArrayBuffer> } | null;
    error: SupabaseErrorLike | null;
  }>;
}

export interface SupabaseQueryBuilderLike {
  select(columns: string): SupabaseQueryBuilderLike;
  eq(column: string, value: unknown): SupabaseQueryBuilderLike;
  in?(column: string, values: readonly unknown[]): SupabaseQueryBuilderLike;
  order?(
    column: string,
    options?: { readonly ascending?: boolean },
  ): SupabaseQueryBuilderLike &
    PromiseLike<{
      data: Record<string, unknown>[] | null;
      error: SupabaseErrorLike | null;
    }>;
  then?: PromiseLike<{
    data: Record<string, unknown>[] | null;
    error: SupabaseErrorLike | null;
  }>['then'];
  maybeSingle(): Promise<{
    data: Record<string, unknown> | null;
    error: SupabaseErrorLike | null;
  }>;
}

export interface SupabaseClientLike {
  auth: {
    getUser(jwt?: string): Promise<{
      data: { user: { id: string; email?: string } | null };
      error: SupabaseErrorLike | null;
    }>;
  };
  from(table: string): SupabaseQueryBuilderLike;
  rpc(
    fn: string,
    args?: Record<string, unknown>,
  ): Promise<{
    data: unknown;
    error: SupabaseErrorLike | null;
  }>;
  storage: {
    from(bucketId: string): StorageObjectBucketLike;
  };
}

export type CreateSupabaseClientFn = (
  url: string,
  key: string,
  options?: {
    global?: {
      headers?: Record<string, string>;
    };
    auth?: {
      persistSession?: boolean;
      autoRefreshToken?: boolean;
    };
  },
) => SupabaseClientLike;

export interface PublishPortfolioHandlerDeps {
  readonly createSupabaseClient: CreateSupabaseClientFn;
  readonly getEnv: (name: string) => string | undefined;
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => Date;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_ALLOWED_ORIGINS = ['http://localhost:5174', 'http://127.0.0.1:5174'] as const;
const LOCK_TTL_SECONDS = 45;
const DEPLOY_HOOK_TIMEOUT_MS = 10000;
const PUBLISHABLE_CONTENT_TYPES = new Set([
  'project',
  'experience',
  'skill',
  'skill_category',
  'education',
  'certification',
  'profile',
  'site_settings',
  'navigation_item',
  'social_link',
  'contact_link',
  'section_configuration',
] as const);
type PublishableContentType =
  | 'project'
  | 'experience'
  | 'skill'
  | 'skill_category'
  | 'education'
  | 'certification'
  | 'profile'
  | 'site_settings'
  | 'navigation_item'
  | 'social_link'
  | 'contact_link'
  | 'section_configuration';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseAllowedOrigins(raw: string | undefined): readonly string[] {
  if (!raw || raw.trim().length === 0) {
    return DEFAULT_ALLOWED_ORIGINS;
  }

  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0 && origin !== '*');
}

function buildCorsHeaders(originHeader: string | null, allowedOrigins: readonly string[]): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  };

  if (originHeader && allowedOrigins.includes(originHeader)) {
    headers['Access-Control-Allow-Origin'] = originHeader;
  }

  return headers;
}

function jsonResponse(
  status: number,
  body: PublishWorkflowResult | { error: string },
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function firstRow<T>(data: unknown): T | null {
  if (Array.isArray(data)) {
    return (data[0] as T | undefined) ?? null;
  }
  if (isPlainRecord(data)) {
    return data as T;
  }
  return null;
}

function rowsArray<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : [];
}

function createBaseResult(
  action: PublishAction | null,
  contentItemId: string | null,
): PublishWorkflowResult {
  return {
    overallStatus: 'failed',
    action,
    contentItemId,
    generation: null,
    stages: {
      auth: { ok: false, detail: 'Pending authentication.' },
      database: { ok: false, status: 'skipped', detail: 'Not started.' },
      lock: { ok: false, status: 'skipped', generation: null, detail: 'Not started.' },
      snapshotBuild: {
        ok: false,
        status: 'skipped',
        byteSize: null,
        sha256: null,
        projectCount: null,
        detail: 'Not started.',
      },
      immutableUpload: {
        ok: false,
        status: 'skipped',
        path: null,
        sha256: null,
        cacheControl: null,
        detail: 'Not started.',
      },
      manifestUpdate: {
        ok: false,
        status: 'skipped',
        path: null,
        cacheControl: null,
        manifest: null,
        detail: 'Not started.',
      },
      deployHook: {
        ok: false,
        status: 'skipped',
        requestedAt: null,
        detail: 'Not started.',
      },
    },
    message: '',
    issues: [],
  };
}

function parseRequestBody(
  raw: unknown,
): { ok: true; value: PublishWorkflowRequest } | { ok: false; error: string } {
  if (!isPlainRecord(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const action = raw.action;
  if (action === 'reconcile') {
    const allowed = new Set(['action']);
    if (Object.keys(raw).some((key) => !allowed.has(key))) {
      return { ok: false, error: 'Unexpected fields provided for reconcile action.' };
    }
    return { ok: true, value: { action: 'reconcile' } };
  }

  if (action === 'publish') {
    const allowed = new Set(['action', 'contentItemId', 'expectedRevisionId']);
    if (Object.keys(raw).some((key) => !allowed.has(key))) {
      return { ok: false, error: 'Unexpected fields provided for publish action.' };
    }
    if (
      typeof raw.contentItemId !== 'string' ||
      !UUID_PATTERN.test(raw.contentItemId) ||
      typeof raw.expectedRevisionId !== 'string' ||
      !UUID_PATTERN.test(raw.expectedRevisionId)
    ) {
      return {
        ok: false,
        error: 'publish action requires valid UUID contentItemId and expectedRevisionId.',
      };
    }
    return {
      ok: true,
      value: {
        action: 'publish',
        contentItemId: raw.contentItemId,
        expectedRevisionId: raw.expectedRevisionId,
      },
    };
  }

  if (action === 'unpublish') {
    const allowed = new Set(['action', 'contentItemId']);
    if (Object.keys(raw).some((key) => !allowed.has(key))) {
      return { ok: false, error: 'Unexpected fields provided for unpublish action.' };
    }
    if (typeof raw.contentItemId !== 'string' || !UUID_PATTERN.test(raw.contentItemId)) {
      return { ok: false, error: 'unpublish action requires a valid UUID contentItemId.' };
    }
    return {
      ok: true,
      value: {
        action: 'unpublish',
        contentItemId: raw.contentItemId,
      },
    };
  }

  if (action === 'set_visibility') {
    const allowed = new Set(['action', 'contentItemId', 'isEnabled']);
    if (Object.keys(raw).some((key) => !allowed.has(key))) {
      return { ok: false, error: 'Unexpected fields provided for set_visibility action.' };
    }
    if (
      typeof raw.contentItemId !== 'string' ||
      !UUID_PATTERN.test(raw.contentItemId) ||
      typeof raw.isEnabled !== 'boolean'
    ) {
      return {
        ok: false,
        error: 'set_visibility action requires a valid UUID contentItemId and boolean isEnabled.',
      };
    }
    return {
      ok: true,
      value: {
        action: 'set_visibility',
        contentItemId: raw.contentItemId,
        isEnabled: raw.isEnabled,
      },
    };
  }

  return {
    ok: false,
    error: 'action must be one of "publish", "unpublish", "set_visibility", or "reconcile".',
  };
}

function isStorageAlreadyExistsError(error: SupabaseErrorLike): boolean {
  if (error.statusCode === 409 || error.statusCode === '409') {
    return true;
  }
  const msg = (error.message ?? '').toLowerCase();
  return (
    msg.includes('already exists') ||
    msg.includes('duplicate') ||
    msg.includes('resource already exists')
  );
}

function extractIssues(error: unknown): readonly string[] {
  if (error instanceof PortfolioValidationError) {
    return error.issues;
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return [error.message];
  }
  return ['Unexpected error.'];
}

function isValidHttpsHookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.length > 0 &&
      parsed.username === '' &&
      parsed.password === ''
    );
  } catch {
    return false;
  }
}

async function findCrossCategorySkillConflicts(
  serviceClient: SupabaseClientLike,
  categoryItemId: string,
  memberSkillIds: readonly string[],
): Promise<readonly string[]> {
  const { data: pubMembershipsData, error: pubMemErr } = await serviceClient.rpc(
    'get_published_skill_category_memberships',
  );
  if (pubMemErr) {
    throw new Error(
      pubMemErr.message ?? 'Unable to verify cross-category skill uniqueness.',
    );
  }
  const conflicting = rowsArray<PublishedSkillCategoryMembershipRpcRow>(pubMembershipsData)
    .filter(
      (m) =>
        m.category_item_id !== categoryItemId && memberSkillIds.includes(m.skill_item_id),
    )
    .map((m) => m.skill_item_id);
  return [...new Set(conflicting)];
}

async function fetchPublishedRpcDataset(
  serviceClient: SupabaseClientLike,
  publicMediaBaseUrl?: string,
) {
  const [contentRes, projectSkillsRes, skillMembershipsRes, contentMediaRes, slugRedirectsRes] =
    await Promise.all([
      serviceClient.rpc('get_published_content'),
      serviceClient.rpc('get_published_project_skills'),
      serviceClient.rpc('get_published_skill_category_memberships'),
      serviceClient.rpc('get_published_content_media'),
      serviceClient.rpc('get_published_slug_redirects'),
    ]);

  const errors = [
    contentRes.error,
    projectSkillsRes.error,
    skillMembershipsRes.error,
    contentMediaRes.error,
    slugRedirectsRes.error,
  ].filter((err): err is SupabaseErrorLike => err !== null);

  if (errors.length > 0) {
    throw new Error(
      `Failed to load published RPC dataset: ${errors.map((e) => e.message ?? 'unknown').join('; ')}`,
    );
  }

  return {
    contentRows: rowsArray<PublishedContentRpcRow>(contentRes.data),
    projectSkills: rowsArray<PublishedProjectSkillRpcRow>(projectSkillsRes.data),
    skillCategoryMemberships: rowsArray<PublishedSkillCategoryMembershipRpcRow>(
      skillMembershipsRes.data,
    ),
    contentMedia: rowsArray<PublishedContentMediaRpcRow>(contentMediaRes.data),
    slugRedirects: rowsArray<PublishedSlugRedirectRpcRow>(slugRedirectsRes.data),
    publicMediaBaseUrl,
  };
}

export function createPublishPortfolioHandler(
  deps: PublishPortfolioHandlerDeps,
): (request: Request) => Promise<Response> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const nowFn = deps.now ?? (() => new Date());

  return async (request: Request): Promise<Response> => {
    const allowedOrigins = parseAllowedOrigins(deps.getEnv('CMS_ALLOWED_ORIGINS'));
    const originHeader = request.headers.get('Origin');
    const corsHeaders = buildCorsHeaders(originHeader, allowedOrigins);

    if (originHeader && !allowedOrigins.includes(originHeader)) {
      return jsonResponse(403, { error: 'Origin not allowed.' }, corsHeaders);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== 'POST') {
      return jsonResponse(405, { error: 'Method not allowed. Use POST.' }, corsHeaders);
    }

    const supabaseUrl = deps.getEnv('SUPABASE_URL')?.trim();
    const supabaseAnonKey = deps.getEnv('SUPABASE_ANON_KEY')?.trim();
    const supabaseServiceRoleKey = deps.getEnv('SUPABASE_SERVICE_ROLE_KEY')?.trim();

    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
      const result = createBaseResult(null, null);
      return jsonResponse(
        500,
        {
          ...result,
          message: 'Server configuration is incomplete for trusted publishing.',
          issues: ['Missing required SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY.'],
        },
        corsHeaders,
      );
    }

    const authHeader = request.headers.get('Authorization') ?? '';
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (!bearerMatch || bearerMatch[1].trim().length === 0) {
      const result = createBaseResult(null, null);
      return jsonResponse(
        401,
        {
          ...result,
          stages: {
            ...result.stages,
            auth: { ok: false, detail: 'Missing or invalid Bearer token.' },
          },
          message: 'Authentication required.',
        },
        corsHeaders,
      );
    }
    const jwt = bearerMatch[1].trim();

    // Separate user-authenticated client (owner identity + owner-scoped RPCs) from
    // trusted service-role client (no forwarded user Authorization header).
    const userClient = deps.createSupabaseClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const serviceClient = deps.createSupabaseClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userError } = await userClient.auth.getUser(jwt);
    if (userError || !userData.user) {
      const result = createBaseResult(null, null);
      return jsonResponse(
        401,
        {
          ...result,
          stages: {
            ...result.stages,
            auth: { ok: false, detail: 'Invalid or expired authentication session.' },
          },
          message: 'Authentication failed.',
        },
        corsHeaders,
      );
    }

    const actorUserId = userData.user.id;
    const { data: adminRow, error: adminError } = await serviceClient
      .from('portfolio_admins')
      .select('user_id')
      .eq('user_id', actorUserId)
      .maybeSingle();

    if (adminError) {
      const result = createBaseResult(null, null);
      return jsonResponse(
        500,
        {
          ...result,
          stages: {
            ...result.stages,
            auth: { ok: false, detail: 'Unable to verify owner authorization.' },
          },
          message: 'Authorization verification error.',
        },
        corsHeaders,
      );
    }

    if (!adminRow || adminRow.user_id !== actorUserId) {
      const result = createBaseResult(null, null);
      return jsonResponse(
        403,
        {
          ...result,
          stages: {
            ...result.stages,
            auth: { ok: false, detail: 'Authenticated account is not an allowlisted portfolio owner.' },
          },
          message: 'Forbidden: owner authorization required.',
        },
        corsHeaders,
      );
    }

    let rawJson: unknown;
    try {
      rawJson = await request.json();
    } catch {
      const result = createBaseResult(null, null);
      return jsonResponse(
        400,
        {
          ...result,
          stages: {
            ...result.stages,
            auth: { ok: true, detail: 'Owner identity verified.' },
          },
          message: 'Malformed JSON request body.',
        },
        corsHeaders,
      );
    }

    const parsedBody = parseRequestBody(rawJson);
    if (!parsedBody.ok) {
      const result = createBaseResult(null, null);
      return jsonResponse(
        400,
        {
          ...result,
          stages: {
            ...result.stages,
            auth: { ok: true, detail: 'Owner identity verified.' },
          },
          message: parsedBody.error,
          issues: [parsedBody.error],
        },
        corsHeaders,
      );
    }

    const reqPayload = parsedBody.value;
    const targetItemId = 'contentItemId' in reqPayload ? reqPayload.contentItemId : null;
    const publicMediaBaseUrl = deps.getEnv('PUBLIC_MEDIA_BASE_URL')?.trim() || undefined;

    let result = createBaseResult(reqPayload.action, targetItemId);
    result = {
      ...result,
      stages: {
        ...result.stages,
        auth: { ok: true, detail: 'Owner identity verified.' },
      },
    };

    // -------------------------------------------------------------------------
    // Stage 1: Pre-flight validation before mutating published DB state
    // -------------------------------------------------------------------------
    if (reqPayload.action !== 'reconcile') {
      const { data: itemRow, error: itemError } = await serviceClient
        .from('content_items')
        .select(
          'id, content_type, archived_at, draft_slug, draft_sort_order, draft_is_enabled, draft_revision_id, published_revision_id, published_slug, published_is_enabled',
        )
        .eq('id', reqPayload.contentItemId)
        .maybeSingle();

      if (itemError) {
        return jsonResponse(
          500,
          {
            ...result,
            stages: {
              ...result.stages,
              database: { ok: false, status: 'failed', detail: 'Unable to load content item state.' },
            },
            message: 'Database lookup failed before publishing.',
          },
          corsHeaders,
        );
      }

      if (!itemRow || !PUBLISHABLE_CONTENT_TYPES.has(String(itemRow.content_type) as PublishableContentType)) {
        return jsonResponse(
          404,
          {
            ...result,
            stages: {
              ...result.stages,
              database: {
                ok: false,
                status: 'failed',
                detail: 'Target publishable content item was not found.',
              },
            },
            message: 'Publishable content item not found.',
          },
          corsHeaders,
        );
      }

      const targetContentType = itemRow.content_type as PublishableContentType;

      if (itemRow.archived_at !== null) {
        return jsonResponse(
          422,
          {
            ...result,
            overallStatus: 'validation_failed',
            stages: {
              ...result.stages,
              database: {
                ok: false,
                status: 'failed',
                detail: `Archived ${targetContentType} items cannot be published or toggled.`,
              },
            },
            message: `Archived ${targetContentType} item rejected.`,
            issues: ['Archived items cannot be modified by publishing workflows.'],
          },
          corsHeaders,
        );
      }

      if (reqPayload.action === 'publish') {
        if (itemRow.draft_revision_id !== reqPayload.expectedRevisionId) {
          return jsonResponse(
            409,
            {
              ...result,
              overallStatus: 'conflict',
              stages: {
                ...result.stages,
                database: {
                  ok: false,
                  status: 'failed',
                  detail: 'Draft revision has changed on the server since editor load.',
                },
              },
              message: 'Stale draft revision conflict. Reload the project and try again.',
              issues: ['Draft revision pointer mismatch with expectedRevisionId.'],
            },
            corsHeaders,
          );
        }

        const { data: revRow, error: revError } = await serviceClient
          .from('content_revisions')
          .select('id, schema_version, payload')
          .eq('id', reqPayload.expectedRevisionId)
          .maybeSingle();

        if (revError || !revRow) {
          return jsonResponse(
            409,
            {
              ...result,
              overallStatus: 'conflict',
              stages: {
                ...result.stages,
                database: {
                  ok: false,
                  status: 'failed',
                  detail: 'Expected draft revision could not be loaded.',
                },
              },
              message: 'Draft revision unavailable.',
            },
            corsHeaders,
          );
        }

        if (revRow.schema_version !== PORTFOLIO_SCHEMA_VERSION) {
          return jsonResponse(
            422,
            {
              ...result,
              overallStatus: 'validation_failed',
              stages: {
                ...result.stages,
                database: {
                  ok: false,
                  status: 'failed',
                  detail: `Unsupported schema version ${String(revRow.schema_version)}.`,
                },
              },
              message: 'Draft schema version is unsupported.',
              issues: [`schema_version must equal ${PORTFOLIO_SCHEMA_VERSION}.`],
            },
            corsHeaders,
          );
        }

        try {
          const rawPayload = isPlainRecord(revRow.payload) ? revRow.payload : {};
          const cleanPayload = Object.fromEntries(
            Object.entries(rawPayload).filter(([, value]) => value !== null && value !== undefined),
          );
          const sortOrderValue =
            typeof itemRow.draft_sort_order === 'number' ? itemRow.draft_sort_order : -1;

          if (targetContentType === 'project') {
            validateProjectItem({
              ...cleanPayload,
              id: String(itemRow.id),
              slug: String(itemRow.draft_slug ?? ''),
              sortOrder: sortOrderValue,
            });
          } else if (targetContentType === 'experience') {
            validateExperienceItem({
              ...cleanPayload,
              id: String(itemRow.id),
              sortOrder: sortOrderValue,
            });
          } else if (targetContentType === 'education') {
            validateEducationItem({
              ...cleanPayload,
              id: String(itemRow.id),
              sortOrder: sortOrderValue,
            });
          } else if (targetContentType === 'certification') {
            validateCertificationItem({
              ...cleanPayload,
              id: String(itemRow.id),
              sortOrder: sortOrderValue,
            });
          } else if (targetContentType === 'skill') {
            validateSkillItem({
              ...cleanPayload,
              id: String(itemRow.id),
              sortOrder: sortOrderValue,
            });
          } else if (targetContentType === 'skill_category') {
            const revLinksBuilder = serviceClient
              .from('skill_category_revision_skills')
              .select('skill_item_id, sort_order')
              .eq('category_revision_id', reqPayload.expectedRevisionId);
            const revLinksRes = revLinksBuilder.order
              ? await revLinksBuilder.order('sort_order', { ascending: true })
              : await (revLinksBuilder as unknown as PromiseLike<{
                  data: Record<string, unknown>[] | null;
                  error: SupabaseErrorLike | null;
                }>);

            if (revLinksRes.error) {
              throw new Error(
                revLinksRes.error.message ??
                  'Unable to verify skill category revision memberships before publishing.',
              );
            }

            const memberLinks = [...(revLinksRes.data ?? [])].sort(
              (a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0),
            );

            if (memberLinks.length === 0) {
              throw new PortfolioValidationError([
                'Skill category must include at least one assigned skill before publishing.',
              ]);
            }

            const memberSkillIds = memberLinks.map((row) => String(row.skill_item_id));
            const skillsQueryBuilder = serviceClient
              .from('content_items')
              .select(
                'id, content_type, archived_at, published_revision_id, published_is_enabled, draft_sort_order, published_sort_order',
              );
            const skillItemsRes = skillsQueryBuilder.in
              ? await (skillsQueryBuilder.in('id', memberSkillIds) as unknown as PromiseLike<{
                  data: Record<string, unknown>[] | null;
                  error: SupabaseErrorLike | null;
                }>)
              : await (skillsQueryBuilder as unknown as PromiseLike<{
                  data: Record<string, unknown>[] | null;
                  error: SupabaseErrorLike | null;
                }>);

            if (skillItemsRes.error) {
              throw new Error(
                skillItemsRes.error.message ??
                  'Unable to load referenced member skills before publishing category.',
              );
            }

            const skillItemById = new Map(
              (skillItemsRes.data ?? []).map((row) => [String(row.id), row]),
            );
            const memberIssues: string[] = [];
            const publishedRevIds: string[] = [];

            for (const skillId of memberSkillIds) {
              const skItem = skillItemById.get(skillId);
              if (!skItem || skItem.content_type !== 'skill') {
                memberIssues.push(`Assigned skill "${skillId}" does not exist as a skill item.`);
                continue;
              }
              if (skItem.archived_at !== null) {
                memberIssues.push(`Assigned skill "${skillId}" is archived and cannot be published.`);
                continue;
              }
              if (!skItem.published_revision_id) {
                memberIssues.push(
                  `Assigned skill "${skillId}" must be published before publishing this category.`,
                );
                continue;
              }
              if (skItem.published_is_enabled !== true) {
                memberIssues.push(
                  `Assigned skill "${skillId}" is currently hidden from public snapshots.`,
                );
                continue;
              }
              publishedRevIds.push(String(skItem.published_revision_id));
            }

            if (memberIssues.length > 0) {
              throw new PortfolioValidationError(memberIssues);
            }

            const revPayloadsBuilder = serviceClient
              .from('content_revisions')
              .select('id, schema_version, payload');
            const skillRevsRes = revPayloadsBuilder.in
              ? await (revPayloadsBuilder.in('id', publishedRevIds) as unknown as PromiseLike<{
                  data: Record<string, unknown>[] | null;
                  error: SupabaseErrorLike | null;
                }>)
              : await (revPayloadsBuilder as unknown as PromiseLike<{
                  data: Record<string, unknown>[] | null;
                  error: SupabaseErrorLike | null;
                }>);

            if (skillRevsRes.error) {
              throw new Error(
                skillRevsRes.error.message ??
                  'Unable to validate published member skill payloads before publishing category.',
              );
            }

            const revPayloadById = new Map(
              (skillRevsRes.data ?? []).map((row) => [String(row.id), row]),
            );

            const resolvedCategorySkills = memberLinks.map((link, idx) => {
              const skillId = String(link.skill_item_id);
              const skItem = skillItemById.get(skillId)!;
              const rev = revPayloadById.get(String(skItem.published_revision_id));
              if (!rev || rev.schema_version !== PORTFOLIO_SCHEMA_VERSION || !isPlainRecord(rev.payload)) {
                throw new PortfolioValidationError([
                  `Published revision for member skill "${skillId}" is missing or malformed.`,
                ]);
              }
              const cleanSkillPayload = Object.fromEntries(
                Object.entries(rev.payload).filter(([, val]) => val !== null && val !== undefined),
              );
              return validateSkillItem({
                ...cleanSkillPayload,
                id: skillId,
                sortOrder: idx,
              });
            });

            if (itemRow.draft_is_enabled === true) {
              const dupIds = await findCrossCategorySkillConflicts(
                serviceClient,
                reqPayload.contentItemId,
                memberSkillIds,
              );
              if (dupIds.length > 0) {
                throw new PortfolioValidationError([
                  `Skill(s) ${dupIds.join(', ')} already belong to another published visible category. Canonical snapshot validation requires unique Skill IDs across simultaneously published categories.`,
                ]);
              }
            }

            validateSkillCategoryItem({
              ...cleanPayload,
              id: String(itemRow.id),
              sortOrder: sortOrderValue,
              skills: resolvedCategorySkills,
            });
          } else if (targetContentType === 'profile') {
            // Singleton: id is not stored in the revision payload, only the content shape.
            validateProfileContent(cleanPayload);
          } else if (targetContentType === 'site_settings') {
            // Singleton: id is not stored in the revision payload, only the content shape.
            validateSiteSettings(cleanPayload);
          } else if (targetContentType === 'section_configuration') {
            // Singleton: validate theme and section configuration
            validateSectionConfiguration(cleanPayload);
          } else if (targetContentType === 'navigation_item') {
            validateNavigationItem({
              ...cleanPayload,
              id: String(itemRow.id),
              sortOrder: sortOrderValue,
            });
          } else if (targetContentType === 'social_link') {
            validateSocialLink({
              ...cleanPayload,
              id: String(itemRow.id),
              sortOrder: sortOrderValue,
            });
          } else if (targetContentType === 'contact_link') {
            validateContactLink({
              ...cleanPayload,
              id: String(itemRow.id),
              sortOrder: sortOrderValue,
            });
          }
        } catch (err) {
          const issues = extractIssues(err);
          return jsonResponse(
            422,
            {
              ...result,
              overallStatus: 'validation_failed',
              stages: {
                ...result.stages,
                database: {
                  ok: false,
                  status: 'failed',
                  detail: `Draft failed canonical @shaijo-portfolio/content-schema ${targetContentType} validation.`,
                },
              },
              message: 'Draft failed validation before publishing.',
              issues,
            },
            corsHeaders,
          );
        }
      }

      if (
        reqPayload.action === 'unpublish' ||
        (reqPayload.action === 'set_visibility' && reqPayload.isEnabled === false)
      ) {
        if (reqPayload.action === 'set_visibility' && !itemRow.published_revision_id) {
          return jsonResponse(
            422,
            {
              ...result,
              overallStatus: 'validation_failed',
              stages: {
                ...result.stages,
                database: {
                  ok: false,
                  status: 'failed',
                  detail: `${targetContentType} item has not been published yet; visibility toggle requires an active published revision.`,
                },
              },
              message: `Cannot change public visibility for an unpublished ${targetContentType} item.`,
              issues: ['Publish a draft revision first before changing public visibility.'],
            },
            corsHeaders,
          );
        }

        if (targetContentType === 'project') {
          const { data: pubProjectsData, error: pubProjectsErr } = await serviceClient.rpc(
            'get_published_content',
            { p_content_type: 'project' },
          );
          if (pubProjectsErr) {
            return jsonResponse(
              500,
              {
                ...result,
                stages: {
                  ...result.stages,
                  database: {
                    ok: false,
                    status: 'failed',
                    detail: 'Unable to check remaining published projects count.',
                  },
                },
                message: 'Pre-flight check failed.',
              },
              corsHeaders,
            );
          }

          const remainingProjects = rowsArray<PublishedContentRpcRow>(pubProjectsData).filter(
            (row) => row.id !== reqPayload.contentItemId,
          );
          if (remainingProjects.length === 0) {
            return jsonResponse(
              422,
              {
                ...result,
                overallStatus: 'validation_failed',
                stages: {
                  ...result.stages,
                  database: {
                    ok: false,
                    status: 'failed',
                    detail:
                      'At least one publicly visible project must remain published to keep the snapshot valid.',
                  },
                },
                message: 'Cannot remove the last publicly visible project.',
                issues: ['Published portfolio snapshots require at least one visible project.'],
              },
              corsHeaders,
            );
          }
        }

        if (targetContentType === 'skill') {
          const { data: pubMembershipsData, error: pubMemErr } = await serviceClient.rpc(
            'get_published_skill_category_memberships',
          );
          if (pubMemErr) {
            return jsonResponse(
              500,
              {
                ...result,
                stages: {
                  ...result.stages,
                  database: {
                    ok: false,
                    status: 'failed',
                    detail: 'Unable to check dependent published skill categories.',
                  },
                },
                message: 'Pre-flight check failed.',
              },
              corsHeaders,
            );
          }

          const memberships = rowsArray<PublishedSkillCategoryMembershipRpcRow>(pubMembershipsData);
          const dependentCategories = new Set(
            memberships
              .filter((m) => m.skill_item_id === reqPayload.contentItemId)
              .map((m) => m.category_item_id),
          );

          const emptiedCategories = [...dependentCategories].filter(
            (catId) =>
              !memberships.some(
                (m) =>
                  m.category_item_id === catId && m.skill_item_id !== reqPayload.contentItemId,
              ),
          );

          if (emptiedCategories.length > 0) {
            return jsonResponse(
              422,
              {
                ...result,
                overallStatus: 'validation_failed',
                stages: {
                  ...result.stages,
                  database: {
                    ok: false,
                    status: 'failed',
                    detail:
                      'Cannot unpublish or hide a skill that is the sole remaining visible member of a published category.',
                  },
                },
                message:
                  'This skill is the only published visible member in a published category. Add another published skill to that category or hide/unpublish the category first.',
                issues: [
                  `Published category (${emptiedCategories.join(', ')}) cannot remain published with zero visible skills.`,
                ],
              },
              corsHeaders,
            );
          }
        }
      }

      if (
        reqPayload.action === 'set_visibility' &&
        reqPayload.isEnabled === true &&
        targetContentType === 'skill_category'
      ) {
        if (!itemRow.published_revision_id) {
          return jsonResponse(
            422,
            {
              ...result,
              overallStatus: 'validation_failed',
              stages: {
                ...result.stages,
                database: {
                  ok: false,
                  status: 'failed',
                  detail:
                    'skill_category item has not been published yet; visibility toggle requires an active published revision.',
                },
              },
              message: 'Cannot change public visibility for an unpublished skill_category item.',
              issues: ['Publish a draft revision first before changing public visibility.'],
            },
            corsHeaders,
          );
        }

        const catMembersBuilder = serviceClient
          .from('skill_category_memberships')
          .select('skill_item_id')
          .eq('category_item_id', reqPayload.contentItemId);
        const catMembersRes = await (catMembersBuilder as unknown as PromiseLike<{
          data: Record<string, unknown>[] | null;
          error: SupabaseErrorLike | null;
        }>);

        if (catMembersRes.error) {
          return jsonResponse(
            500,
            {
              ...result,
              stages: {
                ...result.stages,
                database: {
                  ok: false,
                  status: 'failed',
                  detail: 'Unable to check category memberships before enabling visibility.',
                },
              },
              message: 'Pre-flight check failed.',
            },
            corsHeaders,
          );
        }

        const catSkillIds = (catMembersRes.data ?? []).map((row) => String(row.skill_item_id));
        if (catSkillIds.length === 0) {
          return jsonResponse(
            422,
            {
              ...result,
              overallStatus: 'validation_failed',
              stages: {
                ...result.stages,
                database: {
                  ok: false,
                  status: 'failed',
                  detail: 'Cannot show a skill category with zero published member skills.',
                },
              },
              message: 'Category has no assigned skills to display.',
              issues: ['Assign and publish at least one skill before showing this category.'],
            },
            corsHeaders,
          );
        }

        const skQuery = serviceClient
          .from('content_items')
          .select('id, archived_at, published_revision_id, published_is_enabled');
        const skRes = skQuery.in
          ? await (skQuery.in('id', catSkillIds) as unknown as PromiseLike<{
              data: Record<string, unknown>[] | null;
              error: SupabaseErrorLike | null;
            }>)
          : await (skQuery as unknown as PromiseLike<{
              data: Record<string, unknown>[] | null;
              error: SupabaseErrorLike | null;
            }>);

        const activeVisibleMemberCount = (skRes.data ?? []).filter(
          (sk) =>
            sk.archived_at === null &&
            Boolean(sk.published_revision_id) &&
            sk.published_is_enabled === true,
        ).length;

        if (activeVisibleMemberCount === 0) {
          return jsonResponse(
            422,
            {
              ...result,
              overallStatus: 'validation_failed',
              stages: {
                ...result.stages,
                database: {
                  ok: false,
                  status: 'failed',
                  detail:
                    'Cannot make category publicly visible because none of its member skills are published and visible.',
                },
              },
              message: 'No published visible member skills belong to this category.',
              issues: ['Publish and enable at least one member skill before showing this category.'],
            },
            corsHeaders,
          );
        }

        const dupIds = await findCrossCategorySkillConflicts(
          serviceClient,
          reqPayload.contentItemId,
          catSkillIds,
        );
        if (dupIds.length > 0) {
          return jsonResponse(
            422,
            {
              ...result,
              overallStatus: 'validation_failed',
              stages: {
                ...result.stages,
                database: {
                  ok: false,
                  status: 'failed',
                  detail:
                    'Cannot make category publicly visible while a member skill is active in another published category.',
                },
              },
              message:
                'Canonical snapshot validation requires unique Skill IDs across simultaneously published categories.',
              issues: [
                `Skill(s) ${dupIds.join(', ')} already belong to another published visible category.`,
              ],
            },
            corsHeaders,
          );
        }
      }
    }

    // -------------------------------------------------------------------------
    // Stage 2: Execute database state mutation RPC (for non-reconcile actions)
    // -------------------------------------------------------------------------
    if (reqPayload.action === 'reconcile') {
      result = {
        ...result,
        stages: {
          ...result.stages,
          database: {
            ok: true,
            status: 'unchanged',
            detail: 'Reconciling published snapshot directly from committed database state.',
          },
        },
      };
    } else if (reqPayload.action === 'publish') {
      const { error: publishErr } = await serviceClient.rpc('publish_content_item', {
        p_content_item_id: reqPayload.contentItemId,
        p_expected_revision_id: reqPayload.expectedRevisionId,
        p_actor_user_id: actorUserId,
      });

      if (publishErr) {
        const isConflict =
          publishErr.code === '40001' ||
          publishErr.code === '23505' ||
          (publishErr.message ?? '').toLowerCase().includes('stale');
        const isValidation = publishErr.code === '23514';
        const statusCode = isConflict ? 409 : isValidation ? 422 : 500;
        const overallStatus: PublishOverallStatus = isConflict
          ? 'conflict'
          : isValidation
            ? 'validation_failed'
            : 'failed';

        return jsonResponse(
          statusCode,
          {
            ...result,
            overallStatus,
            stages: {
              ...result.stages,
              database: {
                ok: false,
                status: 'failed',
                detail: publishErr.message ?? 'Database publish RPC failed.',
              },
            },
            message: publishErr.message ?? 'Database publish rejected.',
            issues: [publishErr.message ?? 'publish_content_item RPC error.'],
          },
          corsHeaders,
        );
      }

      result = {
        ...result,
        stages: {
          ...result.stages,
          database: {
            ok: true,
            status: 'committed',
            detail: 'Published revision pointers and redirects committed in database.',
          },
        },
      };
    } else if (reqPayload.action === 'unpublish') {
      const { error: unpublishErr } = await userClient.rpc('unpublish_content_item', {
        p_content_item_id: reqPayload.contentItemId,
      });

      if (unpublishErr) {
        const statusCode = unpublishErr.code === '23514' ? 422 : 500;
        return jsonResponse(
          statusCode,
          {
            ...result,
            overallStatus: unpublishErr.code === '23514' ? 'validation_failed' : 'failed',
            stages: {
              ...result.stages,
              database: {
                ok: false,
                status: 'failed',
                detail: unpublishErr.message ?? 'Database unpublish RPC failed.',
              },
            },
            message: unpublishErr.message ?? 'Unable to unpublish project.',
            issues: [unpublishErr.message ?? 'unpublish_content_item RPC error.'],
          },
          corsHeaders,
        );
      }

      result = {
        ...result,
        stages: {
          ...result.stages,
          database: {
            ok: true,
            status: 'committed',
            detail: 'Project unpublished from public read state while preserving drafts and history.',
          },
        },
      };
    } else if (reqPayload.action === 'set_visibility') {
      const { error: visErr } = await serviceClient.rpc('set_content_published_visibility', {
        p_content_item_id: reqPayload.contentItemId,
        p_is_enabled: reqPayload.isEnabled,
        p_actor_user_id: actorUserId,
      });

      if (visErr) {
        const statusCode = visErr.code === '23514' ? 422 : 500;
        return jsonResponse(
          statusCode,
          {
            ...result,
            overallStatus: visErr.code === '23514' ? 'validation_failed' : 'failed',
            stages: {
              ...result.stages,
              database: {
                ok: false,
                status: 'failed',
                detail: visErr.message ?? 'Database visibility toggle RPC failed.',
              },
            },
            message: visErr.message ?? 'Unable to update public visibility.',
            issues: [visErr.message ?? 'set_content_published_visibility RPC error.'],
          },
          corsHeaders,
        );
      }

      result = {
        ...result,
        stages: {
          ...result.stages,
          database: {
            ok: true,
            status: 'committed',
            detail: reqPayload.isEnabled
              ? 'Published project marked publicly visible.'
              : 'Published project hidden from public snapshots.',
          },
        },
      };
    }

    // -------------------------------------------------------------------------
    // Stage 3: Acquire DB-backed snapshot lock & monotonic snapshot generation
    // -------------------------------------------------------------------------
    const dbAlreadyMutated = result.stages.database.status === 'committed';
    const { data: lockData, error: lockErr } = await serviceClient.rpc(
      'acquire_snapshot_publish_lock',
      { p_ttl_seconds: LOCK_TTL_SECONDS },
    );
    const lockRow = firstRow<{ lock_token: string; snapshot_generation: number }>(lockData);

    if (lockErr || !lockRow || !lockRow.lock_token) {
      const isLockConflict = lockErr?.code === '40001';
      result = {
        ...result,
        overallStatus: dbAlreadyMutated
          ? 'partial_failure'
          : isLockConflict
            ? 'conflict'
            : 'failed',
        stages: {
          ...result.stages,
          lock: {
            ok: false,
            status: isLockConflict ? 'conflict' : 'failed',
            generation: null,
            detail:
              lockErr?.message ??
              'Another publish or snapshot reconciliation is currently in progress.',
          },
        },
        message: dbAlreadyMutated
          ? 'Database state changed, but snapshot generation lock could not be acquired. Use Rebuild Published Snapshot to reconcile.'
          : isLockConflict
            ? 'Another publish workflow is currently in progress. Retry shortly.'
            : 'Failed to acquire snapshot publishing lock.',
        issues: [lockErr?.message ?? 'Snapshot lock unavailable.'],
      };
      return jsonResponse(
        dbAlreadyMutated ? 207 : isLockConflict ? 409 : 500,
        result,
        corsHeaders,
      );
    }

    const lockToken = lockRow.lock_token;
    const generation = Number(lockRow.snapshot_generation);
    result = {
      ...result,
      generation,
      stages: {
        ...result.stages,
        lock: {
          ok: true,
          status: 'acquired_and_released',
          generation,
          detail: `Acquired snapshot lock for generation ${generation}.`,
        },
      },
    };

    let manifestUpdated = false;
    let builtSnapshotPath: string | null = null;
    let builtSnapshotSha256: string | null = null;
    let builtSnapshotByteSize: number | null = null;
    let builtProjectCount: number | null = null;
    let deployStatusForDb: 'requested' | 'disabled' | 'not_configured' | 'failed' | null = null;
    let deployRequestedAtForDb: string | null = null;
    let deployErrorForDb: string | null = null;

    try {
      // -----------------------------------------------------------------------
      // Stage 4: Read committed published data, assemble & serialize SHA-256 JSON
      // -----------------------------------------------------------------------
      const rpcDataset = await fetchPublishedRpcDataset(serviceClient, publicMediaBaseUrl);
      const assembled = assemblePublishedPortfolio(rpcDataset);
      const serialized = await serializePublishedSnapshot(assembled);

      builtSnapshotPath = serialized.snapshotPath;
      builtSnapshotSha256 = serialized.sha256;
      builtSnapshotByteSize = serialized.byteSize;
      builtProjectCount = serialized.data.projects.length;

      result = {
        ...result,
        stages: {
          ...result.stages,
          snapshotBuild: {
            ok: true,
            status: 'built',
            byteSize: serialized.byteSize,
            sha256: serialized.sha256,
            projectCount: serialized.data.projects.length,
            detail: `Validated and serialized snapshot (${serialized.byteSize} bytes, SHA-256 ${serialized.sha256.slice(0, 12)}...).`,
          },
        },
      };

      // -----------------------------------------------------------------------
      // Stage 5: Upload immutable versioned snapshot object (never overwrite!)
      // -----------------------------------------------------------------------
      const snapshotsBucket = serviceClient.storage.from(SNAPSHOT_BUCKET_ID);
      const { error: uploadErr } = await snapshotsBucket.upload(
        serialized.snapshotPath,
        serialized.utf8Bytes,
        {
          contentType: 'application/json',
          cacheControl: IMMUTABLE_SNAPSHOT_CACHE_CONTROL,
          upsert: false,
        },
      );

      if (uploadErr) {
        if (!isStorageAlreadyExistsError(uploadErr)) {
          throw new SnapshotPipelineError(
            'immutableUpload',
            `Immutable snapshot upload failed: ${uploadErr.message ?? 'unknown storage error'}`,
          );
        }

        const { data: existingBlob, error: downloadErr } = await snapshotsBucket.download(
          serialized.snapshotPath,
        );
        if (downloadErr || !existingBlob) {
          throw new SnapshotPipelineError(
            'immutableUpload',
            'Existing immutable snapshot object could not be downloaded for checksum verification.',
          );
        }

        const existingBytes = new Uint8Array(await existingBlob.arrayBuffer());
        const existingSha256 = await computeSha256Hex(existingBytes);
        if (existingSha256 !== serialized.sha256) {
          throw new SnapshotPipelineError(
            'immutableUpload',
            'Existing Storage object checksum mismatch; refusing to overwrite or update manifest.',
          );
        }

        result = {
          ...result,
          stages: {
            ...result.stages,
            immutableUpload: {
              ok: true,
              status: 'verified_existing',
              path: serialized.snapshotPath,
              sha256: serialized.sha256,
              cacheControl: IMMUTABLE_SNAPSHOT_CACHE_CONTROL,
              detail: 'Content-addressed snapshot object already existed and passed SHA-256 verification.',
            },
          },
        };
      } else {
        result = {
          ...result,
          stages: {
            ...result.stages,
            immutableUpload: {
              ok: true,
              status: 'uploaded',
              path: serialized.snapshotPath,
              sha256: serialized.sha256,
              cacheControl: IMMUTABLE_SNAPSHOT_CACHE_CONTROL,
              detail: `Uploaded immutable snapshot to ${serialized.snapshotPath}.`,
            },
          },
        };
      }

      // -----------------------------------------------------------------------
      // Stage 6: Update mutable latest.json manifest ONLY after immutable upload ok
      // -----------------------------------------------------------------------
      const generatedAtIso = nowFn().toISOString();
      const manifest = buildSnapshotManifest({
        generation,
        snapshotPath: serialized.snapshotPath,
        sha256: serialized.sha256,
        byteSize: serialized.byteSize,
        projectCount: serialized.data.projects.length,
        generatedAt: generatedAtIso,
      });
      const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest));

      const { error: manifestErr } = await snapshotsBucket.upload(
        LATEST_MANIFEST_OBJECT_PATH,
        manifestBytes,
        {
          contentType: 'application/json',
          cacheControl: MANIFEST_CACHE_CONTROL,
          upsert: true,
        },
      );

      if (manifestErr) {
        throw new SnapshotPipelineError(
          'manifestUpdate',
          `Manifest update failed: ${manifestErr.message ?? 'unknown storage error'}`,
        );
      }

      manifestUpdated = true;
      result = {
        ...result,
        stages: {
          ...result.stages,
          manifestUpdate: {
            ok: true,
            status: 'updated',
            path: LATEST_MANIFEST_OBJECT_PATH,
            cacheControl: MANIFEST_CACHE_CONTROL,
            manifest,
            detail: `Updated ${LATEST_MANIFEST_OBJECT_PATH} to generation ${generation}.`,
          },
        },
      };

      // -----------------------------------------------------------------------
      // Stage 7: Optional explicit Vercel Deploy Hook trigger
      // -----------------------------------------------------------------------
      const deployHookEnabled =
        deps.getEnv('ENABLE_VERCEL_DEPLOY_HOOK')?.trim().toLowerCase() === 'true';
      const deployHookUrl = deps.getEnv('VERCEL_DEPLOY_HOOK_URL')?.trim() ?? '';

      if (!deployHookEnabled) {
        deployStatusForDb = 'disabled';
        result = {
          ...result,
          stages: {
            ...result.stages,
            deployHook: {
              ok: true,
              status: 'disabled',
              requestedAt: null,
              detail: 'Automatic deploy hook dispatch is disabled (ENABLE_VERCEL_DEPLOY_HOOK != true).',
            },
          },
        };
      } else if (deployHookUrl.length === 0) {
        deployStatusForDb = 'not_configured';
        result = {
          ...result,
          stages: {
            ...result.stages,
            deployHook: {
              ok: true,
              status: 'not_configured',
              requestedAt: null,
              detail: 'VERCEL_DEPLOY_HOOK_URL is not configured; snapshot is published without deploy dispatch.',
            },
          },
        };
      } else if (!isValidHttpsHookUrl(deployHookUrl)) {
        deployStatusForDb = 'failed';
        deployErrorForDb = 'Configured VERCEL_DEPLOY_HOOK_URL is invalid; https URL without credentials required.';
        result = {
          ...result,
          overallStatus: 'partial_failure',
          stages: {
            ...result.stages,
            deployHook: {
              ok: false,
              status: 'failed',
              requestedAt: null,
              detail: deployErrorForDb,
            },
          },
          message:
            'Snapshot updated successfully, but the Vercel deploy hook URL configuration is invalid.',
          issues: [deployErrorForDb],
        };
      } else {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), DEPLOY_HOOK_TIMEOUT_MS);
          let hookResponse: Response;
          try {
            hookResponse = await fetchImpl(deployHookUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                reason: reqPayload.action,
                generation,
                sha256: serialized.sha256,
                snapshotPath: serialized.snapshotPath,
              }),
              signal: controller.signal,
            });
          } finally {
            clearTimeout(timer);
          }

          if (!hookResponse.ok) {
            deployStatusForDb = 'failed';
            deployErrorForDb = `Deploy hook returned HTTP ${hookResponse.status}.`;
            result = {
              ...result,
              overallStatus: 'partial_failure',
              stages: {
                ...result.stages,
                deployHook: {
                  ok: false,
                  status: 'failed',
                  requestedAt: null,
                  detail: deployErrorForDb,
                },
              },
              message:
                'Snapshot updated in Storage, but the Vercel deploy request failed. You can retry via Rebuild Published Snapshot.',
              issues: [deployErrorForDb],
            };
          } else {
            const requestedAtIso = nowFn().toISOString();
            deployStatusForDb = 'requested';
            deployRequestedAtForDb = requestedAtIso;
            result = {
              ...result,
              stages: {
                ...result.stages,
                deployHook: {
                  ok: true,
                  status: 'requested',
                  requestedAt: requestedAtIso,
                  detail:
                    'Rebuild request accepted by Vercel deploy hook (deployment completion is asynchronous).',
                },
              },
            };
          }
        } catch (hookErr) {
          deployStatusForDb = 'failed';
          deployErrorForDb =
            hookErr instanceof Error && hookErr.name === 'AbortError'
              ? 'Vercel deploy hook request timed out.'
              : 'Network error contacting Vercel deploy hook.';
          result = {
            ...result,
            overallStatus: 'partial_failure',
            stages: {
              ...result.stages,
              deployHook: {
                ok: false,
                status: 'failed',
                requestedAt: null,
                detail: deployErrorForDb,
              },
            },
            message:
              'Snapshot updated in Storage, but the Vercel deploy request failed. You can retry via Rebuild Published Snapshot.',
            issues: [deployErrorForDb],
          };
        }
      }

      if (result.overallStatus !== 'partial_failure') {
        result = {
          ...result,
          overallStatus: 'complete',
          message:
            reqPayload.action === 'reconcile'
              ? `Published snapshot reconciled (generation ${generation}).`
              : `Publishing pipeline completed cleanly (generation ${generation}).`,
        };
      }
    } catch (err) {
      const pipelineStage =
        err instanceof SnapshotPipelineError ? err.stage : 'snapshotBuild';
      const issues = extractIssues(err);
      const failureSummary = issues[0] ?? 'Snapshot pipeline failed.';

      result = {
        ...result,
        overallStatus: dbAlreadyMutated ? 'partial_failure' : 'failed',
        stages: {
          ...result.stages,
          snapshotBuild:
            pipelineStage === 'snapshotBuild'
              ? {
                  ...result.stages.snapshotBuild,
                  ok: false,
                  status: 'failed',
                  detail: failureSummary,
                }
              : result.stages.snapshotBuild,
          immutableUpload:
            pipelineStage === 'immutableUpload'
              ? {
                  ...result.stages.immutableUpload,
                  ok: false,
                  status: 'failed',
                  detail: failureSummary,
                }
              : result.stages.immutableUpload,
          manifestUpdate:
            pipelineStage === 'manifestUpdate'
              ? {
                  ...result.stages.manifestUpdate,
                  ok: false,
                  status: 'failed',
                  detail: failureSummary,
                }
              : result.stages.manifestUpdate,
        },
        message: dbAlreadyMutated
          ? 'Database changes succeeded, but snapshot generation did not finish. Use Rebuild Published Snapshot to reconcile.'
          : failureSummary,
        issues,
      };
    } finally {
      const { error: releaseErr } = await serviceClient.rpc('complete_snapshot_publish_lock', {
        p_lock_token: lockToken,
        p_actor_user_id: actorUserId,
        p_manifest_updated: manifestUpdated,
        p_snapshot_path: manifestUpdated ? builtSnapshotPath : null,
        p_snapshot_sha256: manifestUpdated ? builtSnapshotSha256 : null,
        p_snapshot_byte_size: manifestUpdated ? builtSnapshotByteSize : null,
        p_project_count: manifestUpdated ? builtProjectCount : null,
        p_deploy_status: deployStatusForDb,
        p_deploy_requested_at: deployRequestedAtForDb,
        p_deploy_error: deployErrorForDb,
      });

      if (releaseErr) {
        result = {
          ...result,
          overallStatus: 'partial_failure',
          stages: {
            ...result.stages,
            lock: {
              ok: false,
              status: 'acquired_release_failed',
              generation,
              detail: 'Failed to release snapshot lock cleanly; it will expire after TTL.',
            },
          },
          issues: [...result.issues, 'Failed to release snapshot publish lock cleanly.'],
        };
      }
    }

    const httpStatus =
      result.overallStatus === 'complete'
        ? 200
        : result.overallStatus === 'partial_failure'
          ? 207
          : 500;

    return jsonResponse(httpStatus, result, corsHeaders);
  };
}

class SnapshotPipelineError extends Error {
  readonly stage: 'snapshotBuild' | 'immutableUpload' | 'manifestUpdate';

  constructor(
    stage: 'snapshotBuild' | 'immutableUpload' | 'manifestUpdate',
    message: string,
  ) {
    super(message);
    this.stage = stage;
  }
}
