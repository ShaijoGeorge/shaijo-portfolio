import { CheckCircle2, LogOut, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { CmsFrame } from '../components/layout/CmsFrame';
import { useAuth } from '../hooks/useAuth';

export function ProtectedHomePage() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const handleSignOut = async () => {
    setIsSigningOut(true);
    await signOut();
    setIsSigningOut(false);
    navigate('/login', { replace: true });
  };

  return (
    <CmsFrame
      badgeLabel="Owner Authorized"
      homeTo="/"
      headerActions={
        <button
          type="button"
          onClick={handleSignOut}
          disabled={isSigningOut}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-paper px-3 py-1.5 text-xs font-semibold text-ink-primary transition-colors hover:bg-stone disabled:opacity-60 cursor-pointer"
        >
          <LogOut aria-hidden="true" className="h-3.5 w-3.5" />
          {isSigningOut ? 'Signing out…' : 'Sign out'}
        </button>
      }
    >
      <section
        aria-labelledby="cms-protected-home-heading"
        className="overflow-hidden rounded-xl border border-border-strong bg-surface shadow-[var(--shadow-plate)]"
      >
        <div className="bg-prussian px-6 py-8 text-ink-on-dark drafting-grid-dark sm:px-8">
          <p className="inline-flex items-center gap-2 font-mono-tech text-xs uppercase tracking-[0.14em] text-viridian-light">
            <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
            M6.3 Protected Owner Session
          </p>
          <h1 id="cms-protected-home-heading" className="mt-2 font-display text-2xl font-bold sm:text-3xl">
            Portfolio Studio — Owner Session Verified
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-on-dark-muted">
            Your authenticated identity was verified against <code className="font-mono-tech">portfolio_admins</code>{' '}
            via Row Level Security. Dashboard overview queries and navigation modules arrive in M6.4.
          </p>
        </div>

        <div className="space-y-4 p-6 sm:p-8">
          <div className="flex items-start gap-3 rounded-lg border border-border-light bg-paper p-4">
            <ShieldCheck aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-viridian" />
            <div className="text-sm text-ink-secondary">
              <p className="font-medium text-ink-primary">Active authenticated owner</p>
              <p className="mt-1 font-mono-tech text-xs">{user?.email ?? 'Verified owner'}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={isSigningOut}
            className="inline-flex items-center gap-2 rounded-lg bg-prussian px-4 py-2.5 text-sm font-semibold text-ink-on-dark transition-colors hover:bg-prussian-elevated disabled:opacity-60 cursor-pointer"
          >
            <LogOut aria-hidden="true" className="h-4 w-4" />
            {isSigningOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </section>
    </CmsFrame>
  );
}
