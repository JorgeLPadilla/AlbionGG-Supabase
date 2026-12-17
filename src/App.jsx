import { Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from '@/lib/auth';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { StarField } from '@/components/ui/StarField';
import { AppLayout } from '@/components/layout/AppLayout';
import BuildsPage from '@/pages/BuildsPage';
import BuildDetailPage from '@/pages/BuildDetailPage';
import LoginPage from '@/pages/LoginPage';
import RegisterPage from '@/pages/RegisterPage';
import CompositionsPage from '@/pages/CompositionsPage';
import CompositionDetailPage from '@/pages/CompositionDetailPage';

function PageLoader() {
  return (
    <div className="flex h-full items-center justify-center py-24">
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
    </div>
  );
}

function RequireUser({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  return user ? children : <Navigate to="/login" replace />;
}

function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  return user ? <Navigate to="/mis-builds" replace /> : children;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <StarField />
        <Toaster theme="dark" position="top-right" richColors />
        <Routes>
          <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
          <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
          <Route element={<AppLayout />}>
            <Route path="/" element={<BuildsPage mode="public" />} />
            <Route path="/mis-builds" element={<RequireUser><BuildsPage mode="mine" /></RequireUser>} />
            {/* Ruta de la versión anterior: ahora se crea desde "Mis Builds". */}
            <Route path="/builds/nueva" element={<Navigate to="/mis-builds?nueva=1" replace />} />
            <Route path="/builds/:id" element={<BuildDetailPage />} />
            <Route path="/composiciones" element={<RequireUser><CompositionsPage mode="mine" /></RequireUser>} />
            <Route path="/composiciones/publicas" element={<CompositionsPage mode="public" />} />
            <Route path="/composiciones/:id" element={<CompositionDetailPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </ThemeProvider>
  );
}
