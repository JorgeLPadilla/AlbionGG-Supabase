-- Composiciones (grupos de builds con rol y cantidad) y la base de los gremios.
--
-- Los gremios todavía no tienen pantallas: aquí solo se crean sus tablas y las funciones
-- que usan las reglas de seguridad, para que una composición pueda pertenecer a un gremio
-- y la editen sus líderes y oficiales. Desde la app aún no se pueden crear gremios.
--
-- Pégalo completo en el SQL Editor de Supabase y dale a Run. Se puede correr una sola vez.

begin;

-- ---------------------------------------------------------------------------
-- Gremios (base)
-- ---------------------------------------------------------------------------

create table public.guilds (
    id          uuid primary key default gen_random_uuid(),
    name        text not null unique check (char_length(trim(name)) between 2 and 40),
    tag         text check (tag is null or char_length(tag) between 1 and 6),
    owner_id    uuid not null default auth.uid() references public.profiles (id) on delete restrict,
    created_at  timestamptz not null default now()
);

create table public.guild_members (
    guild_id   uuid not null references public.guilds (id) on delete cascade,
    user_id    uuid not null references public.profiles (id) on delete cascade,
    role       text not null default 'member' check (role in ('leader', 'officer', 'member')),
    joined_at  timestamptz not null default now(),
    primary key (guild_id, user_id)
);

create index guild_members_user_idx on public.guild_members (user_id);

-- ¿El usuario actual es miembro / líder u oficial del gremio?
-- security definer: las reglas de seguridad las usan sin chocar con las de guild_members.
create function public.is_guild_member(p_guild uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (select 1 from public.guild_members m
                    where m.guild_id = p_guild and m.user_id = auth.uid());
$$;

create function public.is_guild_officer(p_guild uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (select 1 from public.guild_members m
                    where m.guild_id = p_guild and m.user_id = auth.uid()
                      and m.role in ('leader', 'officer'));
$$;


-- ---------------------------------------------------------------------------
-- Composiciones
-- ---------------------------------------------------------------------------

create table public.compositions (
    id               uuid primary key default gen_random_uuid(),
    owner_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,
    guild_id         uuid references public.guilds (id) on delete cascade,   -- null = personal
    name             text not null check (char_length(trim(name)) between 1 and 80),
    description      text check (description is null or char_length(description) <= 2000),
    content_type     text not null default 'zvz',
    content_variant  text,
    party_size       smallint,
    is_public        boolean not null default false,
    created_at       timestamptz not null default now(),
    updated_at       timestamptz not null default now(),
    constraint compositions_content_type_check check (content_type in
        ('general','mists','zvz','avalon','pve','arena','hellgate','open_world')),
    constraint compositions_content_variant_check check (
        content_variant is null
        or (content_type = 'mists'    and content_variant in ('solo','duo'))
        or (content_type = 'hellgate' and content_variant in ('1v1','2v2','5v5'))
    ),
    constraint compositions_party_size_check check (
        party_size is null
        or (content_type = 'zvz' and party_size between 2 and 300)
    )
);

create index compositions_owner_idx  on public.compositions (owner_id, updated_at desc);
create index compositions_guild_idx  on public.compositions (guild_id, updated_at desc) where guild_id is not null;
create index compositions_public_idx on public.compositions (updated_at desc) where is_public;

create trigger compositions_touch_updated_at
    before update on public.compositions
    for each row execute function public.touch_updated_at();

-- Puestos de una composición: rol + build + cuántos jugadores la llevan.
create table public.composition_entries (
    id              uuid primary key default gen_random_uuid(),
    composition_id  uuid not null references public.compositions (id) on delete cascade,
    role            text not null check (role in
                      ('tank','offtank','healer','support','dps_melee','dps_ranged','stopper')),
    build_id        uuid references public.builds (id) on delete set null,   -- si borran la build, el puesto queda
    quantity        smallint not null default 1 check (quantity between 1 and 300),
    notes           text check (notes is null or char_length(notes) <= 500),
    sort_order      smallint not null default 0
);

create index composition_entries_comp_idx  on public.composition_entries (composition_id, sort_order);
create index composition_entries_build_idx on public.composition_entries (build_id) where build_id is not null;


-- ---------------------------------------------------------------------------
-- Quién ve y quién edita
-- ---------------------------------------------------------------------------

create function public.can_view_composition(p_comp uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (select 1 from public.compositions c
                    where c.id = p_comp
                      and (c.is_public
                           or c.owner_id = auth.uid()
                           or (c.guild_id is not null and public.is_guild_member(c.guild_id))));
$$;

create function public.can_edit_composition(p_comp uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (select 1 from public.compositions c
                    where c.id = p_comp
                      and ((c.guild_id is null and c.owner_id = auth.uid())
                           or (c.guild_id is not null and public.is_guild_officer(c.guild_id))));
$$;

-- Una build se ve si es pública, si es tuya o si está en una composición que puedes ver.
-- Así una composición pública muestra sus builds aunque alguna sea privada.
create function public.can_view_build(p_build uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (select 1 from public.builds b
                    where b.id = p_build and (b.is_public or b.owner_id = auth.uid()))
        or exists (select 1 from public.composition_entries e
                    where e.build_id = p_build and public.can_view_composition(e.composition_id));
$$;

alter table public.guilds              enable row level security;
alter table public.guild_members       enable row level security;
alter table public.compositions        enable row level security;
alter table public.composition_entries enable row level security;

-- Gremios: por ahora solo lectura para sus miembros (se crean desde el panel de Supabase).
create policy "ver mis gremios" on public.guilds for select to authenticated
    using (public.is_guild_member(id));
create policy "ver miembros de mis gremios" on public.guild_members for select to authenticated
    using (public.is_guild_member(guild_id));

-- Composiciones
create policy "ver composiciones" on public.compositions for select to anon, authenticated
    using (is_public
           or owner_id = (select auth.uid())
           or (guild_id is not null and public.is_guild_member(guild_id)));
create policy "crear composiciones" on public.compositions for insert to authenticated
    with check (owner_id = (select auth.uid())
                and (guild_id is null or public.is_guild_officer(guild_id)));
create policy "editar composiciones" on public.compositions for update to authenticated
    using (public.can_edit_composition(id))
    with check ((guild_id is null and owner_id = (select auth.uid()))
                or (guild_id is not null and public.is_guild_officer(guild_id)));
create policy "borrar composiciones" on public.compositions for delete to authenticated
    using (public.can_edit_composition(id));

create policy "ver puestos" on public.composition_entries for select to anon, authenticated
    using (public.can_view_composition(composition_id));
create policy "editar puestos" on public.composition_entries for all to authenticated
    using (public.can_edit_composition(composition_id))
    with check (public.can_edit_composition(composition_id)
                and (build_id is null or public.can_view_build(build_id)));

-- Builds: ahora también se ven a través de una composición visible.
drop policy "ver builds" on public.builds;
create policy "ver builds" on public.builds for select to anon, authenticated
    using (public.can_view_build(id));

drop policy "ver equipo" on public.build_items;
create policy "ver equipo" on public.build_items for select to anon, authenticated
    using (public.can_view_build(build_id));

drop policy "ver hechizos" on public.build_spells;
create policy "ver hechizos" on public.build_spells for select to anon, authenticated
    using (public.can_view_build(build_id));


-- ---------------------------------------------------------------------------
-- save_composition: crea o actualiza una composición con todos sus puestos.
--
-- p_comp = {
--   "id": "uuid" | null, "guild_id": "uuid" | null,
--   "name": "...", "description": "...", "content_type": "zvz", "content_variant": null,
--   "party_size": 20, "is_public": false,
--   "entries": [ { "role": "tank", "build_id": "uuid", "quantity": 2, "notes": "..." }, ... ]
-- }
-- ---------------------------------------------------------------------------

create function public.save_composition(p_comp jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_uid  uuid := auth.uid();
    v_id   uuid := nullif(p_comp ->> 'id', '')::uuid;
    v_bad  text;
begin
    if v_uid is null then
        raise exception 'Debes iniciar sesión para guardar composiciones.' using errcode = '28000';
    end if;

    if v_id is null then
        if nullif(p_comp ->> 'guild_id', '') is not null
           and not public.is_guild_officer((p_comp ->> 'guild_id')::uuid) then
            raise exception 'Solo los líderes y oficiales del gremio pueden crear sus composiciones.'
                using errcode = '42501';
        end if;

        insert into public.compositions
            (owner_id, guild_id, name, description, content_type, content_variant, party_size, is_public)
        values (
            v_uid,
            nullif(p_comp ->> 'guild_id', '')::uuid,
            trim(p_comp ->> 'name'),
            nullif(trim(p_comp ->> 'description'), ''),
            coalesce(nullif(p_comp ->> 'content_type', ''), 'zvz'),
            nullif(p_comp ->> 'content_variant', ''),
            nullif(p_comp ->> 'party_size', '')::smallint,
            coalesce((p_comp ->> 'is_public')::boolean, false)
        )
        returning id into v_id;
    else
        if not public.can_edit_composition(v_id) then
            raise exception 'La composición no existe o no puedes editarla.' using errcode = '42501';
        end if;

        update public.compositions
           set name            = trim(p_comp ->> 'name'),
               description     = nullif(trim(p_comp ->> 'description'), ''),
               content_type    = coalesce(nullif(p_comp ->> 'content_type', ''), 'zvz'),
               content_variant = nullif(p_comp ->> 'content_variant', ''),
               party_size      = nullif(p_comp ->> 'party_size', '')::smallint,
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

    insert into public.composition_entries (composition_id, role, build_id, quantity, notes, sort_order)
    select v_id, role, build_id, quantity, notes, sort_order from _entries;

    return v_id;
end;
$$;


-- ---------------------------------------------------------------------------
-- Permisos de la API
-- ---------------------------------------------------------------------------

grant select on public.compositions, public.composition_entries to anon, authenticated;
grant select on public.guilds, public.guild_members to authenticated;
grant insert, update, delete on public.compositions, public.composition_entries to authenticated;

revoke all on function public.is_guild_member(uuid)      from public;
revoke all on function public.is_guild_officer(uuid)     from public;
revoke all on function public.can_view_composition(uuid) from public;
revoke all on function public.can_edit_composition(uuid) from public;
revoke all on function public.can_view_build(uuid)       from public;
grant execute on function public.is_guild_member(uuid), public.is_guild_officer(uuid),
                          public.can_view_composition(uuid), public.can_edit_composition(uuid),
                          public.can_view_build(uuid)
   to anon, authenticated;

revoke all on function public.save_composition(jsonb) from public, anon;
grant execute on function public.save_composition(jsonb) to authenticated;

commit;
