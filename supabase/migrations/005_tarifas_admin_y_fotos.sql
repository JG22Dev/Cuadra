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

-- ---------------------------------------------------------------------
-- Extras de cada repartidor (colectas, horas en depósito, viajes especiales, etc.)
-- Se usa la misma tabla "colectas" con más datos.
-- Cada repartidor anota los suyos: quién se lo paga, si ya lo cobró y cuándo.
-- El admin decide si le corresponde pagarlo a él (lo_pago_yo):
--   null = sin revisar · true = lo paga el admin (entra en la liquidación) · false = no le corresponde.
-- ---------------------------------------------------------------------
alter table public.colectas add column if not exists tipo text not null default 'colecta';
alter table public.colectas add column if not exists quien_paga text not null default 'logistica';
alter table public.colectas add column if not exists quien_paga_detalle text not null default '';
alter table public.colectas add column if not exists cobrado boolean not null default false;
alter table public.colectas add column if not exists cobrado_en date;
alter table public.colectas add column if not exists cobro_estimado date;
alter table public.colectas add column if not exists lo_pago_yo boolean;

alter table public.colectas drop constraint if exists colectas_tipo_check;
alter table public.colectas add constraint colectas_tipo_check check (tipo in ('colecta', 'deposito', 'viaje', 'otro'));
alter table public.colectas drop constraint if exists colectas_quien_paga_check;
alter table public.colectas add constraint colectas_quien_paga_check check (quien_paga in ('admin', 'logistica', 'cliente', 'otro'));

-- Las colectas que ya estaban cargadas se toman como "las paga el admin",
-- porque hasta ahora se sumaban a la liquidación. (Va antes del trigger.)
update public.colectas set lo_pago_yo = true where lo_pago_yo is null;

-- Solo el admin puede decidir "lo pago yo / no me corresponde".
create or replace function public.proteger_lo_pago_yo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then
    if tg_op = 'INSERT' then
      new.lo_pago_yo := null;
    else
      new.lo_pago_yo := old.lo_pago_yo;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists colectas_lo_pago_yo on public.colectas;
create trigger colectas_lo_pago_yo before insert or update on public.colectas
  for each row execute function public.proteger_lo_pago_yo();


-- ---------------------------------------------------------------------
-- Tipo de paquete XL (lo marca el admin; por ahora se cuenta aparte, se paga como corto/largo).
-- ---------------------------------------------------------------------
alter table public.cargas drop constraint if exists cargas_tipo_check;
alter table public.cargas add constraint cargas_tipo_check check (tipo in ('flex', 'turbo', 'particular', 'xl'));
