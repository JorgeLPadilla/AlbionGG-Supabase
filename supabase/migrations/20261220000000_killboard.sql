-- Killboard: personaje del juego en el perfil y lista de jugadores rastreados.
-- Los datos de kills y muertes no se guardan: se piden en vivo a la API oficial de Albion.

begin;

-- ---------------------------------------------------------------------------
-- Personaje propio. Se guarda el Id que da la API (no solo el nombre) para que
-- un error de escritura no cambie de jugador: el usuario lo elige de la búsqueda.
-- ---------------------------------------------------------------------------
alter table public.profiles
    add column albion_server    text check (albion_server in ('americas','europe','asia')),
    add column albion_player_id text check (albion_player_id is null or char_length(albion_player_id) between 5 and 64),
    add column albion_name      text check (albion_name is null or char_length(albion_name) between 1 and 64),
    add constraint profiles_albion_complete check (
        (albion_player_id is null and albion_name is null and albion_server is null)
        or (albion_player_id is not null and albion_name is not null and albion_server is not null)
    );

grant update (albion_server, albion_player_id, albion_name) on public.profiles to authenticated;


-- ---------------------------------------------------------------------------
-- Jugadores rastreados: lista privada de cada usuario.
-- ---------------------------------------------------------------------------
create table public.tracked_players (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
    server      text not null check (server in ('americas','europe','asia')),
    player_id   text not null check (char_length(player_id) between 5 and 64),
    name        text not null check (char_length(name) between 1 and 64),
    guild_name  text check (guild_name is null or char_length(guild_name) <= 64),
    note        text check (note is null or char_length(note) <= 200),
    created_at  timestamptz not null default now(),
    unique (user_id, server, player_id)
);

create index tracked_players_user_idx on public.tracked_players (user_id, created_at);

-- Máximo 50 por usuario: cada uno son dos consultas a la API de Albion en cada actualización.
create function public.tracked_players_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if (select count(*) from public.tracked_players where user_id = new.user_id) >= 50 then
        raise exception 'Solo puedes rastrear hasta 50 jugadores';
    end if;
    return new;
end;
$$;

create trigger tracked_players_limit
    before insert on public.tracked_players
    for each row execute function public.tracked_players_limit();

alter table public.tracked_players enable row level security;

create policy "ver mis rastreados" on public.tracked_players for select to authenticated
    using (user_id = (select auth.uid()));
create policy "agregar rastreado" on public.tracked_players for insert to authenticated
    with check (user_id = (select auth.uid()));
create policy "editar rastreado" on public.tracked_players for update to authenticated
    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "quitar rastreado" on public.tracked_players for delete to authenticated
    using (user_id = (select auth.uid()));

grant select, insert, delete on public.tracked_players to authenticated;
grant update (note, name, guild_name) on public.tracked_players to authenticated;

commit;
