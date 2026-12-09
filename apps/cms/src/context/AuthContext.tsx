import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  mapAuthSignInError,
  mapPasswordResetError,
  mapPasswordUpdateError,
  MIN_SUPABASE_PASSWORD_LENGTH,
  verifyOwnerAllowlist,
} from '../lib/ownerAuth';
import { getCmsSupabaseClientState, type CmsSupabaseClient } from '../lib/supabaseClient';
import type {
  CmsAuthActionResult,
  CmsAuthContextValue,
  CmsAuthState,
} from '../types/auth';

export const AuthContext = createContext<CmsAuthContextValue | null>(null);

export interface AuthProviderProps {
  children: React.ReactNode;
  clientOverride?: CmsSupabaseClient;
}

function buildInitialState(client: CmsSupabaseClient | null, configErrorMessage?: string): CmsAuthState {
  if (!client) {
    return {
      status: 'error',
      session: null,
      user: null,
      error: {
        code: 'configuration_error',
        message:
          configErrorMessage ??
          'CMS Supabase configuration is missing or invalid.',
      },
      sessionExpiredNotice: false,
    };
  }

  return {
    status: 'initializing',
    session: null,
    user: null,
    error: null,
    sessionExpiredNotice: false,
  };
}

export function AuthProvider({ children, clientOverride }: AuthProviderProps) {
  const resolvedClientState = useMemo(() => {
    if (clientOverride) {
      return { ok: true as const, client: clientOverride };
    }
    return getCmsSupabaseClientState();
  }, [clientOverride]);

  const client = resolvedClientState.ok ? resolvedClientState.client : null;
  const configErrorMessage = !resolvedClientState.ok
    ? resolvedClientState.error.message
    : undefined;

  const [state, setState] = useState<CmsAuthState>(() =>
    buildInitialState(client, configErrorMessage),
  );
  const [verificationNonce, setVerificationNonce] = useState(0);

  const mountedRef = useRef(true);
  const generationRef = useRef(0);
  const initialEventSeenRef = useRef(false);
  const intentionalSignOutRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
    };
  }, []);

  // Synchronously subscribe to Auth state changes without awaiting Supabase or PostgREST
  // inside the callback itself (prevents Supabase client lock deadlocks).
  useEffect(() => {
    if (!client) {
      setState(buildInitialState(null, configErrorMessage));
      return;
    }

    initialEventSeenRef.current = false;

    const { data: listener } = client.auth.onAuthStateChange((event, nextSession) => {
      initialEventSeenRef.current = true;

      if (event === 'SIGNED_OUT' || !nextSession) {
        generationRef.current += 1;
        const wasIntentional = intentionalSignOutRef.current;
        intentionalSignOutRef.current = false;

        setState((prev) => {
          const hadActiveSession =
            prev.status === 'authorized_owner' ||
            prev.status === 'unauthorized_non_owner' ||
            prev.status === 'checking_owner' ||
            prev.status === 'password_recovery' ||
            prev.session !== null;

          return {
            status: 'unauthenticated',
            session: null,
            user: null,
            error: null,
            sessionExpiredNotice:
              event === 'SIGNED_OUT' && !wasIntentional && hadActiveSession,
          };
        });
        return;
      }

      if (event === 'PASSWORD_RECOVERY') {
        generationRef.current += 1;
        setState({
          status: 'password_recovery',
          session: nextSession,
          user: nextSession.user,
          error: null,
          sessionExpiredNotice: false,
        });
        return;
      }

      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        setState((prev) => {
          const sameUser = prev.user?.id === nextSession.user.id;

          if (
            sameUser &&
            (prev.status === 'authorized_owner' ||
              prev.status === 'unauthorized_non_owner' ||
              prev.status === 'password_recovery' ||
              prev.status === 'checking_owner')
          ) {
            return {
              ...prev,
              session: nextSession,
              user: nextSession.user,
            };
          }

          return {
            status: 'checking_owner',
            session: nextSession,
            user: nextSession.user,
            error: null,
            sessionExpiredNotice: false,
          };
        });
        return;
      }

      // INITIAL_SESSION, SIGNED_IN, or other active session transitions
      setState((prev) => {
        const sameUser = prev.user?.id === nextSession.user.id;
        if (sameUser && prev.status === 'password_recovery' && event === 'INITIAL_SESSION') {
          return {
            ...prev,
            session: nextSession,
            user: nextSession.user,
          };
        }

        if (
          event === 'SIGNED_IN' &&
          sameUser &&
          (prev.status === 'authorized_owner' || prev.status === 'checking_owner')
        ) {
          return {
            ...prev,
            session: nextSession,
            user: nextSession.user,
          };
        }

        return {
          status: 'checking_owner',
          session: nextSession,
          user: nextSession.user,
          error: null,
          sessionExpiredNotice: false,
        };
      });
    });

    // Fallback bootstrap check for environments/mocks where INITIAL_SESSION is deferred.
    void client.auth.getSession().then(
      ({ data, error }) => {
        if (!mountedRef.current || initialEventSeenRef.current) {
          return;
        }

        if (error || !data.session) {
          generationRef.current += 1;
          setState({
            status: 'unauthenticated',
            session: null,
            user: null,
            error: null,
            sessionExpiredNotice: false,
          });
          return;
        }

        setState({
          status: 'checking_owner',
          session: data.session,
          user: data.session.user,
          error: null,
          sessionExpiredNotice: false,
        });
      },
      () => {
        if (!mountedRef.current || initialEventSeenRef.current) {
          return;
        }
        generationRef.current += 1;
        setState({
          status: 'error',
          session: null,
          user: null,
          error: {
            code: 'network_error',
            message: 'Unable to check authentication session. Please retry.',
          },
          sessionExpiredNotice: false,
        });
      },
    );

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [client, configErrorMessage]);

  // Perform backend allowlist verification strictly outside onAuthStateChange callbacks,
  // using both effect cancellation and monotonic generation guards to discard stale results.
  useEffect(() => {
    if (!client || state.status !== 'checking_owner' || !state.session) {
      return;
    }

    let cancelled = false;
    const targetSession = state.session;
    const targetUser = state.session.user;
    const currentGeneration = ++generationRef.current;

    void verifyOwnerAllowlist(client, targetUser.id).then((result) => {
      if (cancelled || !mountedRef.current || generationRef.current !== currentGeneration) {
        return;
      }

      if (!result.ok) {
        setState({
          status: 'error',
          session: targetSession,
          user: targetUser,
          error: result.error,
          sessionExpiredNotice: false,
        });
        return;
      }

      setState({
        status: result.isOwner ? 'authorized_owner' : 'unauthorized_non_owner',
        session: targetSession,
        user: targetUser,
        error: null,
        sessionExpiredNotice: false,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [client, state.status, state.session?.user?.id, verificationNonce]);

  const signInWithPassword = useCallback(
    async (email: string, password: string): Promise<CmsAuthActionResult> => {
      if (!client) {
        return {
          ok: false,
          error: {
            code: 'configuration_error',
            message: configErrorMessage ?? 'CMS Supabase configuration is missing or invalid.',
          },
        };
      }

      try {
        intentionalSignOutRef.current = false;
        const { data, error } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) {
          return {
            ok: false,
            error: mapAuthSignInError(error),
          };
        }

        if (data.session) {
          const signedInSession = data.session;
          setState((prev) => {
            const sameUser = prev.user?.id === signedInSession.user.id;
            if (
              sameUser &&
              (prev.status === 'checking_owner' ||
                prev.status === 'authorized_owner' ||
                prev.status === 'unauthorized_non_owner')
            ) {
              return prev;
            }
            return {
              status: 'checking_owner',
              session: signedInSession,
              user: signedInSession.user,
              error: null,
              sessionExpiredNotice: false,
            };
          });
        }

        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: mapAuthSignInError(err),
        };
      }
    },
    [client, configErrorMessage],
  );

  const signOut = useCallback(async (): Promise<CmsAuthActionResult> => {
    // Immediately invalidate in-flight checks and clear protected state before awaiting network.
    generationRef.current += 1;
    intentionalSignOutRef.current = true;
    setState({
      status: 'unauthenticated',
      session: null,
      user: null,
      error: null,
      sessionExpiredNotice: false,
    });

    if (!client) {
      return { ok: true };
    }

    try {
      const { error } = await client.auth.signOut();
      if (error) {
        return {
          ok: false,
          error: {
            code: 'network_error',
            message: 'Signed out locally, though the backend sign-out request failed.',
          },
        };
      }
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: {
          code: 'network_error',
          message: 'Signed out locally, though the backend sign-out request could not reach the server.',
        },
      };
    }
  }, [client]);

  const requestPasswordReset = useCallback(
    async (email: string): Promise<CmsAuthActionResult> => {
      if (!client) {
        return {
          ok: false,
          error: {
            code: 'configuration_error',
            message: configErrorMessage ?? 'CMS Supabase configuration is missing or invalid.',
          },
        };
      }

      try {
        const redirectTo = `${window.location.origin}/auth/recovery`;
        const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
          redirectTo,
        });

        if (error) {
          return {
            ok: false,
            error: mapPasswordResetError(error),
          };
        }

        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: mapPasswordResetError(err),
        };
      }
    },
    [client, configErrorMessage],
  );

  const updatePassword = useCallback(
    async (newPassword: string): Promise<CmsAuthActionResult> => {
      if (!client) {
        return {
          ok: false,
          error: {
            code: 'configuration_error',
            message: configErrorMessage ?? 'CMS Supabase configuration is missing or invalid.',
          },
        };
      }

      if (state.status !== 'password_recovery' || !state.session) {
        return {
          ok: false,
          error: {
            code: 'session_expired',
            message: 'Recovery session is missing or has expired. Request a new recovery link.',
          },
        };
      }

      if (newPassword.length < MIN_SUPABASE_PASSWORD_LENGTH) {
        return {
          ok: false,
          error: {
            code: 'password_too_short',
            message: `Password must be at least ${MIN_SUPABASE_PASSWORD_LENGTH} characters long.`,
          },
        };
      }

      try {
        const { data, error } = await client.auth.updateUser({ password: newPassword });

        if (error) {
          return {
            ok: false,
            error: mapPasswordUpdateError(error),
          };
        }

        // Never assume recovery guarantees ownership; transition through normal owner verification.
        generationRef.current += 1;
        setState((prev) => {
          const activeSession = prev.session;
          if (!activeSession) {
            return {
              status: 'unauthenticated',
              session: null,
              user: null,
              error: null,
              sessionExpiredNotice: false,
            };
          }
          return {
            status: 'checking_owner',
            session: activeSession,
            user: data.user ?? activeSession.user,
            error: null,
            sessionExpiredNotice: false,
          };
        });
        setVerificationNonce((prev) => prev + 1);

        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: mapPasswordUpdateError(err),
        };
      }
    },
    [client, configErrorMessage, state.session, state.status],
  );

  const retryOwnerVerification = useCallback(() => {
    if (!client) {
      return;
    }

    generationRef.current += 1;
    setState((prev) => {
      if (!prev.session) {
        return {
          status: 'unauthenticated',
          session: null,
          user: null,
          error: null,
          sessionExpiredNotice: false,
        };
      }
      return {
        status: 'checking_owner',
        session: prev.session,
        user: prev.session.user,
        error: null,
        sessionExpiredNotice: false,
      };
    });
    setVerificationNonce((prev) => prev + 1);
  }, [client]);

  const clearSessionExpiredNotice = useCallback(() => {
    setState((prev) =>
      prev.sessionExpiredNotice ? { ...prev, sessionExpiredNotice: false } : prev,
    );
  }, []);

  const value = useMemo<CmsAuthContextValue>(
    () => ({
      ...state,
      client,
      signInWithPassword,
      signOut,
      requestPasswordReset,
      updatePassword,
      retryOwnerVerification,
      clearSessionExpiredNotice,
    }),
    [
      state,
      client,
      signInWithPassword,
      signOut,
      requestPasswordReset,
      updatePassword,
      retryOwnerVerification,
      clearSessionExpiredNotice,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
