import { Lock } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { itemImage } from '@/lib/albion';
import { cn } from '@/lib/utils';

const SLOT_FALLBACK = {
  mainhand: 'W',
  offhand: 'OH',
  head: 'H',
  armor: 'P',
  shoes: 'B',
  cape: 'Cp',
  bag: 'Bg',
  mount: 'M',
  food: 'F',
  potion: 'Po',
};

const TIER_COLOR = {
  4: '#60a5fa',
  5: '#f87171',
  6: '#fb923c',
  7: '#facc15',
  8: '#ffffff',
};

// Dónde pintar el tooltip de un elemento.
export function tooltipAnchor(el) {
  const r = el.getBoundingClientRect();
  return { el, cx: r.left + r.width / 2, top: r.top, bottom: r.bottom };
}

export function ItemTooltip({ text, anchor, onClose }) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;

  // Si la lista se reordena o la página se desplaza bajo el mouse, el navegador puede no avisar con
  // onMouseLeave y el tooltip se quedaría abierto: mientras se ve, se comprueba que siga en su sitio.
  useEffect(() => {
    if (!anchor) return undefined;
    const { el } = anchor;
    const t = setInterval(() => {
      const moved = Math.abs(el.getBoundingClientRect().top - anchor.top) > 12;
      if (moved || !el.isConnected || !el.matches(':hover')) close.current();
    }, 150);
    return () => clearInterval(t);
  }, [anchor]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !anchor) return;
    const { width: tw, height: th } = el.getBoundingClientRect();
    let left = anchor.cx - tw / 2;
    let top = anchor.bottom + 8;
    if (left + tw > window.innerWidth - 8) left = window.innerWidth - 8 - tw;
    if (left < 8) left = 8;
    if (top + th > window.innerHeight - 8) top = anchor.top - th - 8;
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.visibility = 'visible';
  }, [anchor]);

  if (!anchor || !text) return null;

  return createPortal(
    <div
      ref={ref}
      style={{ position: 'fixed', left: anchor.cx, top: anchor.bottom + 8, visibility: 'hidden', zIndex: 9999 }}
      className="px-2.5 py-1.5 rounded-md bg-neutral-900 border border-neutral-700 text-xs font-semibold text-white whitespace-nowrap shadow-xl pointer-events-none"
    >
      {text}
    </div>,
    document.body,
  );
}

// Icono de un ítem con el render oficial de Albion (calidad 4) y la etiqueta T8.x.
export function ItemIcon({
  itemId,
  tier,
  slot,
  enchantment = 0,
  size = 44,
  locked = false,
  selected = false,
  showTier = true,
  fluid = false, // ocupa el ancho de su contenedor en vez de `size`
  onClick,
  className,
  tooltip,
}) {
  const [failed, setFailed] = useState(false);
  const [anchor, setAnchor] = useState(null);
  const rootRef = useRef(null);

  const src = itemId ? itemImage(itemId, enchantment, size > 64 ? 128 : 64) : null;
  const tierFontSize = Math.max(8, Math.round(size / 6));
  const tierLabel = showTier && tier && !locked ? `T${tier}${enchantment > 0 ? `.${enchantment}` : ''}` : null;

  const onEnter = useCallback(() => {
    if (!tooltip || !rootRef.current) return;
    setAnchor(tooltipAnchor(rootRef.current));
  }, [tooltip]);

  return (
    <div
      ref={rootRef}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => e.key === 'Enter' && onClick() : undefined}
      onMouseEnter={onEnter}
      onMouseLeave={() => setAnchor(null)}
      onClick={onClick}
      className={cn('relative select-none shrink-0', onClick && 'cursor-pointer', className)}
      style={fluid ? { width: '100%', aspectRatio: '1' } : { width: size, height: size }}
    >
      <ItemTooltip text={tooltip} anchor={anchor} onClose={() => setAnchor(null)} />

      <div
        className={cn(
          'absolute inset-0 flex items-center justify-center rounded bg-muted/40 border border-border overflow-hidden',
          selected && 'border-primary ring-1 ring-primary/30 bg-primary/10',
          onClick && 'hover:border-primary/40 hover:bg-muted/60 transition-all',
        )}
      >
        {src && !failed ? (
          <img
            key={src}
            src={src}
            alt=""
            draggable={false}
            loading="lazy"
            className="object-contain pointer-events-none"
            style={{ width: '100%', height: '100%', opacity: locked ? 0.25 : 1 }}
            onError={() => setFailed(true)}
          />
        ) : (
          <span className="text-[10px] font-mono text-muted-foreground/60 pointer-events-none">
            {SLOT_FALLBACK[slot] ?? '?'}
          </span>
        )}

        {locked && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <Lock className="h-3 w-3 text-muted-foreground/50" />
          </div>
        )}

        {tierLabel && (
          <span
            className="absolute bottom-0 right-0 font-bold bg-black/75 pointer-events-none rounded-tl-sm"
            style={{
              fontSize: tierFontSize,
              lineHeight: `${tierFontSize + 4}px`,
              padding: `0 ${Math.round(tierFontSize * 0.3)}px`,
              color: TIER_COLOR[tier] ?? '#9ca3af',
            }}
          >
            {tierLabel}
          </span>
        )}
      </div>
    </div>
  );
}
