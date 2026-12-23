import { Outlet, useLocation } from 'react-router-dom';
import { AppNavbar } from './AppNavbar';
import { IslandAlerts } from '@/components/islands/IslandAlerts';

function AppFooter() {
  return (
    <footer className="shrink-0 border-t border-border/50 bg-sidebar px-4 py-2.5 flex items-center justify-center text-[11px] text-muted-foreground/60">
      <span>© 2026 AlbionGG · No afiliado con Sandbox Interactive ni Albion Online</span>
    </footer>
  );
}

export function AppLayout() {
  // El radar ocupa toda la pantalla: sin pie de página.
  const fullScreen = useLocation().pathname === '/killboard/radar';
  return (
    <div className="flex flex-col h-screen">
      <AppNavbar />
      <IslandAlerts />
      <main className="flex-1 overflow-y-auto overflow-x-hidden">
        <Outlet />
      </main>
      {!fullScreen && <AppFooter />}
    </div>
  );
}
