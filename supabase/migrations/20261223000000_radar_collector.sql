-- Recolector del radar de dúos: una sola lectura por minuto de la API de Albion para todos los usuarios.
-- La función `collect-kills` (supabase/functions) lee las kills nuevas y las guarda aquí ya filtradas;
-- la app pide `radar_feed` y no toca la API de Albion para el radar.
--
-- Se puede pegar entero en el SQL Editor. Si tu proyecto es otro, cambia la dirección del final.

begin;

-- Kills útiles para el radar: las de dúos y las muertes de quienes jugaban en dúo.
-- `data` va recortada (ver slim() en la función) y el inventario aparte, porque solo se ve en el recap.
create table public.radar_events (
    server      text not null check (server in ('americas','europe','asia')),
    event_id    bigint not null,
    seq         bigint generated always as identity,
    at          timestamptz not null,
    ip          integer not null,        -- para pedir solo lo que pasa el filtro de IP de cada quien
    data        jsonb not null,
    inventory   jsonb,
    primary key (server, event_id)
);
create index radar_events_at_idx on public.radar_events (server, at desc);
create index radar_events_seq_idx on public.radar_events (server, seq);

-- Con quién jugaba cada quien la última vez que se le vio en dúo: la API no dice el grupo de la víctima.
create table public.radar_partners (
    server      text not null,
    player_id   text not null,
    mate        jsonb not null,
    at          timestamptz not null,
    primary key (server, player_id)
);
create index radar_partners_at_idx on public.radar_partners (at);

create table public.radar_state (
    server        text primary key check (server in ('americas','europe','asia')),
    started_at    timestamptz not null default '-infinity',
    finished_at   timestamptz,           -- última lectura que terminó bien
    newest_at     timestamptz,           -- kill más nueva que publicó Albion
    last_event_id bigint not null default 0,
    error         text
);
insert into public.radar_state (server) values ('americas');

-- Nadie las lee ni escribe directo: solo por las funciones de abajo.
alter table public.radar_events enable row level security;
alter table public.radar_partners enable row level security;
alter table public.radar_state enable row level security;
revoke all on public.radar_events, public.radar_partners, public.radar_state from public, anon, authenticated;

-- ---- Para el recolector (solo la llave secreta) ----

-- Aparta el turno. Devuelve null si otra lectura empezó hace menos de 40 s, así que llamar
-- a la función de más no provoca más consultas a Albion.
create function public.collector_claim(p_server text)
returns bigint
language sql volatile security definer set search_path = ''
as $$
    update public.radar_state set started_at = now()
    where server = p_server and started_at < now() - interval '40 seconds'
    returning last_event_id;
$$;

-- De estos jugadores, quiénes tienen pareja vista en las últimas 3 horas y a quiénes rastrea alguien.
create function public.collector_lookup(p_server text, p_players text[])
returns jsonb
language sql stable security definer set search_path = ''
as $$
    select jsonb_build_object(
        'partners', coalesce((
            select jsonb_object_agg(player_id, jsonb_build_object('mate', mate, 'at', at))
            from public.radar_partners
            where server = p_server and player_id = any (p_players) and at > now() - interval '3 hours'
        ), '{}'),
        'tracked', coalesce((
            select jsonb_agg(distinct player_id) from public.tracked_players
            where server = p_server and player_id = any (p_players)
        ), '[]')
    );
$$;

create function public.collector_save(
    p_server text, p_events jsonb, p_partners jsonb, p_newest timestamptz, p_last_event bigint
)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
    n integer;
begin
    insert into public.radar_partners (server, player_id, mate, at)
    select p_server, x.player_id, x.mate, x.at
    from jsonb_to_recordset(p_partners) as x (player_id text, mate jsonb, at timestamptz)
    on conflict (server, player_id) do update
        set mate = excluded.mate, at = excluded.at
        where excluded.at > radar_partners.at;

    insert into public.radar_events (server, event_id, at, ip, data, inventory)
    select p_server, x.event_id, x.at, x.ip, x.data, x.inventory
    from jsonb_to_recordset(p_events) as x (event_id bigint, at timestamptz, ip integer, data jsonb, inventory jsonb)
    where not exists (
        select 1 from public.radar_events r where r.server = p_server and r.event_id = x.event_id
    )
    on conflict (server, event_id) do nothing;
    get diagnostics n = row_count;

    update public.radar_state
    set finished_at = now(), error = null,
        newest_at = greatest(newest_at, p_newest),
        last_event_id = greatest(last_event_id, p_last_event)
    where server = p_server;
    return n;
end;
$$;

create function public.collector_fail(p_server text, p_error text)
returns void
language sql volatile security definer set search_path = ''
as $$
    update public.radar_state set error = left(p_error, 300) where server = p_server;
$$;

revoke execute on function
    public.collector_claim(text), public.collector_lookup(text, text[]),
    public.collector_save(text, jsonb, jsonb, timestamptz, bigint), public.collector_fail(text, text)
    from public, anon, authenticated;
grant execute on function
    public.collector_claim(text), public.collector_lookup(text, text[]),
    public.collector_save(text, jsonb, jsonb, timestamptz, bigint), public.collector_fail(text, text)
    to service_role;

-- ---- Para la app ----

-- Kills guardadas desde una hora, con ese IP o más, y posteriores a `p_after` (el último `seq` que ya se tiene).
-- `active` dice si el recolector está al día; si no, la app lee la API de Albion por su cuenta.
create function public.radar_feed(
    p_server text, p_from timestamptz, p_after bigint default 0, p_min_ip integer default 0
)
returns jsonb
language sql stable security definer set search_path = ''
as $$
    select jsonb_build_object(
        'active', coalesce((select finished_at > now() - interval '5 minutes' from public.radar_state where server = p_server), false),
        'finished_at', (select finished_at from public.radar_state where server = p_server),
        'newest_at', (select newest_at from public.radar_state where server = p_server),
        'seq', coalesce((select max(seq) from public.radar_events where server = p_server), 0),
        'events', coalesce((
            select jsonb_agg(r.data order by r.at desc)
            from (
                select e.data, e.at from public.radar_events e
                where e.server = p_server and e.seq > p_after and e.ip >= p_min_ip
                  and e.at >= greatest(p_from, now() - interval '24 hours')
                order by e.at desc
                limit 8000
            ) r
        ), '[]')
    );
$$;

create function public.radar_inventory(p_server text, p_event bigint)
returns jsonb
language sql stable security definer set search_path = ''
as $$
    select inventory from public.radar_events where server = p_server and event_id = p_event;
$$;

revoke execute on function public.radar_feed(text, timestamptz, bigint, integer), public.radar_inventory(text, bigint) from public;
grant execute on function public.radar_feed(text, timestamptz, bigint, integer), public.radar_inventory(text, bigint)
    to anon, authenticated;

-- Lo de más de 24 horas se borra.
create function public.radar_cleanup()
returns void
language sql volatile security definer set search_path = ''
as $$
    delete from public.radar_events where at < now() - interval '24 hours';
    delete from public.radar_partners where at < now() - interval '24 hours';
$$;
revoke execute on function public.radar_cleanup() from public, anon, authenticated;

commit;

-- ---- Tareas programadas ----

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Cada minuto se llama a la función recolectora.
select cron.schedule('radar-collect', '* * * * *', $$
    select net.http_post(
        url := 'https://ifrozzhaklhasqwfmyhj.supabase.co/functions/v1/collect-kills',
        body := '{}'::jsonb,
        timeout_milliseconds := 55000
    );
$$);

-- Cada hora se limpia lo viejo y el historial de las propias tareas.
select cron.schedule('radar-cleanup', '7 * * * *', $$
    select public.radar_cleanup();
    delete from cron.job_run_details where end_time < now() - interval '1 day';
$$);
