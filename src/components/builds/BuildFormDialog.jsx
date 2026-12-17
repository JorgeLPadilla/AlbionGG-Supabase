import { useEffect, useState } from 'react';
import { Globe, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { FormField } from '@/components/ui/form-field';
import { EquipmentBuilder } from './EquipmentBuilder';
import { SpellPanel } from './SpellPanel';
import { ContentTypeFields, partySizeError } from './ContentTypeFields';
import { SLOT_SPELL_KEYS } from '@/lib/albion';
import { spellsForBase } from '@/lib/catalog';
import { saveBuild } from '@/lib/builds';
import { errorText } from '@/lib/supabase';
import { useMyGuilds } from '@/lib/guilds';
import { OwnerField } from '@/components/guilds/OwnerField';

const EMPTY_META = {
  name: '',
  description: '',
  content_type: 'general',
  content_variant: null,
  party_size: null,
  is_public: false,
  guild_id: null,
};

// Crear o editar una build. initial: { id, meta, equipment, spells, spellOptions } o null.
// defaultGuildId: gremio preseleccionado al crear desde la página del gremio.
export function BuildFormDialog({ open, onOpenChange, initial, onSaved, defaultGuildId = null }) {
  const { managed } = useMyGuilds();
  const [meta, setMeta] = useState(EMPTY_META);
  const [equipment, setEquipment] = useState({});
  const [spells, setSpells] = useState({});
  const [spellOptions, setSpellOptions] = useState({});
  const [saving, setSaving] = useState(false);

  // Se rellena solo al abrir, para no perder lo que se está editando si el padre se repinta.
  useEffect(() => {
    if (!open) return;
    setMeta(initial?.meta ?? { ...EMPTY_META, guild_id: defaultGuildId });
    setEquipment(initial?.equipment ?? {});
    setSpells(initial?.spells ?? {});
    setSpellOptions(initial?.spellOptions ?? {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const loadSpells = (item) => {
    if (!SLOT_SPELL_KEYS[item.slot] || spellOptions[item.base_id]) return;
    spellsForBase(item.base_id)
      .then((opts) => setSpellOptions((prev) => ({ ...prev, [item.base_id]: opts })))
      .catch((e) => toast.error(errorText(e)));
  };

  const selectItem = (slot, item) => {
    const prevBase = equipment[slot]?.item?.base_id;
    setEquipment((prev) => {
      const next = { ...prev, [slot]: { item, enchantment: Math.min(prev[slot]?.enchantment ?? 0, item.max_enchantment) } };
      if (slot === 'mainhand' && item.two_handed) delete next.offhand;
      return next;
    });
    setSpells((prev) => {
      const next = { ...prev };
      if (prevBase !== item.base_id) delete next[slot];
      if (slot === 'mainhand' && item.two_handed) delete next.offhand;
      return next;
    });
    loadSpells(item);
  };

  const setEnchant = (slot, enchantment) =>
    setEquipment((prev) => ({ ...prev, [slot]: { ...prev[slot], enchantment } }));

  const clearSlot = (slot) => {
    setEquipment(({ [slot]: _, ...rest }) => rest);
    setSpells(({ [slot]: _, ...rest }) => rest);
  };

  const toggleSpell = (slot, key, spellId) =>
    setSpells((prev) => {
      const forSlot = { ...(prev[slot] ?? {}) };
      if (forSlot[key] === spellId) delete forSlot[key];
      else forSlot[key] = spellId;
      return { ...prev, [slot]: forSlot };
    });

  async function submit(e) {
    e.preventDefault();
    if (!meta.name.trim()) return toast.error('Ponle un nombre a la build');
    const sizeError = partySizeError(meta);
    if (sizeError) return toast.error(sizeError);
    setSaving(true);
    try {
      const id = await saveBuild({ id: initial?.id, meta: { ...meta, name: meta.name.trim() }, equipment, spells });
      toast.success(initial?.id ? 'Build actualizada' : 'Build creada');
      onSaved?.(id);
      onOpenChange(false);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl w-[calc(100vw-2rem)] sm:w-full max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial?.id ? 'Editar Build' : 'Nueva Build'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Nombre" required className="col-span-full">
              <Input
                placeholder="Main Tank — Maza pesada .3"
                maxLength={80}
                value={meta.name}
                onChange={(e) => setMeta({ ...meta, name: e.target.value })}
              />
            </FormField>
            <FormField label="Tipo de contenido">
              <ContentTypeFields meta={meta} onChange={(patch) => setMeta({ ...meta, ...patch })} />
            </FormField>
            {(managed.length > 0 || meta.guild_id) && (
              <FormField label="Organización" className="col-span-full">
                <OwnerField guilds={managed} value={meta.guild_id} onChange={(guild_id) => setMeta({ ...meta, guild_id })} />
              </FormField>
            )}
            <FormField label="Notas (opcional)">
              <Input
                placeholder="Descripción, tips..."
                maxLength={2000}
                value={meta.description}
                onChange={(e) => setMeta({ ...meta, description: e.target.value })}
              />
            </FormField>
          </div>

          <div className="flex items-center gap-3">
            <Checkbox id="is_public" checked={meta.is_public} onCheckedChange={(v) => setMeta({ ...meta, is_public: !!v })} />
            <label htmlFor="is_public" className="text-sm font-medium cursor-pointer select-none flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-primary" />
              Build pública (cualquiera con el enlace puede verla)
            </label>
          </div>

          <div className="h-px bg-border" />

          <div>
            <p className="text-sm font-semibold mb-3">Equipamiento</p>
            <EquipmentBuilder equipment={equipment} onSelect={selectItem} onEnchant={setEnchant} onClear={clearSlot} />
          </div>

          <div>
            <p className="text-sm font-semibold mb-3">Habilidades</p>
            <SpellPanel equipment={equipment} spells={spells} spellOptions={spellOptions} onToggle={toggleSpell} />
          </div>

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">Cancelar</Button>
            </DialogClose>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
