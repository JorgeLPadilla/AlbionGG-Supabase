import { ItemIcon } from '@/components/builds/ItemIcon';
import { SLOT_LABEL } from '@/lib/albion';
import { ROLE_BY_ID } from '@/lib/compositions';
import { ROLE_ICON } from './RoleTag';

// Hasta 7 jugadores se ve el set de cada uno; con más, solo las armas.
export const MAX_FULL_SETS = 7;
const SET_SLOTS = ['mainhand', 'offhand', 'head', 'armor', 'shoes'];

// Columnas para que las armas llenen el ancho: la última fila lo más completa posible y,
// si empatan, cerca de 10 por fila.
export function weaponColumns(count) {
  if (count <= 12) return count;
  let best = 10;
  let bestScore = Infinity;
  for (let cols = 8; cols <= 12; cols++) {
    const score = ((cols - (count % cols)) % cols) * 2 + Math.abs(cols - 10);
    if (score < bestScore) [best, bestScore] = [cols, score];
  }
  return best;
}

function SetIcons({ state }) {
  const weapon = state?.equipment.mainhand;
  return (
    <div className="grid grid-cols-5 gap-1">
      {SET_SLOTS.map((slot) => {
        const ghost = slot === 'offhand' && Boolean(weapon?.item?.two_handed);
        const entry = ghost ? weapon : state?.equipment[slot];
        return (
          <ItemIcon
            key={slot}
            fluid
            slot={slot}
            itemId={entry?.item?.id}
            tier={ghost ? null : entry?.item?.tier}
            enchantment={ghost ? 0 : (entry?.enchantment ?? 0)}
            tooltip={ghost ? `${entry.item.name_es}: arma a dos manos` : (entry?.item?.name_es ?? SLOT_LABEL[slot])}
            className={ghost ? 'opacity-30' : undefined}
          />
        );
      })}
    </div>
  );
}

const weaponName = (entry, state) =>
  state?.equipment.mainhand?.item?.name_es ?? (entry.build_id ? 'Sin arma' : 'Sin build');

// Jugadores de una composición dentro de su tarjeta.
export function CompositionPlayers({ entries, states }) {
  const count = entries.length;

  if (count > MAX_FULL_SETS) {
    const width = `${100 / weaponColumns(count)}%`;
    return (
      <div className="-m-0.5 flex flex-wrap justify-center">
        {entries.map((e) => {
          const w = states?.[e.build_id]?.equipment.mainhand;
          const role = ROLE_BY_ID[e.role] ?? {};
          return (
            <div key={e.id} className="p-0.5" style={{ width }}>
              <div className="rounded overflow-hidden" style={{ borderBottom: `2px solid ${role.color}` }}>
                <ItemIcon
                  fluid
                  slot="mainhand"
                  itemId={w?.item?.id}
                  tier={w?.item?.tier}
                  enchantment={w?.enchantment ?? 0}
                  tooltip={`${role.label}: ${weaponName(e, states?.[e.build_id])}`}
                />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  // De 1 a 3 jugadores: una fila por jugador, con su nombre de arma al lado.
  const wide = count <= 3;
  return (
    <div className={wide ? 'space-y-2' : '-m-1 flex flex-wrap justify-center'}>
      {entries.map((e) => {
        const role = ROLE_BY_ID[e.role] ?? {};
        const Icon = ROLE_ICON[e.role];
        const state = states?.[e.build_id];
        const box = { background: role.bg, borderLeft: `3px solid ${role.color}` };
        const label = (
          <span className="flex items-center gap-1 text-xs font-bold" style={{ color: role.color }}>
            {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
            {role.label}
          </span>
        );
        if (wide) {
          return (
            <div key={e.id} className="flex items-center gap-3 rounded-lg p-2" style={box}>
              <div className="w-[62%] max-w-[300px] shrink-0">
                <SetIcons state={state} />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                {label}
                <p className="text-sm font-semibold leading-tight line-clamp-2">{weaponName(e, state)}</p>
                {e.builds?.name && <p className="text-xs text-muted-foreground truncate">{e.builds.name}</p>}
              </div>
            </div>
          );
        }
        return (
          <div key={e.id} className="w-full sm:w-1/2 p-1">
            <div className="rounded-lg p-1.5 space-y-1" style={box}>
              <div className="flex items-center gap-2 min-w-0">
                <span className="shrink-0">{label}</span>
                <span className="text-xs text-muted-foreground truncate">{weaponName(e, state)}</span>
              </div>
              <SetIcons state={state} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
