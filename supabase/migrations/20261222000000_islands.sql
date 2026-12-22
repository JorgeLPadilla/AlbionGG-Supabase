-- Islas: parcelas de granja, jardín, pasto y criadero con su cultivo o animal y su timer.
-- El catálogo (semillas, animales, tiempos, foco) no se guarda aquí: viene de los datos
-- oficiales del juego en src/data/farming.json. Cada usuario solo ve y edita sus islas.

begin;

create table public.islands (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
    name        text not null check (char_length(btrim(name)) between 1 and 60),
    image_item  text check (image_item is null or char_length(image_item) between 3 and 80),
    created_at  timestamptz not null default now()
);

create index islands_user_idx on public.islands (user_id, created_at);

-- Máximo 20 islas por usuario.
create function public.islands_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if (select count(*) from public.islands where user_id = new.user_id) >= 20 then
        raise exception 'Solo puedes tener hasta 20 islas';
    end if;
    return new;
end;
$$;

create trigger islands_limit
    before insert on public.islands
    for each row execute function public.islands_limit();


-- Cada isla tiene 16 posiciones. Una parcela puede tener un contenido a la vez:
--   crop        semilla plantada en granja o jardín
--   breeding    cría creciendo en pasto o criadero
--   production  animal adulto dando producto (huevos, leche) en pasto
create table public.parcels (
    id             uuid primary key default gen_random_uuid(),
    island_id      uuid not null references public.islands (id) on delete cascade,
    user_id        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
    position       smallint not null check (position between 1 and 16),
    parcel_type    text not null check (parcel_type in ('FARM','GARDEN','PASTURE','CAGE','HOUSE')),
    content_id     text check (content_id is null or char_length(content_id) between 3 and 80),
    phase          text check (phase in ('crop','breeding','production')),
    planted_at     timestamptz,
    ready_at       timestamptz,
    focus_count    smallint not null default 0 check (focus_count between 0 and 30),
    last_focus_at  timestamptz,
    unique (island_id, position),
    constraint parcels_content_complete check (
        (content_id is null and phase is null and planted_at is null and ready_at is null)
        or (content_id is not null and phase is not null and planted_at is not null
            and ready_at is not null and ready_at >= planted_at)
    ),
    constraint parcels_content_fits check (
        content_id is null
        or (phase = 'crop' and parcel_type in ('FARM','GARDEN'))
        or (phase = 'breeding' and parcel_type in ('PASTURE','CAGE'))
        or (phase = 'production' and parcel_type = 'PASTURE')
    )
);

create index parcels_island_idx on public.parcels (island_id, position);
create index parcels_user_idx on public.parcels (user_id);


alter table public.islands enable row level security;
alter table public.parcels enable row level security;

create policy "ver mis islas" on public.islands for select to authenticated
    using (user_id = (select auth.uid()));
create policy "crear isla" on public.islands for insert to authenticated
    with check (user_id = (select auth.uid()));
create policy "editar isla" on public.islands for update to authenticated
    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "borrar isla" on public.islands for delete to authenticated
    using (user_id = (select auth.uid()));

-- Las parcelas solo pueden ir en islas propias.
create policy "ver mis parcelas" on public.parcels for select to authenticated
    using (user_id = (select auth.uid()));
create policy "crear parcela" on public.parcels for insert to authenticated
    with check (
        user_id = (select auth.uid())
        and exists (select 1 from public.islands i where i.id = island_id and i.user_id = (select auth.uid()))
    );
create policy "editar parcela" on public.parcels for update to authenticated
    using (user_id = (select auth.uid()))
    with check (
        user_id = (select auth.uid())
        and exists (select 1 from public.islands i where i.id = island_id and i.user_id = (select auth.uid()))
    );
create policy "borrar parcela" on public.parcels for delete to authenticated
    using (user_id = (select auth.uid()));

grant select, insert, delete on public.islands to authenticated;
grant update (name, image_item) on public.islands to authenticated;
grant select, insert, delete on public.parcels to authenticated;
grant update (parcel_type, content_id, phase, planted_at, ready_at, focus_count, last_focus_at)
    on public.parcels to authenticated;

commit;
