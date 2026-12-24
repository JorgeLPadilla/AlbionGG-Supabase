import { useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { QuickProfileContext } from '@/components/killboard/QuickProfile';
import { QuickProfilePanel } from '@/components/killboard/QuickProfilePanel';
import { loadItemNames } from '@/lib/itemNames';

// Módulo Duo Mists (radar, rastreados, pre-rastreados y killboard). Los datos del radar viven más arriba,
// en App, para no perderlos al pasar a otra sección.
export function MistsLayout() {
  const { pathname } = useLocation();
  const [target, setTarget] = useState(null); // { server, members }
  const enabled = !/^\/killboard(\/(americas|europe|asia)\/.*)?$/.test(pathname);

  const open = useCallback((server, members) => setTarget({ server, members }), []);
  const close = useCallback(() => setTarget(null), []);
  useEffect(() => close(), [pathname, close]);
  // Se adelanta la descarga para que el primer tooltip ya salga con nombre.
  useEffect(() => void loadItemNames().catch(() => {}), []);

  const quick = useMemo(() => ({ enabled, open, close, target }), [enabled, open, close, target]);
  return (
    <QuickProfileContext.Provider value={quick}>
      {/* En pantallas anchas el panel no tapa nada: la página se angosta para dejarle su lugar. */}
      <div className={target ? 'h-full lg:pr-[420px]' : 'h-full'}>
        <Outlet />
      </div>
      {target && <QuickProfilePanel server={target.server} members={target.members} onClose={close} />}
    </QuickProfileContext.Provider>
  );
}
