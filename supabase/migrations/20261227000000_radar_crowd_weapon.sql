-- Radar: con qué arma iba cada jugador en las peleas con más gente. Si el dúo sigue con las armas
-- con las que se le detectó, la app lo toma como que sigue en Duo Mists.
--
-- Se pega entero en el SQL Editor, después de radar_crowd. Luego hay que volver a publicar la
-- función `collect-kills`.

begin;

alter table public.radar_crowd add column if not exists weapon text;

create or replace function public.collector_crowd(p_server text, p_rows jsonb)
returns void
language sql volatile security definer set search_path = ''
as $$
    insert into public.radar_crowd as r (server, player_id, event_id, at, size, outsiders, weapon)
    select p_server, x.player_id, x.event_id, x.at, x.size, x.outsiders, x.weapon
    from jsonb_to_recordset(p_rows) as x (player_id text, event_id bigint, at timestamptz, size smallint, outsiders smallint, weapon text)
    on conflict (server, player_id, event_id) do update set weapon = excluded.weapon
        where r.weapon is null and excluded.weapon is not null;
$$;

-- { jugador: [[kill, segundos, tamaño del grupo, de fuera, arma], ...] }, las 12 más recientes de cada uno.
create or replace function public.radar_crowd_of(p_server text, p_players text[])
returns jsonb
language sql stable security definer set search_path = ''
as $$
    select coalesce(jsonb_object_agg(p.id, c.fights), '{}')
    from (select distinct unnest(p_players[1:3000]) as id) p
    cross join lateral (
        select jsonb_agg(jsonb_build_array(r.event_id, floor(extract(epoch from r.at))::bigint, r.size, r.outsiders, r.weapon)) as fights
        from (
            select event_id, at, size, outsiders, weapon from public.radar_crowd
            where server = p_server and player_id = p.id
            order by at desc
            limit 12
        ) r
    ) c
    where c.fights is not null;
$$;

commit;
