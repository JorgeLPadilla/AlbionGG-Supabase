-- PvP o PvE en builds y composiciones, aparte del tipo de contenido (Avalon, por ejemplo,
-- puede ser cualquiera de los dos).
--
-- Pégalo completo en el SQL Editor de Supabase y dale a Run. Se puede correr una sola vez.

begin;

-- 1. Columna nueva ------------------------------------------------------------
-- null = sin indicar (lo guardado antes de este cambio en Avalon, Open World y General).
alter table public.builds
    add column combat text constraint builds_combat_check check (combat in ('pvp', 'pve'));
alter table public.compositions
    add column combat text constraint compositions_combat_check check (combat in ('pvp', 'pve'));

-- 2. Lo ya guardado, donde el contenido lo dice -------------------------------
-- Sin mover su fecha de modificación, que decide el orden de las listas.
alter table public.builds       disable trigger user;
alter table public.compositions disable trigger user;

update public.builds
   set combat = case when content_type = 'pve' then 'pve' else 'pvp' end
 where content_type in ('zvz', 'arena', 'hellgate', 'mists', 'pve');

update public.compositions
   set combat = case when content_type = 'pve' then 'pve' else 'pvp' end
 where content_type in ('zvz', 'arena', 'hellgate', 'mists', 'pve');

alter table public.builds       enable trigger user;
alter table public.compositions enable trigger user;

-- 3. Guardado -----------------------------------------------------------------
-- Iguales a las anteriores, más la columna combat.
create or replace function public.save_build(p_build jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_uid     uuid := auth.uid();
    v_id      uuid := nullif(p_build ->> 'id', '')::uuid;
    v_type    text := coalesce(nullif(p_build ->> 'content_type', ''), 'general');
    v_variant text := nullif(p_build ->> 'content_variant', '');
    v_size    smallint := nullif(p_build ->> 'party_size', '')::smallint;
    v_combat  text := nullif(p_build ->> 'combat', '');
    v_guild   uuid := nullif(p_build ->> 'guild_id', '')::uuid;
    v_bad     text;
begin
    if v_uid is null then
        raise exception 'Debes iniciar sesión para guardar builds.' using errcode = '28000';
    end if;

    -- Al editar sin indicar gremio, se conserva el que ya tenía.
    if v_id is not null and not (p_build ? 'guild_id') then
        select guild_id into v_guild from public.builds where id = v_id;
    end if;

    if v_guild is not null and not public.is_guild_officer(v_guild) then
        raise exception 'Solo los líderes y oficiales del gremio pueden guardar sus builds.' using errcode = '42501';
    end if;

    -- Datos generales -------------------------------------------------------
    if v_id is null then
        insert into public.builds (owner_id, guild_id, name, description, content_type, content_variant, party_size, combat, is_public)
        values (
            v_uid,
            v_guild,
            trim(p_build ->> 'name'),
            nullif(trim(p_build ->> 'description'), ''),
            v_type,
            v_variant,
            v_size,
            v_combat,
            coalesce((p_build ->> 'is_public')::boolean, false)
        )
        returning id into v_id;
    else
        update public.builds
           set guild_id        = v_guild,
               name            = trim(p_build ->> 'name'),
               description     = nullif(trim(p_build ->> 'description'), ''),
               content_type    = v_type,
               content_variant = v_variant,
               party_size      = v_size,
               combat          = case when p_build ? 'combat' then v_combat else combat end,
               is_public       = coalesce((p_build ->> 'is_public')::boolean, false)
         where id = v_id and public.can_edit_build(v_id);

        if not found then
            raise exception 'La build no existe o no puedes editarla.' using errcode = '42501';
        end if;

        delete from public.build_items where build_id = v_id;   -- borra también sus hechizos
    end if;

    -- Equipo ----------------------------------------------------------------
    -- Por si se llama dos veces en la misma transacción
    drop table if exists pg_temp._items;
    drop table if exists pg_temp._spells;

    create temp table _items on commit drop as
    select x.slot, x.item_id, coalesce(x.enchantment, 0)::smallint as enchantment
      from jsonb_to_recordset(coalesce(p_build -> 'items', '[]'::jsonb))
           as x(slot text, item_id text, enchantment smallint);

    select string_agg(format('%s (%s)', i.item_id, i.slot), ', ') into v_bad
      from _items i
      left join public.items c on c.id = i.item_id
     where c.id is null or c.slot <> i.slot;
    if v_bad is not null then
        raise exception 'Ítems que no existen o no van en esa ranura: %', v_bad using errcode = '22023';
    end if;

    select string_agg(format('%s@%s (máximo @%s)', i.item_id, i.enchantment, c.max_enchantment), ', ') into v_bad
      from _items i
      join public.items c on c.id = i.item_id
     where i.enchantment > c.max_enchantment or i.enchantment < 0;
    if v_bad is not null then
        raise exception 'Encantamiento no válido: %', v_bad using errcode = '22023';
    end if;

    if exists (select 1 from _items i
                 join public.items c on c.id = i.item_id
                where i.slot = 'mainhand' and c.two_handed)
       and exists (select 1 from _items where slot = 'offhand') then
        raise exception 'El arma es a dos manos: no puede llevar mano secundaria.' using errcode = '22023';
    end if;

    insert into public.build_items (build_id, slot, item_id, enchantment)
    select v_id, slot, item_id, enchantment from _items;

    -- Hechizos --------------------------------------------------------------
    create temp table _spells on commit drop as
    select x.slot, x.spell_key, x.spell_id
      from jsonb_to_recordset(coalesce(p_build -> 'spells', '[]'::jsonb))
           as x(slot text, spell_key text, spell_id text);

    select string_agg(format('%s %s=%s', s.slot, s.spell_key, s.spell_id), ', ') into v_bad
      from _spells s
      left join _items i       on i.slot = s.slot
      left join public.items c on c.id = i.item_id
      left join public.item_spells a
             on a.base_id = c.base_id and a.spell_key = s.spell_key and a.spell_id = s.spell_id
     where a.spell_id is null;
    if v_bad is not null then
        raise exception 'Hechizos que ese ítem no puede usar: %', v_bad using errcode = '22023';
    end if;

    insert into public.build_spells (build_id, slot, spell_key, spell_id)
    select v_id, slot, spell_key, spell_id from _spells;

    return v_id;
end;
$$;

create or replace function public.save_composition(p_comp jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_uid  uuid := auth.uid();
    v_id   uuid := nullif(p_comp ->> 'id', '')::uuid;
    v_bad  text;
    v_guild uuid := nullif(p_comp ->> 'guild_id', '')::uuid;
begin
    if v_uid is null then
        raise exception 'Debes iniciar sesión para guardar composiciones.' using errcode = '28000';
    end if;

    if v_id is null then
        if v_guild is not null and not public.is_guild_officer(v_guild) then
            raise exception 'Solo los líderes y oficiales del gremio pueden crear sus composiciones.'
                using errcode = '42501';
        end if;

        insert into public.compositions
            (owner_id, guild_id, name, description, content_type, content_variant, party_size, combat, is_public)
        values (
            v_uid,
            v_guild,
            trim(p_comp ->> 'name'),
            nullif(trim(p_comp ->> 'description'), ''),
            coalesce(nullif(p_comp ->> 'content_type', ''), 'zvz'),
            nullif(p_comp ->> 'content_variant', ''),
            nullif(p_comp ->> 'party_size', '')::smallint,
            nullif(p_comp ->> 'combat', ''),
            coalesce((p_comp ->> 'is_public')::boolean, false)
        )
        returning id into v_id;
    else
        if not (p_comp ? 'guild_id') then
            select guild_id into v_guild from public.compositions where id = v_id;
        end if;

        if not public.can_edit_composition(v_id)
           or (v_guild is not null and not public.is_guild_officer(v_guild)) then
            raise exception 'La composición no existe o no puedes editarla.' using errcode = '42501';
        end if;

        update public.compositions
           set guild_id        = v_guild,
               name            = trim(p_comp ->> 'name'),
               description     = nullif(trim(p_comp ->> 'description'), ''),
               content_type    = coalesce(nullif(p_comp ->> 'content_type', ''), 'zvz'),
               content_variant = nullif(p_comp ->> 'content_variant', ''),
               party_size      = nullif(p_comp ->> 'party_size', '')::smallint,
               combat          = case when p_comp ? 'combat' then nullif(p_comp ->> 'combat', '') else combat end,
               is_public       = coalesce((p_comp ->> 'is_public')::boolean, false)
         where id = v_id;

        delete from public.composition_entries where composition_id = v_id;
    end if;

    drop table if exists pg_temp._entries;
    create temp table _entries on commit drop as
    select x.role, nullif(x.build_id, '')::uuid as build_id,
           coalesce(x.quantity, 1)::smallint as quantity,
           nullif(trim(x.notes), '') as notes,
           (n - 1)::smallint as sort_order
      from rows from (
               jsonb_to_recordset(coalesce(p_comp -> 'entries', '[]'::jsonb))
                   as (role text, build_id text, quantity smallint, notes text)
           ) with ordinality as x(role, build_id, quantity, notes, n);

    select string_agg(e.build_id::text, ', ') into v_bad
      from _entries e
     where e.build_id is not null and not public.can_view_build(e.build_id);
    if v_bad is not null then
        raise exception 'Builds que no existen o que no puedes ver: %', v_bad using errcode = '22023';
    end if;

    -- Las builds de un gremio solo pueden usarse en composiciones de ese mismo gremio.
    select string_agg(b.name, ', ') into v_bad
      from _entries e
      join public.builds b on b.id = e.build_id
     where b.guild_id is not null and b.guild_id is distinct from v_guild;
    if v_bad is not null then
        raise exception 'Estas builds son de un gremio y solo pueden usarse en sus composiciones: %', v_bad using errcode = '22023';
    end if;

    insert into public.composition_entries (composition_id, role, build_id, quantity, notes, sort_order)
    select v_id, role, build_id, quantity, notes, sort_order from _entries;

    return v_id;
end;
$$;

commit;
