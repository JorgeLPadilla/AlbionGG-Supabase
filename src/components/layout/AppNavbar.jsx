import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bookmark, ChefHat, ChevronDown, Clock, Crosshair, Download, Eye, Globe, Map as MapIcon, MapPin, LogIn, LogOut, Radar, Shield, Swords, TreePalm, User, Users, UsersRound } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { ThemeSwitcher } from '@/components/ui/ThemeSwitcher';
import { cn } from '@/lib/utils';
import { installApp, useCanInstall } from '@/lib/pwa';

function useUtcClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}`;
}

const inMists = (path) => path === '/killboard' || path.startsWith('/killboard/');

export function AppNavbar() {
  const { user, username } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const ref = useRef(null);
  const userMenuRef = useRef(null);
  const utcTime = useUtcClock();
  const canInstall = useCanInstall();

  const mine = (items) => (user ? items : []);
  const mistsItems = [
    { to: '/killboard/radar', icon: Radar, label: 'Radar de dúos', short: 'Radar' },
    ...mine([
      { to: '/killboard/rastreados', icon: Eye, label: 'Jugadores rastreados', short: 'Rastreados' },
      { to: '/killboard/prerastreados', icon: Bookmark, label: 'Pre-rastreados', short: 'Pre-rastreados' },
    ]),
    { to: '/killboard', icon: Crosshair, label: 'Killboard', short: 'Killboard' },
  ];
  const sections = [
    { title: 'Duo Mists', items: mistsItems },
    {
      title: 'Builds y gremios',
      items: [
        ...mine([
          { to: '/mis-builds', icon: Swords, label: 'Mis Builds' },
          { to: '/composiciones', icon: Users, label: 'Mis Composiciones' },
          { to: '/gremios', icon: Shield, label: 'Mis Gremios' },
        ]),
        { to: '/', icon: Globe, label: 'Builds públicas' },
        { to: '/composiciones/publicas', icon: UsersRound, label: 'Composiciones públicas' },
      ],
    },
    {
      title: 'Economía y mapas',
      items: [
        ...mine([{ to: '/islas', icon: TreePalm, label: 'Mis Islas' }]),
        { to: '/crafteo', icon: ChefHat, label: 'Crafteo' },
        { to: '/bonos', icon: MapPin, label: 'Bonos de ciudad' },
        { to: '/avalon', icon: MapIcon, label: 'Ávalon' },
      ],
    },
  ];
  const navItems = sections.flatMap((s) => s.items);
  const mists = inMists(location.pathname);

  // La sección activa es la de ruta más larga que coincida (/composiciones/publicas gana a /composiciones).
  const matches = (to) =>
    to === '/' ? location.pathname === '/' : location.pathname === to || location.pathname.startsWith(`${to}/`);
  const activeItem = [...navItems].sort((a, b) => b.to.length - a.to.length).find((item) => matches(item.to));
  const isActive = (to) => activeItem?.to === to;
  const active = activeItem ?? navItems[0];
  const ActiveIcon = active.icon;

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const logout = () => supabase.auth.signOut().then(() => navigate('/'));

  return (
    <header className="h-14 shrink-0 border-b border-border bg-sidebar flex items-center gap-2 sm:gap-3 px-3 sm:px-6">
      <Link to={user ? '/mis-builds' : '/'} className="text-xl font-bold text-primary tracking-tight mr-1 shrink-0">
        AlbionGG
      </Link>

      {/* Menú de secciones */}
      <div ref={ref} className="relative shrink-0">
        <button
          onClick={() => setOpen((o) => !o)}
          className={cn(
            'flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 rounded-md text-sm font-medium transition-colors border',
            open
              ? 'border-primary/40 bg-primary/10 text-primary'
              : 'border-border/60 bg-accent/40 text-foreground hover:border-primary/30 hover:bg-accent hover:text-foreground',
          )}
        >
          <ActiveIcon className="h-4 w-4 shrink-0 text-primary" />
          <span className="hidden sm:inline max-w-[180px] truncate">{mists ? 'Duo Mists' : active.label}</span>
          <ChevronDown className={cn('h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 shrink-0', open && 'rotate-180')} />
        </button>

        {open && (
          <div className="absolute left-0 top-full mt-1.5 z-[200] bg-card border border-border rounded-lg shadow-xl py-1 min-w-[210px] max-h-[calc(100vh-4rem)] overflow-y-auto">
            {sections.map((section, i) => (
              <div key={section.title} className={cn(i > 0 && 'mt-1 border-t border-border pt-1')}>
                <p className="px-3 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/70">{section.title}</p>
            {section.items.map(({ to, icon: Icon, label }) => (
              <button
                key={to}
                onClick={() => {
                  navigate(to);
                  setOpen(false);
                }}
                className={cn(
                  'flex items-center gap-2.5 w-full px-3 py-2 text-sm transition-colors text-left',
                  isActive(to) ? 'text-primary bg-primary/10 font-medium' : 'text-muted-foreground hover:text-foreground hover:bg-accent',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {label}
                {isActive(to) && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-primary" />}
              </button>
            ))}
              </div>
            ))}
            {canInstall && (
              <div className="mt-1 border-t border-border pt-1">
                <button
                  onClick={() => {
                    setOpen(false);
                    installApp();
                  }}
                  className="flex items-center gap-2.5 w-full px-3 py-2 text-sm font-medium text-left text-primary transition-colors hover:bg-primary/10"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  Instalar app
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Dentro del módulo, sus pestañas van aquí para no quitarle alto a la página. Fuera, un acceso directo. */}
      {mists ? (
        <nav className="flex items-center gap-0.5 min-w-0 overflow-x-auto">
          {mistsItems.map(({ to, icon: Icon, label, short }) => (
            <Link
              key={to}
              to={to}
              title={label}
              className={cn(
                'flex items-center gap-1.5 shrink-0 rounded-md px-2.5 py-1.5 text-sm transition-colors',
                isActive(to) ? 'bg-primary/15 text-primary font-semibold' : 'text-muted-foreground hover:text-foreground hover:bg-accent',
              )}
            >
              <Icon className="h-4 w-4" />
              <span className="hidden xl:inline">{short}</span>
            </Link>
          ))}
        </nav>
      ) : (
        <Link
          to="/killboard/radar"
          title="Radar, rastreados y killboard"
          className="hidden md:flex items-center gap-1.5 shrink-0 rounded-md px-2.5 py-1.5 text-sm text-muted-foreground hover:text-primary hover:bg-accent transition-colors"
        >
          <Radar className="h-4 w-4" />
          Duo Mists
        </Link>
      )}

      {/* Reloj UTC (hora del servidor de Albion) */}
      <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-md bg-primary/10 border border-primary/30 shrink-0">
        <Clock className="h-4 w-4 text-primary shrink-0" />
        <span className="text-base font-mono font-extrabold text-primary tabular-nums leading-none tracking-tight">{utcTime}</span>
        <span className="text-sm font-bold text-primary/70 leading-none">UTC</span>
      </div>

      <div className="ml-auto flex items-center gap-2">
        {!user ? (
          <>
            <ThemeSwitcher direction="down" />
            <Button size="sm" asChild className="h-8">
              <Link to="/login">
                <LogIn className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Iniciar sesión</span>
              </Link>
            </Button>
          </>
        ) : (
          <>
            {/* Escritorio */}
            <div className="hidden sm:flex items-center gap-2">
              <p className="text-sm font-medium text-foreground leading-none">{username}</p>
              <ThemeSwitcher direction="down" />
              <Button
                variant="ghost"
                size="icon"
                onClick={logout}
                title="Cerrar sesión"
                className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>

            {/* Móvil */}
            <div ref={userMenuRef} className="relative sm:hidden">
              <button
                onClick={() => setUserMenuOpen((o) => !o)}
                className="h-8 w-8 rounded-full bg-primary/15 border border-primary/30 flex items-center justify-center text-sm font-bold text-primary"
              >
                {username?.[0]?.toUpperCase() ?? <User className="h-4 w-4" />}
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 top-full mt-2 z-[200] bg-card border border-border rounded-lg shadow-xl py-1 min-w-[200px]">
                  <div className="px-3 py-2.5 border-b border-border">
                    <p className="text-sm font-semibold text-foreground leading-none">{username}</p>
                  </div>
                  <div className="border-b border-border">
                    <ThemeSwitcher direction="down" variant="row" />
                  </div>
                  <button
                    onClick={() => {
                      logout();
                      setUserMenuOpen(false);
                    }}
                    className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-destructive hover:bg-destructive/10 transition-colors"
                  >
                    <LogOut className="h-4 w-4 shrink-0" />
                    Cerrar sesión
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </header>
  );
}
