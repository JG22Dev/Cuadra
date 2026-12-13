-- =====================================================================
-- 009 · Tickets (hojas de control por repartidor)
-- Cada vez que asignás envíos e imprimís el ticket, queda guardado acá
-- con su número, para volver a imprimirlo. Solo el admin lo ve.
-- Se puede correr más de una vez.
-- =====================================================================

create table if not exists public.tickets (
  id bigint generated always as identity primary key, -- el número del ticket
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid() references public.perfiles (id) on delete set null,
  repartidor_id uuid not null references public.perfiles (id) on delete cascade,
  fecha date not null,
  cantidades jsonb not null, -- { corto, largo, xl, total }
  envios uuid[] not null default '{}', -- ids de las cargas del ticket
  nota text
);
create index if not exists tickets_repartidor_idx on public.tickets (repartidor_id, id desc);

alter table public.tickets enable row level security;
drop policy if exists tickets_admin on public.tickets;
create policy tickets_admin on public.tickets for all using (public.es_admin()) with check (public.es_admin());
grant select, insert, update, delete on public.tickets to authenticated;

-- Queda en Actividad
do $$
begin
  if to_regprocedure('public.auditar()') is not null then
    drop trigger if exists tickets_auditoria on public.tickets;
    create trigger tickets_auditoria after insert or update or delete on public.tickets for each row execute function public.auditar();
  end if;
end $$;
