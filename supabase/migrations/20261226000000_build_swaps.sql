-- Swaps de una build: piezas alternativas por ranura (hasta 3), con el motivo y sus hechizos.
-- La montura y la bolsa no llevan swaps.
--
-- Requiere la migración 20261225000000_pvp_pve.sql.
-- Pégalo completo en el SQL Editor de Supabase y dale a Run. Se puede correr una sola vez.

begin;

create table public.build_swaps (
    build_id     uuid not null references public.builds (id) on delete cascade,
    slot         text not null check (slot in
                   ('mainhand','offhand','head','armor','shoes','cape','food','potion')),
    position     smallint not null check (position between 1 and 3),
    item_id      text not null references public.items (id),
    enchantment  smallint not null default 0 check (enchantment between 0 and 4),
    note         text check (note is null or char_length(note) <= 200),
    spells       jsonb not null default '{}'::jsonb,   -- { "D": "id del hechizo" }
    primary key (build_id, slot, position)
);

alter table public.build_swaps enable row level security;

create policy "ver swaps" on public.build_swaps for select to anon, authenticated
    using (public.can_view_build(build_id));
create policy "editar swaps" on public.build_swaps for all to authenticated
    using (public.can_edit_build(build_id)) with check (public.can_edit_build(build_id));

grant select on public.build_swaps to anon, authenticated;
grant insert, update, delete on public.build_swaps to authenticated;

-- Igual a la anterior, más los swaps.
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

    -- Swaps -----------------------------------------------------------------
    -- Si no vienen en la petición (una pestaña con la versión anterior), se conservan.
    if p_build ? 'swaps' then
        delete from public.build_swaps where build_id = v_id;

        drop table if exists pg_temp._swaps;
        create temp table _swaps on commit drop as
        select x.slot, x.item_id, coalesce(x.enchantment, 0)::smallint as enchantment,
               nullif(trim(x.note), '') as note, coalesce(x.spells, '{}'::jsonb) as spells,
               row_number() over (partition by x.slot order by x.n)::smallint as position
          from rows from (
                   jsonb_to_recordset(coalesce(p_build -> 'swaps', '[]'::jsonb))
                       as (slot text, item_id text, enchantment smallint, note text, spells jsonb)
               ) with ordinality as x(slot, item_id, enchantment, note, spells, n);

        select string_agg(format('%s (%s)', s.item_id, s.slot), ', ') into v_bad
          from _swaps s
          left join public.items c on c.id = s.item_id
         where c.id is null or c.slot <> s.slot;
        if v_bad is not null then
            raise exception 'Swaps que no existen o no van en esa ranura: %', v_bad using errcode = '22023';
        end if;

        select string_agg(format('%s@%s (máximo @%s)', s.item_id, s.enchantment, c.max_enchantment), ', ') into v_bad
          from _swaps s
          join public.items c on c.id = s.item_id
         where s.enchantment > c.max_enchantment or s.enchantment < 0;
        if v_bad is not null then
            raise exception 'Encantamiento no válido: %', v_bad using errcode = '22023';
        end if;

        if exists (select 1 from _swaps where position > 3) then
            raise exception 'Máximo 3 swaps por ranura.' using errcode = '22023';
        end if;

        if exists (select 1 from _swaps where jsonb_typeof(spells) <> 'object') then
            raise exception 'Hechizos de swap no válidos.' using errcode = '22023';
        end if;

        select string_agg(format('%s %s=%s', s.slot, k.key, k.value), ', ') into v_bad
          from _swaps s
          cross join lateral jsonb_each_text(s.spells) k
          join public.items c on c.id = s.item_id
          left join public.item_spells a
                 on a.base_id = c.base_id and a.spell_key = k.key and a.spell_id = k.value
         where a.spell_id is null;
        if v_bad is not null then
            raise exception 'Hechizos que ese swap no puede usar: %', v_bad using errcode = '22023';
        end if;

        insert into public.build_swaps (build_id, slot, position, item_id, enchantment, note, spells)
        select v_id, slot, position, item_id, enchantment, note, spells from _swaps;
    end if;

    return v_id;
end;
$$;

commit;
