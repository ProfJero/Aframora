import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import Layout from './components/Layout';
import { RequireAuth, Spinner } from './components/ui';
import { AuthProvider } from './lib/auth';
import Home from './pages/Home';
import ListingDetail from './pages/ListingDetail';
import { Login, ResetPassword, Signup } from './pages/Auth';
import { Advertise, NotFound, Safety, Terms } from './pages/Static';
import './index.css';

// Provider and admin screens are split out so students download less.
const ProviderDashboard = lazy(() => import('./pages/provider/Dashboard'));
const ListingEditor = lazy(() => import('./pages/provider/ListingEditor'));
const Admin = lazy(() => import('./pages/admin/Admin'));

const lazyPage = (node: React.ReactNode) => <Suspense fallback={<Spinner />}>{node}</Suspense>;

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/listing/:id', element: <ListingDetail /> },
      { path: '/login', element: <Login /> },
      { path: '/signup', element: <Signup /> },
      { path: '/reset-password', element: <ResetPassword /> },
      { path: '/advertise', element: <Advertise /> },
      { path: '/safety', element: <Safety /> },
      { path: '/terms', element: <Terms /> },
      {
        path: '/provider',
        element: <RequireAuth role={['provider', 'admin']}>{lazyPage(<ProviderDashboard />)}</RequireAuth>,
      },
      {
        path: '/provider/listings/new',
        element: <RequireAuth role={['provider', 'admin']}>{lazyPage(<ListingEditor />)}</RequireAuth>,
      },
      {
        path: '/provider/listings/:id',
        element: <RequireAuth role={['provider', 'admin']}>{lazyPage(<ListingEditor key="edit" />)}</RequireAuth>,
      },
      { path: '/admin', element: <RequireAuth role="admin">{lazyPage(<Admin />)}</RequireAuth> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  </StrictMode>,
);
