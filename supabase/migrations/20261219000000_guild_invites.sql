-- Gremios: código de invitación, builds privadas del gremio y funciones para administrarlos.
--
-- - Cualquier usuario puede crear un gremio y queda como líder.
-- - Otros se unen con el código de invitación y pueden ver las builds y composiciones del gremio.
-- - Solo el líder y los oficiales crean o editan builds y composiciones del gremio.
-- - Si se borra el gremio, sus builds y composiciones vuelven a ser privadas de quien las creó.
--
-- Pégalo completo en el SQL Editor de Supabase y dale a Run. Se puede correr una sola vez.

begin;

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

-- Código de 8 caracteres sin letras que se confunden (0/O, 1/I/L).
create function public.new_invite_code()
returns text
language sql
volatile
set search_path = ''
as $$
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
      from generate_series(1, 8);
$$;

alter table public.guilds
    add column invite_code text not null unique default public.new_invite_code()
        check (invite_code ~ '^[A-Z0-9]{8}$');

alter table public.builds
    add column guild_id uuid references public.guilds (id) on delete set null;   -- null = personal

create index builds_guild_idx on public.builds (guild_id, updated_at desc) where guild_id is not null;

-- Al borrar un gremio, sus composiciones vuelven a su creador en vez de borrarse.
alter table public.compositions drop constraint compositions_guild_id_fkey;
alter table public.compositions
    add constraint compositions_guild_id_fkey foreign key (guild_id) references public.guilds (id) on delete set null;


-- ---------------------------------------------------------------------------
-- Quién ve y edita builds
-- ---------------------------------------------------------------------------

create or replace function public.can_view_build(p_build uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (select 1 from public.builds b
                    where b.id = p_build
                      and (b.is_public
                           or b.owner_id = auth.uid()
                           or (b.guild_id is not null and public.is_guild_member(b.guild_id))))
        or exists (select 1 from public.composition_entries e
                    where e.build_id = p_build and public.can_view_composition(e.composition_id));
$$;

-- ¿La build está en alguna composición que el usuario puede ver?
create function public.build_in_visible_composition(p_build uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (select 1 from public.composition_entries e
                    where e.build_id = p_build and public.can_view_composition(e.composition_id));
$$;

-- Una build de gremio solo entra en composiciones de ese mismo gremio.
create function public.build_fits_composition(p_build uuid, p_comp uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select not exists (select 1 from public.builds b, public.compositions c
                        where b.id = p_build and c.id = p_comp
                          and b.guild_id is not null and b.guild_id is distinct from c.guild_id);
$$;

-- Edita su dueño o, si es del gremio, sus líderes y oficiales.
create function public.can_edit_build(p_build uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (select 1 from public.builds b
                    where b.id = p_build
                      and (b.owner_id = auth.uid()
                           or (b.guild_id is not null and public.is_guild_officer(b.guild_id))));
$$;

-- La regla de lectura revisa las columnas de la fila y no vuelve a buscarla en la tabla:
-- así funciona también al crear una build (la versión anterior hacía fallar las builds nuevas).
drop policy "ver builds" on public.builds;
create policy "ver builds" on public.builds for select to anon, authenticated
    using (is_public
           or owner_id = (select auth.uid())
           or (guild_id is not null and public.is_guild_member(guild_id))
           or public.build_in_visible_composition(id));

drop policy "crear mis builds" on public.builds;
create policy "crear builds" on public.builds for insert to authenticated
    with check (owner_id = (select auth.uid())
                and (guild_id is null or public.is_guild_officer(guild_id)));

drop policy "editar mis builds" on public.builds;
create policy "editar builds" on public.builds for update to authenticated
    using (public.can_edit_build(id))
    with check ((guild_id is null and owner_id = (select auth.uid()))
                or (guild_id is not null and public.is_guild_officer(guild_id)));

drop policy "borrar mis builds" on public.builds;
create policy "borrar builds" on public.builds for delete to authenticated
    using (public.can_edit_build(id));

drop policy "editar mi equipo" on public.build_items;
create policy "editar equipo" on public.build_items for all to authenticated
    using (public.can_edit_build(build_id)) with check (public.can_edit_build(build_id));

drop policy "editar mis hechizos" on public.build_spells;
create policy "editar hechizos" on public.build_spells for all to authenticated
    using (public.can_edit_build(build_id)) with check (public.can_edit_build(build_id));

-- Puestos: una build de gremio solo entra en composiciones de ese gremio.
drop policy "editar puestos" on public.composition_entries;
create policy "editar puestos" on public.composition_entries for all to authenticated
    using (public.can_edit_composition(composition_id))
    with check (
        public.can_edit_composition(composition_id)
        and (build_id is null
             or (public.can_view_build(build_id) and public.build_fits_composition(build_id, composition_id)))
    );


-- ---------------------------------------------------------------------------
-- Administración del gremio (todas comprueban permisos por dentro)
-- ---------------------------------------------------------------------------

create function public.create_guild(p_name text, p_tag text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_uid uuid := auth.uid();
    v_id  uuid;
begin
    if v_uid is null then
        raise exception 'Debes iniciar sesión.' using errcode = '28000';
    end if;
    if exists (select 1 from public.guilds where lower(name) = lower(trim(p_name))) then
        raise exception 'Ya existe un gremio con ese nombre.' using errcode = '23505';
    end if;
    insert into public.guilds (name, tag, owner_id)
    values (trim(p_name), nullif(upper(trim(p_tag)), ''), v_uid)
    returning id into v_id;
    insert into public.guild_members (guild_id, user_id, role) values (v_id, v_uid, 'leader');
    return v_id;
end;
$$;

create function public.join_guild(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_uid uuid := auth.uid();
    v_id  uuid;
begin
    if v_uid is null then
        raise exception 'Debes iniciar sesión.' using errcode = '28000';
    end if;
    select id into v_id from public.guilds where invite_code = upper(trim(p_code));
    if v_id is null then
        raise exception 'El código de invitación no es válido.' using errcode = '22023';
    end if;
    insert into public.guild_members (guild_id, user_id, role)
    values (v_id, v_uid, 'member')
    on conflict (guild_id, user_id) do nothing;
    return v_id;
end;
$$;

create function public.leave_guild(p_guild uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if exists (select 1 from public.guild_members
                where guild_id = p_guild and user_id = auth.uid() and role = 'leader') then
        raise exception 'El líder no puede salir: pasa el liderazgo a otro miembro o borra el gremio.'
            using errcode = '42501';
    end if;
    delete from public.guild_members where guild_id = p_guild and user_id = auth.uid();
end;
$$;

-- Líder: cambia rangos (officer/member) o pasa el liderazgo ('leader': él queda como oficial).
create function public.set_guild_member_role(p_guild uuid, p_user uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_uid uuid := auth.uid();
begin
    if not exists (select 1 from public.guild_members
                    where guild_id = p_guild and user_id = v_uid and role = 'leader') then
        raise exception 'Solo el líder puede cambiar rangos.' using errcode = '42501';
    end if;
    if p_user = v_uid then
        raise exception 'No puedes cambiar tu propio rango.' using errcode = '22023';
    end if;
    if p_role not in ('leader', 'officer', 'member') then
        raise exception 'Rango no válido.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.guild_members where guild_id = p_guild and user_id = p_user) then
        raise exception 'Ese jugador no es miembro del gremio.' using errcode = '22023';
    end if;

    if p_role = 'leader' then
        update public.guild_members set role = 'officer' where guild_id = p_guild and user_id = v_uid;
        update public.guilds set owner_id = p_user where id = p_guild;
    end if;
    update public.guild_members set role = p_role where guild_id = p_guild and user_id = p_user;
end;
$$;

-- Líder: expulsa a cualquiera. Oficial: solo a miembros.
create function public.remove_guild_member(p_guild uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_me     text;
    v_target text;
begin
    select role into v_me     from public.guild_members where guild_id = p_guild and user_id = auth.uid();
    select role into v_target from public.guild_members where guild_id = p_guild and user_id = p_user;
    if v_target is null then
        raise exception 'Ese jugador no es miembro del gremio.' using errcode = '22023';
    end if;
    if p_user = auth.uid() or v_target = 'leader'
       or v_me is null or v_me = 'member'
       or (v_me = 'officer' and v_target <> 'member') then
        raise exception 'No puedes expulsar a este jugador.' using errcode = '42501';
    end if;
    delete from public.guild_members where guild_id = p_guild and user_id = p_user;
end;
$$;

create function public.regenerate_guild_code(p_guild uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_code text;
begin
    if not public.is_guild_officer(p_guild) then
        raise exception 'Solo el líder y los oficiales pueden cambiar el código.' using errcode = '42501';
    end if;
    update public.guilds set invite_code = public.new_invite_code() where id = p_guild
    returning invite_code into v_code;
    return v_code;
end;
$$;

create function public.update_guild(p_guild uuid, p_name text, p_tag text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if not exists (select 1 from public.guild_members
                    where guild_id = p_guild and user_id = auth.uid() and role = 'leader') then
        raise exception 'Solo el líder puede editar el gremio.' using errcode = '42501';
    end if;
    if exists (select 1 from public.guilds where lower(name) = lower(trim(p_name)) and id <> p_guild) then
        raise exception 'Ya existe un gremio con ese nombre.' using errcode = '23505';
    end if;
    update public.guilds set name = trim(p_name), tag = nullif(upper(trim(p_tag)), '') where id = p_guild;
end;
$$;

create function public.delete_guild(p_guild uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if not exists (select 1 from public.guild_members
                    where guild_id = p_guild and user_id = auth.uid() and role = 'leader') then
        raise exception 'Solo el líder puede borrar el gremio.' using errcode = '42501';
    end if;
    delete from public.guilds where id = p_guild;
end;
$$;


-- ---------------------------------------------------------------------------
-- Guardado de builds y composiciones con gremio
-- ---------------------------------------------------------------------------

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
        insert into public.builds (owner_id, guild_id, name, description, content_type, content_variant, party_size, is_public)
        values (
            v_uid,
            v_guild,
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
           set guild_id        = v_guild,
               name            = trim(p_build ->> 'name'),
               description     = nullif(trim(p_build ->> 'description'), ''),
               content_type    = v_type,
               content_variant = v_variant,
               party_size      = v_size,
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
            (owner_id, guild_id, name, description, content_type, content_variant, party_size, is_public)
        values (
            v_uid,
            v_guild,
            trim(p_comp ->> 'name'),
            nullif(trim(p_comp ->> 'description'), ''),
            coalesce(nullif(p_comp ->> 'content_type', ''), 'zvz'),
            nullif(p_comp ->> 'content_variant', ''),
            nullif(p_comp ->> 'party_size', '')::smallint,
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


-- ---------------------------------------------------------------------------
-- Permisos de la API
-- ---------------------------------------------------------------------------

revoke all on function public.new_invite_code() from public, anon, authenticated;
revoke all on function public.can_edit_build(uuid), public.build_in_visible_composition(uuid),
                       public.build_fits_composition(uuid, uuid) from public;
grant execute on function public.can_edit_build(uuid), public.build_in_visible_composition(uuid),
                          public.build_fits_composition(uuid, uuid) to anon, authenticated;

revoke all on function public.create_guild(text, text), public.join_guild(text), public.leave_guild(uuid),
                       public.set_guild_member_role(uuid, uuid, text), public.remove_guild_member(uuid, uuid),
                       public.regenerate_guild_code(uuid), public.update_guild(uuid, text, text),
                       public.delete_guild(uuid)
   from public, anon;
grant execute on function public.create_guild(text, text), public.join_guild(text), public.leave_guild(uuid),
                          public.set_guild_member_role(uuid, uuid, text), public.remove_guild_member(uuid, uuid),
                          public.regenerate_guild_code(uuid), public.update_guild(uuid, text, text),
                          public.delete_guild(uuid)
   to authenticated;

commit;
