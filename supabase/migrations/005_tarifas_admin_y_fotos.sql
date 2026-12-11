-- 005: tarifas que fija el admin para cada repartidor, y huella de la foto
-- para detectar la misma foto cargada dos veces.
-- Se puede correr más de una vez sin romper nada.

-- Tarifas del admin: lo que vos le pagás a cada repartidor.
-- Son aparte de las que carga cada repartidor en su app (esas las sigue viendo él).
-- La liquidación usa estas; si no cargaste ninguna para alguien, usa las de él.
create table if not exists public.tarifas_admin (
  repartidor_id uuid primary key references public.perfiles (id) on delete cascade,
  corto numeric(12, 2) not null default 0,
  largo numeric(12, 2) not null default 0,
  sabado numeric(12, 2) not null default 0,
  actualizado_en timestamptz not null default now()
);

alter table public.tarifas_admin enable row level security;

drop policy if exists tarifas_admin_solo_admin on public.tarifas_admin;
create policy tarifas_admin_solo_admin on public.tarifas_admin for all
  using (public.es_admin())
  with check (public.es_admin());

grant select, insert, update, delete on public.tarifas_admin to authenticated;
grant all on public.tarifas_admin to service_role;

-- Huella (md5) de la foto de la etiqueta, para avisar si se carga la misma foto otra vez.
alter table public.cargas add column if not exists foto_hash text;
create index if not exists cargas_foto_hash on public.cargas (repartidor_id, foto_hash) where foto_hash is not null;
