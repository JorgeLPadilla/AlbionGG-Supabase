-- Pre-rastreados: dúos que el radar vio matando, guardados por unos días para decidir si se rastrean.
-- También sube el límite de jugadores rastreados a 100 (los dúos cuentan doble).

begin;

create table public.scouted_players (
    id              uuid primary key default gen_random_uuid(),
    user_id         uuid not null default auth.uid() references public.profiles (id) on delete cascade,
    server          text not null check (server in ('americas','europe','asia')),
    player_id       text not null check (char_length(player_id) between 5 and 64),
    name            text not null check (char_length(name) between 1 and 64),
    guild_name      text check (guild_name is null or char_length(guild_name) <= 64),
    partner_id      text check (partner_id is null or char_length(partner_id) between 5 and 64),
    partner_name    text check (partner_name is null or char_length(partner_name) <= 64),
    weapon          text check (weapon is null or char_length(weapon) <= 80),          -- T8_2H_CLAYMORE@1
    partner_weapon  text check (partner_weapon is null or char_length(partner_weapon) <= 80),
    ip              smallint check (ip is null or ip between 0 and 3000),
    tags            text[] not null default '{}' check (tags <@ array['healer','oneshot']::text[]),
    kills           integer not null default 1 check (kills >= 0),                     -- kills del dúo vistas
    last_event_id   bigint,
    first_seen_at   timestamptz not null default now(),
    last_seen_at    timestamptz not null default now(),
    unique (user_id, server, player_id)
);

create index scouted_players_user_idx on public.scouted_players (user_id, last_seen_at desc);

comment on table public.scouted_players is
    'Jugadores que el radar de dúos vio matando. Se borran solos a los 3 días sin verlos.';

alter table public.scouted_players enable row level security;

create policy "ver mis pre-rastreados" on public.scouted_players for select to authenticated
    using (user_id = (select auth.uid()));
create policy "descartar pre-rastreado" on public.scouted_players for delete to authenticated
    using (user_id = (select auth.uid()));

-- Solo se leen y se borran directo; se guardan con scout_players().
grant select, delete on public.scouted_players to authenticated;


-- Guarda o actualiza jugadores vistos por el radar. Cada elemento de p_players:
-- { player_id, name, guild_name, partner_id, partner_name, weapon, partner_weapon, ip, tags, event_id, seen_at }
-- Una kill solo suma si es más nueva que la última vista, así recargar el radar no cuenta doble.
create function public.scout_players(p_server text, p_players jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user  uuid := auth.uid();
    v_count integer;
begin
    if v_user is null then
        raise exception 'Inicia sesión para guardar jugadores';
    end if;
    if p_server not in ('americas','europe','asia') then
        raise exception 'Servidor inválido';
    end if;
    if jsonb_typeof(p_players) <> 'array' or jsonb_array_length(p_players) > 200 then
        raise exception 'Lista de jugadores inválida';
    end if;

    insert into public.scouted_players as s
        (user_id, server, player_id, name, guild_name, partner_id, partner_name,
         weapon, partner_weapon, ip, tags, last_event_id, first_seen_at, last_seen_at)
    select distinct on (x.player_id)
           v_user, p_server, x.player_id, x.name, nullif(x.guild_name, ''), x.partner_id, x.partner_name,
           x.weapon, x.partner_weapon, x.ip, coalesce(x.tags, '{}'), x.event_id, x.seen_at, x.seen_at
    from jsonb_to_recordset(p_players) as x(
           player_id text, name text, guild_name text, partner_id text, partner_name text,
           weapon text, partner_weapon text, ip smallint, tags text[], event_id bigint, seen_at timestamptz)
    where x.player_id is not null
      and x.seen_at > now() - interval '3 days'
      and x.seen_at <= now() + interval '5 minutes'
    order by x.player_id, x.seen_at desc
    on conflict (user_id, server, player_id) do update set
        kills          = s.kills + case when excluded.last_seen_at > s.last_seen_at
                                         and excluded.last_event_id is distinct from s.last_event_id then 1 else 0 end,
        name           = case when excluded.last_seen_at >= s.last_seen_at then excluded.name           else s.name end,
        guild_name     = case when excluded.last_seen_at >= s.last_seen_at then excluded.guild_name     else s.guild_name end,
        partner_id     = case when excluded.last_seen_at >= s.last_seen_at then excluded.partner_id     else s.partner_id end,
        partner_name   = case when excluded.last_seen_at >= s.last_seen_at then excluded.partner_name   else s.partner_name end,
        weapon         = case when excluded.last_seen_at >= s.last_seen_at then excluded.weapon         else s.weapon end,
        partner_weapon = case when excluded.last_seen_at >= s.last_seen_at then excluded.partner_weapon else s.partner_weapon end,
        ip             = case when excluded.last_seen_at >= s.last_seen_at then excluded.ip             else s.ip end,
        tags           = case when excluded.last_seen_at >= s.last_seen_at then excluded.tags           else s.tags end,
        last_event_id  = case when excluded.last_seen_at >= s.last_seen_at then excluded.last_event_id  else s.last_event_id end,
        first_seen_at  = least(s.first_seen_at, excluded.first_seen_at),
        last_seen_at   = greatest(s.last_seen_at, excluded.last_seen_at);

    get diagnostics v_count = row_count;

    -- Limpieza: fuera lo que lleva más de 3 días sin verse y, como tope, se quedan los 400 más recientes.
    delete from public.scouted_players
    where user_id = v_user and last_seen_at < now() - interval '3 days';

    delete from public.scouted_players
    where id in (
        select id from public.scouted_players
        where user_id = v_user
        order by last_seen_at desc
        offset 400
    );

    return v_count;
end;
$$;

revoke all on function public.scout_players(text, jsonb) from public, anon;
grant execute on function public.scout_players(text, jsonb) to authenticated;


-- Rastreados: de 50 a 100.
create or replace function public.tracked_players_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if (select count(*) from public.tracked_players where user_id = new.user_id) >= 100 then
        raise exception 'Solo puedes rastrear hasta 100 jugadores';
    end if;
    return new;
end;
$$;

commit;
