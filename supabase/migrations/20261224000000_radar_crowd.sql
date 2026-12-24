-- Radar: peleas con más gente de cada jugador (en grupo de 3 o más, o con gente ajena al dúo).
-- Sirven para saber quién está gankeando en mundo abierto y no en Duo Mists. La función
-- `collect-kills` las guarda y la app las pide solo de los jugadores que está mostrando.
--
-- Se pega entero en el SQL Editor, después de radar_collector.

begin;

create table public.radar_crowd (
    server      text not null,
    player_id   text not null,
    event_id    bigint not null,
    at          timestamptz not null,
    size        smallint not null,   -- jugadores en su grupo
    outsiders   smallint not null,   -- participantes de fuera del grupo
    primary key (server, player_id, event_id)
);
create index radar_crowd_at_idx on public.radar_crowd (at);
alter table public.radar_crowd enable row level security;
revoke all on public.radar_crowd from public, anon, authenticated;

create function public.collector_crowd(p_server text, p_rows jsonb)
returns void
language sql volatile security definer set search_path = ''
as $$
    insert into public.radar_crowd (server, player_id, event_id, at, size, outsiders)
    select p_server, x.player_id, x.event_id, x.at, x.size, x.outsiders
    from jsonb_to_recordset(p_rows) as x (player_id text, event_id bigint, at timestamptz, size smallint, outsiders smallint)
    on conflict do nothing;
$$;
revoke execute on function public.collector_crowd(text, jsonb) from public, anon, authenticated;
grant execute on function public.collector_crowd(text, jsonb) to service_role;

-- { jugador: [[kill, segundos, tamaño del grupo, de fuera], ...] }, las 12 más recientes de cada uno.
create function public.radar_crowd_of(p_server text, p_players text[])
returns jsonb
language sql stable security definer set search_path = ''
as $$
    select coalesce(jsonb_object_agg(p.id, c.fights), '{}')
    from (select distinct unnest(p_players[1:3000]) as id) p
    cross join lateral (
        select jsonb_agg(jsonb_build_array(r.event_id, floor(extract(epoch from r.at))::bigint, r.size, r.outsiders)) as fights
        from (
            select event_id, at, size, outsiders from public.radar_crowd
            where server = p_server and player_id = p.id
            order by at desc
            limit 12
        ) r
    ) c
    where c.fights is not null;
$$;
revoke execute on function public.radar_crowd_of(text, text[]) from public;
grant execute on function public.radar_crowd_of(text, text[]) to anon, authenticated;

-- Con 8 horas basta: solo cuenta lo que pasó cerca de la última kill del dúo.
create or replace function public.radar_cleanup()
returns void
language sql volatile security definer set search_path = ''
as $$
    delete from public.radar_events where at < now() - interval '24 hours';
    delete from public.radar_partners where at < now() - interval '24 hours';
    delete from public.radar_crowd where at < now() - interval '8 hours';
$$;

commit;
