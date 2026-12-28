-- Radar: el historial se pide en partes. Todo junto, Supabase cortaba la consulta por tardada (3 s para la app).
-- Es radar_feed con un final: kills desde `p_from` y antes de `p_to` (null = hasta la más nueva).
--
-- Se pega entero en el SQL Editor. No hay que volver a publicar `collect-kills`.

create or replace function public.radar_feed_slice(
    p_server text, p_from timestamptz, p_to timestamptz default null, p_min_ip integer default 0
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
                where e.server = p_server and e.ip >= p_min_ip
                  and e.at >= greatest(p_from, now() - interval '24 hours') and e.at < coalesce(p_to, 'infinity')
                order by e.at desc
                limit 8000
            ) r
        ), '[]')
    );
$$;
revoke execute on function public.radar_feed_slice(text, timestamptz, timestamptz, integer) from public;
grant execute on function public.radar_feed_slice(text, timestamptz, timestamptz, integer) to anon, authenticated;
