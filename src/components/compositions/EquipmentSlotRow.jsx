import { ItemIcon } from '@/components/builds/ItemIcon';
import { SLOT_LABEL } from '@/lib/albion';

// Fila de equipo como en el AlbionGG original: equipo a la izquierda, montura y consumibles a la derecha.
const LEFT = ['mainhand', 'offhand', 'head', 'armor', 'shoes', 'cape'];
const RIGHT = ['mount', 'food', 'potion'];

export function EquipmentSlotRow({ equipment = {}, size = 44 }) {
  const weapon = equipment.mainhand;
  const twoHanded = Boolean(weapon?.item?.two_handed);

  const render = (slot) => {
    const locked = slot === 'offhand' && twoHanded;
    const entry = locked ? weapon : equipment[slot];
    return (
      <ItemIcon
        key={slot}
        slot={slot}
        itemId={entry?.item?.id}
        tier={locked ? null : entry?.item?.tier}
        enchantment={locked ? 0 : (entry?.enchantment ?? 0)}
        size={size}
        tooltip={entry?.item?.name_es ?? SLOT_LABEL[slot]}
        className={locked ? 'opacity-30' : undefined}
      />
    );
  };

  return (
    <div className="flex items-center justify-between gap-3 w-full">
      <div className="flex gap-1 items-center flex-wrap">{LEFT.map(render)}</div>
      <div className="flex gap-1 items-center">{RIGHT.map(render)}</div>
    </div>
  );
}
