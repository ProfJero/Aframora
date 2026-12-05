import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { AVAILABILITY_LABELS, STATUS_LABELS, confirmedText, daysSince } from '../lib/format';
import type { Availability, ModerationStatus, UserRole } from '../lib/types';

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-stone-500" role="status">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-stone-300 border-t-brand-800" />
      {label}
    </div>
  );
}

export function Alert({ kind = 'info', children }: { kind?: 'info' | 'error' | 'success' | 'warn'; children: ReactNode }) {
  const styles = {
    info: 'border-sky-200 bg-sky-50 text-sky-900',
    error: 'border-red-200 bg-red-50 text-red-800',
    success: 'border-brand-100 bg-brand-50 text-brand-900',
    warn: 'border-amber-200 bg-amber-50 text-amber-900',
  }[kind];
  return <div className={`rounded-lg border px-4 py-3 text-sm ${styles}`}>{children}</div>;
}

const STATUS_STYLE: Record<ModerationStatus, string> = {
  draft: 'bg-stone-100 text-stone-700',
  pending_review: 'bg-amber-100 text-amber-800',
  changes_requested: 'bg-orange-100 text-orange-800',
  rejected: 'bg-red-100 text-red-700',
  published: 'bg-brand-100 text-brand-800',
  paused: 'bg-stone-200 text-stone-700',
  suspended: 'bg-red-100 text-red-700',
  removed: 'bg-red-100 text-red-700',
};

export function StatusBadge({ status }: { status: ModerationStatus }) {
  return <span className={`badge ${STATUS_STYLE[status]}`}>{STATUS_LABELS[status]}</span>;
}

/**
 * Freshness is Aframora's core trust signal: every listing shows when the
 * provider last confirmed it is still available.
 */
export function FreshnessBadge({
  lastConfirmed,
  availability,
  reconfirmDays = 14,
}: {
  lastConfirmed: string;
  availability: Availability;
  reconfirmDays?: number;
}) {
  const stale = availability === 'awaiting_confirmation' || daysSince(lastConfirmed) > reconfirmDays;
  if (stale) {
    return <span className="badge bg-amber-100 text-amber-800">⚠ Not reconfirmed recently</span>;
  }
  return <span className="badge bg-brand-100 text-brand-800">✓ {confirmedText(lastConfirmed)}</span>;
}

export function AvailabilityBadge({ availability }: { availability: Availability }) {
  const style =
    availability === 'available'
      ? 'bg-brand-600 text-white'
      : availability === 'limited'
        ? 'bg-amber-500 text-white'
        : availability === 'occupied'
          ? 'bg-stone-600 text-white'
          : 'bg-amber-100 text-amber-800';
  return <span className={`badge ${style}`}>{AVAILABILITY_LABELS[availability]}</span>;
}

export function RequireAuth({ role, children }: { role?: UserRole | UserRole[]; children: ReactNode }) {
  const { session, profile, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner />;
  if (!session) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  const roles = role ? (Array.isArray(role) ? role : [role]) : null;
  if (roles && (!profile || !roles.includes(profile.role))) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <Alert kind="error">You do not have access to this page.</Alert>
      </div>
    );
  }
  return <>{children}</>;
}

export function PageTitle({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-stone-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-stone-600">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

/* ------------------------------ Toasts ------------------------------ */

type ToastKind = 'success' | 'error' | 'info';
let pushToast: ((kind: ToastKind, text: string) => void) | null = null;

/** Show a short message at the bottom of the screen from anywhere. */
export function toast(text: string, kind: ToastKind = 'success') {
  pushToast?.(kind, text);
}

export function Toaster() {
  const [items, setItems] = useState<{ id: number; kind: ToastKind; text: string }[]>([]);
  useEffect(() => {
    pushToast = (kind, text) => {
      const id = Date.now() + Math.random();
      setItems((xs) => [...xs, { id, kind, text }]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3500);
    };
    return () => {
      pushToast = null;
    };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite">
      {items.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto max-w-md rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${
            t.kind === 'error' ? 'bg-red-700 text-white' : t.kind === 'info' ? 'bg-stone-800 text-white' : 'bg-brand-900 text-white'
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

/* ----------------------------- Skeletons ----------------------------- */

export function CardSkeleton() {
  return (
    <div className="card overflow-hidden" aria-hidden>
      <div className="aspect-[4/3] animate-pulse bg-stone-200" />
      <div className="space-y-2 p-4">
        <div className="h-3 w-1/3 animate-pulse rounded bg-stone-200" />
        <div className="h-4 w-4/5 animate-pulse rounded bg-stone-200" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-stone-200" />
      </div>
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-2xl">🏠</div>
      <p className="font-semibold text-stone-900">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm text-stone-600">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
