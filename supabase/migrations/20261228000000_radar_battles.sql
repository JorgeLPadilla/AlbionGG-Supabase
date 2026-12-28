-- Radar: jugadores de cada batalla. Albion agrupa con BattleId las kills de una misma pelea. No es Duo Mists si en
-- ella hay 10 jugadores o más (ZvZ), o si alguien va en grupo de 3 o más (Ávalon, mundo abierto). La función `collect-kills` las va completando
-- en cada lectura y la app pide solo las de los jugadores que está mostrando.
--
-- Se pega entero en el SQL Editor, después de radar_crowd_weapon. Luego hay que volver a publicar la
-- función `collect-kills`.

begin;

create table public.radar_battles (
    server      text not null,
    battle_id   bigint not null,
    at          timestamptz not null,   -- última kill vista
    players     jsonb not null,         -- { jugador: segundos de su última kill, muerte o asistencia }
    size        integer not null,
    party       integer not null,       -- el grupo más grande de alguno de sus jugadores
    primary key (server, battle_id)
);
create index radar_battles_at_idx on public.radar_battles (at);
create index radar_battles_big_idx on public.radar_battles (server) where size >= 10 or party >= 3;
alter table public.radar_battles enable row level security;
revoke all on public.radar_battles from public, anon, authenticated;

-- La última vez que se vio a cada jugador en un grupo de 3 o más. La API no dice el grupo de la víctima: así se
-- sabe que un dúo mató a alguien que iba en un grupo grande, aunque ese grupo no matara a nadie en la pelea.
create table public.radar_parties (
    server      text not null,
    player_id   text not null,
    at          timestamptz not null,
    size        integer not null,
    primary key (server, player_id)
);
create index radar_parties_at_idx on public.radar_parties (at);
alter table public.radar_parties enable row level security;
revoke all on public.radar_parties from public, anon, authenticated;

create function public.collector_battles(p_server text, p_rows jsonb, p_parties jsonb)
returns void
language sql volatile security definer set search_path = ''
as $$
    insert into public.radar_parties as p (server, player_id, at, size)
    select p_server, x.player_id, x.at, x.size
    from jsonb_to_recordset(p_parties) as x (player_id text, at timestamptz, size integer)
    on conflict (server, player_id) do update set at = excluded.at, size = excluded.size
        where excluded.at > p.at;

    insert into public.radar_battles as b (server, battle_id, at, players, size, party)
    select p_server, x.battle_id, x.at, x.players, (select count(*) from jsonb_object_keys(x.players)), x.party
    from jsonb_to_recordset(p_rows) as x (battle_id bigint, at timestamptz, players jsonb, party integer)
    on conflict (server, battle_id) do update set
        at = greatest(b.at, excluded.at),
        players = b.players || excluded.players,
        size = (select count(*) from jsonb_object_keys(b.players || excluded.players)),
        party = greatest(b.party, excluded.party)
        where not b.players @> excluded.players or excluded.party > b.party;

    -- Peleas recientes con alguien visto en un grupo de 3 o más a menos de 20 minutos, antes o después.
    update public.radar_battles b set party = f.size
    from (
        select r.battle_id, max(p.size) as size
        from public.radar_battles r
        cross join lateral jsonb_each_text(r.players) x
        join public.radar_parties p on p.server = r.server and p.player_id = x.key
            and abs(extract(epoch from p.at) - x.value::bigint) <= 1200
        where r.server = p_server and r.party < 3 and r.at > now() - interval '1 hour'
        group by r.battle_id
    ) f
    where b.server = p_server and b.battle_id = f.battle_id;
$$;
revoke execute on function public.collector_battles(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.collector_battles(text, jsonb, jsonb) to service_role;

-- { jugador: [[batalla, segundos, jugadores, grupo], ...] }, solo batallas de 10 o más o con un grupo de 3 o más.
create function public.radar_battles_of(p_server text, p_players text[])
returns jsonb
language sql stable security definer set search_path = ''
as $$
    select coalesce(jsonb_object_agg(f.id, f.battles), '{}')
    from (
        select p.id, jsonb_agg(jsonb_build_array(b.battle_id, x.value::bigint, b.size, b.party)) as battles
        from public.radar_battles b
        cross join lateral jsonb_each_text(b.players) x
        join (select distinct unnest(p_players[1:3000]) as id) p on p.id = x.key
        where b.server = p_server and (b.size >= 10 or b.party >= 3)
        group by p.id
    ) f;
$$;
revoke execute on function public.radar_battles_of(text, text[]) from public;
grant execute on function public.radar_battles_of(text, text[]) to anon, authenticated;

create or replace function public.radar_cleanup()
returns void
language sql volatile security definer set search_path = ''
as $$
    delete from public.radar_events where at < now() - interval '24 hours';
    delete from public.radar_partners where at < now() - interval '24 hours';
    delete from public.radar_crowd where at < now() - interval '8 hours';
    delete from public.radar_battles where at < now() - interval '4 hours';
    delete from public.radar_parties where at < now() - interval '4 hours';
$$;

commit;
