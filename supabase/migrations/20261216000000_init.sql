-- =============================================================================
-- AlbionGG (Supabase) — esquema inicial
--
-- Catálogo (items, spells, item_spells): lo llena scripts/import-catalog.mjs con
-- los datos oficiales de ao-data/ao-bin-dumps. Es de solo lectura para la app.
--
-- Builds (builds, build_items, build_spells): las crea cada usuario. Se guardan
-- solo con la función save_build(), que valida las reglas del juego.
--
-- Cómo aplicarlo: pega este archivo en Supabase → SQL Editor → Run.
-- =============================================================================


-- ---------------------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------------------

create table public.items (
    id               text primary key,                 -- id oficial, p. ej. T8_MAIN_SWORD
    base_id          text not null,                    -- sin el tier: MAIN_SWORD
    tier             smallint not null check (tier between 1 and 8),
    slot             text not null check (slot in
                       ('mainhand','offhand','head','armor','shoes','cape','bag','mount','food','potion')),
    category         text,                             -- shopsubcategory1 (sword, plate_armor…)
    subcategory      text,                             -- shopsubcategory2
    two_handed       boolean not null default false,
    max_enchantment  smallint not null default 0 check (max_enchantment between 0 and 4),
    item_power       integer,
    name_es          text,
    name_en          text,
    updated_at       timestamptz not null default now()
);

create index items_slot_tier_idx on public.items (slot, tier);
create index items_base_idx      on public.items (base_id);

comment on table public.items is 'Ítems equipables de Albion Online (importados de ao-bin-dumps).';


create table public.spells (
    id          text primary key,                      -- id oficial, p. ej. HEROICSTRIKE2
    is_passive  boolean not null,
    name_es     text,
    name_en     text,
    updated_at  timestamptz not null default now()
);

comment on table public.spells is 'Hechizos activos y pasivos (importados de ao-bin-dumps).';


-- Qué hechizos puede llevar cada ítem y en qué tecla.
--   Arma:     Q, W, E, P
--   Pecho:    R, P, P2 (P2 = segunda pasiva / subpasiva)
--   Cabeza:   D, P
--   Zapatos:  F, P
--   Capa, bolsa, montura: P (la montura también P2)
create table public.item_spells (
    base_id     text not null,
    spell_key   text not null check (spell_key in ('Q','W','E','R','D','F','P','P2')),
    spell_id    text not null references public.spells (id) on delete cascade,
    sort_order  smallint not null default 0,
    primary key (base_id, spell_key, spell_id)
);

create index item_spells_spell_idx on public.item_spells (spell_id);


-- ---------------------------------------------------------------------------
-- Perfiles (uno por usuario de Supabase Auth)
-- ---------------------------------------------------------------------------

create table public.profiles (
    id          uuid primary key references auth.users (id) on delete cascade,
    username    text unique check (username is null or char_length(username) between 3 and 32),
    created_at  timestamptz not null default now()
);

-- Crea el perfil al registrarse. El nombre viene de signUp({ options: { data: { username } } }).
-- Si el nombre ya está ocupado, el registro no falla: el perfil queda sin nombre.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    begin
        insert into public.profiles (id, username)
        values (new.id, nullif(trim(new.raw_user_meta_data ->> 'username'), ''));
    exception when unique_violation or check_violation then
        insert into public.profiles (id) values (new.id);
    end;
    return new;
end;
$$;

create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();


-- ---------------------------------------------------------------------------
-- Builds
-- ---------------------------------------------------------------------------

create table public.builds (
    id            uuid primary key default gen_random_uuid(),
    owner_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
    name          text not null check (char_length(trim(name)) between 1 and 80),
    description   text check (description is null or char_length(description) <= 2000),
    content_type  text not null default 'general' check (content_type in
                    ('general','zvz','smallscale','ganking','pve','hellgate','arena','corrupted','mists')),
    is_public     boolean not null default false,
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now()
);

create index builds_owner_idx  on public.builds (owner_id, updated_at desc);
create index builds_public_idx on public.builds (updated_at desc) where is_public;


create table public.build_items (
    build_id     uuid not null references public.builds (id) on delete cascade,
    slot         text not null check (slot in
                   ('mainhand','offhand','head','armor','shoes','cape','bag','mount','food','potion')),
    item_id      text not null references public.items (id),
    enchantment  smallint not null default 0 check (enchantment between 0 and 4),
    primary key (build_id, slot)
);


create table public.build_spells (
    build_id   uuid not null references public.builds (id) on delete cascade,
    slot       text not null,
    spell_key  text not null check (spell_key in ('Q','W','E','R','D','F','P','P2')),
    spell_id   text not null references public.spells (id),
    primary key (build_id, slot, spell_key),
    foreign key (build_id, slot) references public.build_items (build_id, slot) on delete cascade
);


create function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

create trigger builds_touch_updated_at
    before update on public.builds
    for each row execute function public.touch_updated_at();


-- ---------------------------------------------------------------------------
-- save_build: crea o actualiza una build completa en una sola transacción.
--
-- p_build = {
--   "id": "uuid" | null,             -- null = build nueva
--   "name": "...", "description": "...", "content_type": "zvz", "is_public": false,
--   "items":  [ { "slot": "mainhand", "item_id": "T8_MAIN_SWORD", "enchantment": 3 }, ... ],
--   "spells": [ { "slot": "mainhand", "spell_key": "Q", "spell_id": "HEROICSTRIKE2" }, ... ]
-- }
--
-- Corre con los permisos del usuario (security invoker), así que RLS también aplica.
-- ---------------------------------------------------------------------------

create function public.save_build(p_build jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_uid    uuid := auth.uid();
    v_id     uuid := nullif(p_build ->> 'id', '')::uuid;
    v_bad    text;
begin
    if v_uid is null then
        raise exception 'Debes iniciar sesión para guardar builds.' using errcode = '28000';
    end if;

    -- Datos generales -------------------------------------------------------
    if v_id is null then
        insert into public.builds (owner_id, name, description, content_type, is_public)
        values (
            v_uid,
            trim(p_build ->> 'name'),
            nullif(trim(p_build ->> 'description'), ''),
            coalesce(nullif(p_build ->> 'content_type', ''), 'general'),
            coalesce((p_build ->> 'is_public')::boolean, false)
        )
        returning id into v_id;
    else
        update public.builds
           set name         = trim(p_build ->> 'name'),
               description  = nullif(trim(p_build ->> 'description'), ''),
               content_type = coalesce(nullif(p_build ->> 'content_type', ''), 'general'),
               is_public    = coalesce((p_build ->> 'is_public')::boolean, false)
         where id = v_id and owner_id = v_uid;

        if not found then
            raise exception 'La build no existe o no es tuya.' using errcode = '42501';
        end if;

        delete from public.build_items where build_id = v_id;   -- borra también sus hechizos
    end if;

    -- Equipo ----------------------------------------------------------------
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


-- ---------------------------------------------------------------------------
-- Seguridad (Row Level Security)
-- ---------------------------------------------------------------------------

alter table public.items        enable row level security;
alter table public.spells       enable row level security;
alter table public.item_spells  enable row level security;
alter table public.profiles     enable row level security;
alter table public.builds       enable row level security;
alter table public.build_items  enable row level security;
alter table public.build_spells enable row level security;

-- Catálogo: cualquiera lo lee; nadie lo escribe desde la app
-- (el importador usa la llave secreta, que se salta RLS).
create policy "catálogo visible" on public.items       for select to anon, authenticated using (true);
create policy "catálogo visible" on public.spells      for select to anon, authenticated using (true);
create policy "catálogo visible" on public.item_spells for select to anon, authenticated using (true);

-- Perfiles: visibles para todos; cada quien edita el suyo.
create policy "perfiles visibles" on public.profiles for select to anon, authenticated using (true);
create policy "editar mi perfil"  on public.profiles for update to authenticated
    using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Builds: las públicas las ve cualquiera; las privadas solo su dueño.
create policy "ver builds" on public.builds for select to anon, authenticated
    using (is_public or owner_id = (select auth.uid()));
create policy "crear mis builds" on public.builds for insert to authenticated
    with check (owner_id = (select auth.uid()));
create policy "editar mis builds" on public.builds for update to authenticated
    using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "borrar mis builds" on public.builds for delete to authenticated
    using (owner_id = (select auth.uid()));

-- Equipo y hechizos siguen la visibilidad y la propiedad de su build.
create policy "ver equipo" on public.build_items for select to anon, authenticated
    using (exists (select 1 from public.builds b
                    where b.id = build_id and (b.is_public or b.owner_id = (select auth.uid()))));
create policy "editar mi equipo" on public.build_items for all to authenticated
    using      (exists (select 1 from public.builds b where b.id = build_id and b.owner_id = (select auth.uid())))
    with check (exists (select 1 from public.builds b where b.id = build_id and b.owner_id = (select auth.uid())));

create policy "ver hechizos" on public.build_spells for select to anon, authenticated
    using (exists (select 1 from public.builds b
                    where b.id = build_id and (b.is_public or b.owner_id = (select auth.uid()))));
create policy "editar mis hechizos" on public.build_spells for all to authenticated
    using      (exists (select 1 from public.builds b where b.id = build_id and b.owner_id = (select auth.uid())))
    with check (exists (select 1 from public.builds b where b.id = build_id and b.owner_id = (select auth.uid())));


-- ---------------------------------------------------------------------------
-- Permisos de la API (explícitos, por si el proyecto no los concede solo)
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;

grant select on public.items, public.spells, public.item_spells, public.profiles,
                public.builds, public.build_items, public.build_spells
   to anon, authenticated;

grant update (username) on public.profiles to authenticated;
grant insert, update, delete on public.builds, public.build_items, public.build_spells to authenticated;

revoke all on function public.save_build(jsonb) from public, anon;
grant execute on function public.save_build(jsonb) to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
