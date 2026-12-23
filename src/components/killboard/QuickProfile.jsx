import { createContext, useContext } from 'react';
import { Link } from 'react-router-dom';
import { playerPath } from '@/lib/killboard';

// Panel lateral con el perfil rápido, sin salir de la página. Lo pone MistsLayout.
export const QuickProfileContext = createContext(null);
export const useQuickProfile = () => useContext(QuickProfileContext);

// Enlace a un jugador: con clic normal abre el panel lateral; con Ctrl o clic central, su killboard en otra pestaña.
// Fuera del módulo (o viendo ya un killboard completo) es un enlace común.
export function PlayerLink({ server, player, onClick, children, ...props }) {
  const quick = useQuickProfile();
  return (
    <Link
      to={playerPath(server, player.Id)}
      onClick={(e) => {
        onClick?.(e);
        if (!quick?.enabled || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        quick.open(server, [player]);
      }}
      {...props}
    >
      {children}
    </Link>
  );
}
