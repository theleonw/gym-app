import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createHashRouter, Navigate, RouterProvider } from 'react-router';
import { envResult } from '@/core/config/env';
import { DiagnosticsPage } from '@/features/settings/pages/DiagnosticsPage';
import { ConfigErrorScreen } from './ConfigErrorScreen';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: 'offlineFirst',
      staleTime: 60_000,
      gcTime: 24 * 60 * 60_000,
      retry: 2,
      refetchOnWindowFocus: false,
    },
    mutations: { networkMode: 'offlineFirst', retry: 0 },
  },
});

// Hash router: funciona igual en el WebView de Capacitor y en el navegador sin configurar el servidor.
// Las rutas de cada módulo se agregan aquí en el Bloque 4.
const router = createHashRouter([
  { path: '/', element: <Navigate to="/settings/diagnostics" replace /> },
  { path: '/settings/diagnostics', element: <DiagnosticsPage /> },
  { path: '*', element: <Navigate to="/" replace /> },
]);

export function App() {
  if (!envResult.ok) return <ConfigErrorScreen issues={envResult.issues} />;
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
