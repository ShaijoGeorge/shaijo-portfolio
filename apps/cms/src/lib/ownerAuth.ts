import type { CmsSupabaseClient } from './supabaseClient';
import type { CmsAuthError } from '../types/auth';

export const MIN_SUPABASE_PASSWORD_LENGTH = 6;

export type OwnerVerificationResult =
  | { readonly ok: true; readonly isOwner: boolean }
  | { readonly ok: false; readonly error: CmsAuthError };

/**
 * Verifies whether the currently authenticated user is allowlisted in `public.portfolio_admins`.
 * Uses the authenticated browser client under M5.3 RLS:
 * - Authorized owner receives exactly 1 matching row.
 * - Authenticated non-owner receives 0 rows.
 * - Network or database errors fail closed and never grant owner access.
 */
export async function verifyOwnerAllowlist(
  client: CmsSupabaseClient,
  userId: string,
): Promise<OwnerVerificationResult> {
  if (!userId) {
    return { ok: true, isOwner: false };
  }

  try {
    const { data, error } = await client
      .from('portfolio_admins')
      .select('user_id')
      .eq('user_id', userId)
      .limit(1);

    if (error) {
      return {
        ok: false,
        error: {
          code: 'owner_check_failed',
          message:
            'Unable to verify CMS authorization against the backend right now. Retry or sign out.',
        },
      };
    }

    if (!Array.isArray(data)) {
      return {
        ok: false,
        error: {
          code: 'owner_check_failed',
          message: 'Unexpected authorization response received from the backend.',
        },
      };
    }

    const matchesOwner = data.length === 1 && data[0]?.user_id === userId;
    return {
      ok: true,
      isOwner: matchesOwner,
    };
  } catch {
    return {
      ok: false,
      error: {
        code: 'network_error',
        message: 'Network error while verifying CMS authorization. Please try again.',
      },
    };
  }
}

export function mapAuthSignInError(err: unknown): CmsAuthError {
  if (typeof err === 'object' && err !== null) {
    const status = 'status' in err && typeof err.status === 'number' ? err.status : null;
    const message =
      'message' in err && typeof err.message === 'string' ? err.message.toLowerCase() : '';
    const name = 'name' in err && typeof err.name === 'string' ? err.name : '';

    if (status === 400 || status === 401 || message.includes('invalid login credentials')) {
      return {
        code: 'invalid_credentials',
        message: 'Invalid email or password.',
      };
    }

    if (
      name === 'AuthRetryableFetchError' ||
      status === 0 ||
      (status !== null && status >= 500) ||
      message.includes('failed to fetch') ||
      message.includes('network')
    ) {
      return {
        code: 'network_error',
        message: 'Unable to reach the authentication service. Check your connection and try again.',
      };
    }
  }

  return {
    code: 'unexpected',
    message: 'Sign-in could not be completed. Please try again.',
  };
}

export function mapPasswordResetError(err: unknown): CmsAuthError {
  if (typeof err === 'object' && err !== null) {
    const status = 'status' in err && typeof err.status === 'number' ? err.status : null;
    const name = 'name' in err && typeof err.name === 'string' ? err.name : '';
    const message =
      'message' in err && typeof err.message === 'string' ? err.message.toLowerCase() : '';

    if (
      name === 'AuthRetryableFetchError' ||
      status === 0 ||
      (status !== null && status >= 500) ||
      message.includes('failed to fetch') ||
      message.includes('network')
    ) {
      return {
        code: 'network_error',
        message: 'Unable to contact the authentication service. Please try again shortly.',
      };
    }
  }

  return {
    code: 'unexpected',
    message: 'Unable to submit the password recovery request right now.',
  };
}

export function mapPasswordUpdateError(err: unknown): CmsAuthError {
  if (typeof err === 'object' && err !== null) {
    const status = 'status' in err && typeof err.status === 'number' ? err.status : null;
    const name = 'name' in err && typeof err.name === 'string' ? err.name : '';
    const message =
      'message' in err && typeof err.message === 'string' ? err.message.toLowerCase() : '';

    if (message.includes('at least') || message.includes('weak') || message.includes('short')) {
      return {
        code: 'password_too_short',
        message: `Password must be at least ${MIN_SUPABASE_PASSWORD_LENGTH} characters long.`,
      };
    }

    if (message.includes('different from the old password')) {
      return {
        code: 'password_update_failed',
        message: 'New password must differ from the previous password.',
      };
    }

    if (status === 401 || message.includes('session missing') || message.includes('expired')) {
      return {
        code: 'session_expired',
        message: 'Your recovery session has expired or is invalid. Request a new recovery link.',
      };
    }

    if (
      name === 'AuthRetryableFetchError' ||
      status === 0 ||
      (status !== null && status >= 500) ||
      message.includes('failed to fetch') ||
      message.includes('network')
    ) {
      return {
        code: 'network_error',
        message: 'Network error while updating password. Please try again.',
      };
    }
  }

  return {
    code: 'password_update_failed',
    message: 'Password could not be updated. Request a new recovery link and try again.',
  };
}
