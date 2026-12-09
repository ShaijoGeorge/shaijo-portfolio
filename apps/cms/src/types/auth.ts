import type { Session, User } from '@supabase/supabase-js';
import type { CmsSupabaseClient } from '../lib/supabaseClient';

export type CmsAuthStatus =
  | 'initializing'
  | 'unauthenticated'
  | 'checking_owner'
  | 'authorized_owner'
  | 'unauthorized_non_owner'
  | 'password_recovery'
  | 'error';

export type CmsAuthErrorCode =
  | 'configuration_error'
  | 'invalid_credentials'
  | 'session_expired'
  | 'owner_check_failed'
  | 'password_too_short'
  | 'password_update_failed'
  | 'network_error'
  | 'unexpected';

export interface CmsAuthError {
  readonly code: CmsAuthErrorCode;
  readonly message: string;
}

export interface CmsAuthActionResult {
  readonly ok: boolean;
  readonly error?: CmsAuthError;
}

export interface CmsAuthState {
  readonly status: CmsAuthStatus;
  readonly session: Session | null;
  readonly user: User | null;
  readonly error: CmsAuthError | null;
  readonly sessionExpiredNotice: boolean;
}

export interface CmsAuthContextValue extends CmsAuthState {
  readonly client: CmsSupabaseClient | null;
  signInWithPassword(email: string, password: string): Promise<CmsAuthActionResult>;
  signOut(): Promise<CmsAuthActionResult>;
  requestPasswordReset(email: string): Promise<CmsAuthActionResult>;
  updatePassword(newPassword: string): Promise<CmsAuthActionResult>;
  retryOwnerVerification(): void;
  clearSessionExpiredNotice(): void;
}
