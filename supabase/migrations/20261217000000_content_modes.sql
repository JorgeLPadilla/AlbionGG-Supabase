-- Modos de contenido nuevos, con submodo (Mists solo/dúo, Hellgate 1v1/2v2/5v5)
-- y cantidad de jugadores para ZvZ.
--
-- Pégalo completo en el SQL Editor de Supabase y dale a Run. Se puede correr una sola vez.

begin;

-- 1. Modos -------------------------------------------------------------------
alter table public.builds drop constraint if exists builds_content_type_check;

-- Modos que desaparecen: small scale y ganking pasan a mundo abierto; mazmorra corrupta a general.
update public.builds
   set content_type = case content_type
                          when 'smallscale' then 'open_world'
                          when 'ganking'    then 'open_world'
                          when 'corrupted'  then 'general'
                          else content_type
                      end
 where content_type in ('smallscale', 'ganking', 'corrupted');

alter table public.builds
    add constraint builds_content_type_check check (content_type in
        ('general','mists','zvz','avalon','pve','arena','hellgate','open_world'));

-- 2. Submodo y jugadores -----------------------------------------------------
alter table public.builds
    add column content_variant text,
    add column party_size      smallint;

alter table public.builds
    add constraint builds_content_variant_check check (
        content_variant is null
        or (content_type = 'mists'    and content_variant in ('solo','duo'))
        or (content_type = 'hellgate' and content_variant in ('1v1','2v2','5v5'))
    ),
    add constraint builds_party_size_check check (
        party_size is null
        or (content_type = 'zvz' and party_size between 2 and 300)
    );

-- 3. save_build guarda también content_variant y party_size -------------------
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
    v_bad     text;
begin
    if v_uid is null then
        raise exception 'Debes iniciar sesión para guardar builds.' using errcode = '28000';
    end if;

    -- Datos generales -------------------------------------------------------
    if v_id is null then
        insert into public.builds (owner_id, name, description, content_type, content_variant, party_size, is_public)
        values (
            v_uid,
            trim(p_build ->> 'name'),
            nullif(trim(p_build ->> 'description'), ''),
            v_type,
            v_variant,
            v_size,
            coalesce((p_build ->> 'is_public')::boolean, false)
        )
        returning id into v_id;
    else
        update public.builds
           set name            = trim(p_build ->> 'name'),
               description     = nullif(trim(p_build ->> 'description'), ''),
               content_type    = v_type,
               content_variant = v_variant,
               party_size      = v_size,
               is_public       = coalesce((p_build ->> 'is_public')::boolean, false)
         where id = v_id and owner_id = v_uid;

        if not found then
            raise exception 'La build no existe o no es tuya.' using errcode = '42501';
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

commit;
