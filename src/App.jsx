import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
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
import GuildsPage from '@/pages/GuildsPage';
import GuildDetailPage from '@/pages/GuildDetailPage';
import JoinGuildPage from '@/pages/JoinGuildPage';
import { RadarProvider } from '@/components/killboard/RadarProvider';
import { MistsLayout } from '@/components/layout/MistsLayout';
import KillboardPage from '@/pages/KillboardPage';
import TrackedPlayersPage from '@/pages/TrackedPlayersPage';
import RadarPage from '@/pages/RadarPage';
import ScoutedPage from '@/pages/ScoutedPage';
import IslandsPage from '@/pages/IslandsPage';
import IslandDetailPage from '@/pages/IslandDetailPage';
import CraftingPage from '@/pages/CraftingPage';
import CityBonusesPage from '@/pages/CityBonusesPage';
import AvalonMapsPage from '@/pages/AvalonMapsPage';

// Página a la que volver después de iniciar sesión (p. ej. un enlace de invitación).
const AFTER_LOGIN = 'albion-after-login';

function PageLoader() {
  return (
    <div className="flex h-full items-center justify-center py-24">
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
    </div>
  );
}

function RequireUser({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader />;
  if (user) return children;
  sessionStorage.setItem(AFTER_LOGIN, location.pathname + location.search);
  return <Navigate to="/login" replace />;
}

function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (!user) return children;
  const next = sessionStorage.getItem(AFTER_LOGIN);
  sessionStorage.removeItem(AFTER_LOGIN);
  return <Navigate to={next || '/mis-builds'} replace />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <StarField />
        <Toaster theme="dark" position="top-right" richColors />
        {/* Por encima de las rutas: el radar conserva lo cargado al pasar por cualquier otra sección. */}
        <RadarProvider>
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
            <Route path="/gremios" element={<RequireUser><GuildsPage /></RequireUser>} />
            <Route path="/gremios/:id" element={<RequireUser><GuildDetailPage /></RequireUser>} />
            <Route path="/unirse/:code" element={<RequireUser><JoinGuildPage /></RequireUser>} />
            {/* Módulo Duo Mists: comparte la barra y el panel de perfil rápido. */}
            <Route element={<MistsLayout />}>
              <Route path="/killboard" element={<KillboardPage />} />
              <Route path="/killboard/rastreados" element={<RequireUser><TrackedPlayersPage /></RequireUser>} />
              <Route path="/killboard/radar" element={<RadarPage />} />
              <Route path="/killboard/prerastreados" element={<RequireUser><ScoutedPage /></RequireUser>} />
              <Route path="/killboard/:server/:playerId" element={<KillboardPage />} />
            </Route>
            <Route path="/crafteo" element={<CraftingPage />} />
            <Route path="/bonos" element={<CityBonusesPage />} />
            <Route path="/avalon" element={<AvalonMapsPage />} />
            <Route path="/islas" element={<RequireUser><IslandsPage /></RequireUser>} />
            <Route path="/islas/:id" element={<RequireUser><IslandDetailPage /></RequireUser>} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </RadarProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
