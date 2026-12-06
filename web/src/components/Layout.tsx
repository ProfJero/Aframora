import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { trackEvent } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Toaster } from './ui';

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 font-extrabold tracking-tight text-brand-900">
      <img src="/favicon.svg" alt="" className="h-8 w-8" />
      <span className="text-lg">Aframora</span>
    </Link>
  );
}

export default function Layout() {
  const { session, profile, signOut } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  // Anonymous page-view counter for the owner dashboard (listing pages send their own event).
  useEffect(() => {
    if (!location.pathname.startsWith('/listing/')) trackEvent('page_view');
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `block whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-brand-50 text-brand-900' : 'text-stone-700 hover:bg-stone-100'}`;

  const links = (
    <>
      <NavLink to="/" end className={linkClass} onClick={() => setOpen(false)}>
        Find accommodation
      </NavLink>
      <NavLink to="/safety" className={linkClass} onClick={() => setOpen(false)}>
        How it works
      </NavLink>
      {profile?.role === 'provider' || profile?.role === 'admin' ? (
        <NavLink to="/provider" className={linkClass} onClick={() => setOpen(false)}>
          My listings
        </NavLink>
      ) : (
        <NavLink to="/advertise" className={linkClass} onClick={() => setOpen(false)}>
          Advertise for free
        </NavLink>
      )}
      {profile?.role === 'admin' && (
        <NavLink to="/admin" className={linkClass} onClick={() => setOpen(false)}>
          Dashboard
        </NavLink>
      )}
      {session ? (
        <button
          className="block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-stone-700 hover:bg-stone-100"
          onClick={async () => {
            setOpen(false);
            await signOut();
            navigate('/');
          }}
        >
          Sign out
        </button>
      ) : (
        <NavLink to="/login" className={linkClass} onClick={() => setOpen(false)}>
          Sign in
        </NavLink>
      )}
    </>
  );

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex">{links}</nav>
          <button
            className="rounded-lg p-2 text-stone-700 hover:bg-stone-100 md:hidden"
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2">
              <path d={open ? 'M6 6l12 12M18 6 6 18' : 'M4 7h16M4 12h16M4 17h16'} />
            </svg>
          </button>
        </div>
        {open && <nav className="space-y-1 border-t border-stone-200 px-4 py-3 md:hidden">{links}</nav>}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <Toaster />
      {!location.pathname.startsWith('/admin') && <footer className="mt-16 border-t border-stone-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 text-sm text-stone-600 md:grid-cols-3">
          <div>
            <Logo />
            <p className="mt-2">
              Verified student accommodation near your campus. Free for students. Now live around the University of
              Cape Coast.
            </p>
          </div>
          <div>
            <p className="font-semibold text-stone-900">Aframora never collects rent or deposits.</p>
            <p className="mt-1">
              Inspect the room and confirm all terms before you pay anyone. Listings are reviewed, but approval is not
              proof of ownership.
            </p>
          </div>
          <div className="space-y-1">
            <Link to="/safety" className="block hover:text-brand-800">
              Safety & how it works
            </Link>
            <Link to="/advertise" className="block hover:text-brand-800">
              List your hostel or room
            </Link>
            <Link to="/terms" className="block hover:text-brand-800">
              Terms & privacy
            </Link>
          </div>
        </div>
      </footer>}
    </div>
  );
}
