import { useContext } from 'react';
import { AuthContext } from '../context/AuthContext';
import type { CmsAuthContextValue } from '../types/auth';

export function useAuth(): CmsAuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
