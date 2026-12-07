-- =====================================================================
-- Cuadra — esquema de la base de datos
-- Pegar entero en Supabase > SQL Editor > New query > Run.
-- Se puede correr más de una vez sin romper nada.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Perfiles: un registro por cada usuario (repartidor o admin)
-- ---------------------------------------------------------------------
create table if not exists public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  usuario text not null unique,
  nombre text not null default '',
  apellido text not null default '',
  telefono text not null default '',
  rol text not null default 'repartidor' check (rol in ('admin', 'repartidor')),
  activo boolean not null default true,
  debe_cambiar_password boolean not null default true,
  creado_en timestamptz not null default now()
);

-- Cuando se crea un usuario en Auth, se crea su perfil automáticamente.
create or replace function public.crear_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (id, usuario, nombre, apellido, telefono, rol)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'usuario', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data ->> 'nombre', ''),
    coalesce(new.raw_user_meta_data ->> 'apellido', ''),
    coalesce(new.raw_user_meta_data ->> 'telefono', ''),
    coalesce(new.raw_user_meta_data ->> 'rol', 'repartidor')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.crear_perfil();

-- ¿El usuario que hace la consulta es admin?
create or replace function public.es_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and rol = 'admin' and activo);
$$;

-- ---------------------------------------------------------------------
-- Zonas: localidades con su partido y si son corto o largo
-- ---------------------------------------------------------------------
create table if not exists public.localidades (
  id bigint generated always as identity primary key,
  nombre text not null,
  partido text not null,
  distancia text not null check (distancia in ('corto', 'largo')),
  parcial boolean not null default false, -- el partido se cubre solo en parte
  unique (nombre, partido)
);

-- ---------------------------------------------------------------------
-- Tarifas: cada repartidor carga las suyas; la logística tiene las propias
-- ---------------------------------------------------------------------
create table if not exists public.tarifas (
  repartidor_id uuid primary key references public.perfiles (id) on delete cascade,
  corto numeric(12, 2) not null default 0,
  largo numeric(12, 2) not null default 0,
  sabado numeric(12, 2) not null default 0,
  actualizado_en timestamptz not null default now()
);

create table if not exists public.tarifas_logistica (
  id int primary key default 1 check (id = 1),
  nombre text not null default 'Garano',
  corto numeric(12, 2) not null default 0,
  largo numeric(12, 2) not null default 0,
  sabado numeric(12, 2) not null default 0
);
insert into public.tarifas_logistica (id) values (1) on conflict do nothing;

-- ---------------------------------------------------------------------
-- Cargas: cada paquete que carga un repartidor
-- ---------------------------------------------------------------------
create table if not exists public.cargas (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,           -- lo genera el celular: evita duplicados al sincronizar
  repartidor_id uuid not null references public.perfiles (id) on delete cascade,
  codigo text,                              -- código leído del QR (Flex) si lo hay
  direccion text not null default '',
  localidad text not null default '',
  partido text not null default '',
  tipo text not null default 'flex' check (tipo in ('flex', 'turbo', 'particular')),
  distancia text not null default 'corto' check (distancia in ('corto', 'largo')),
  distancia_cambiada boolean not null default false, -- el repartidor cambió lo sugerido
  estado text not null default 'entregado' check (estado in ('entregado', 'ausente', 'rechazado', 'pendiente', 'devuelto')),
  fecha_retiro date not null default (now() at time zone 'America/Argentina/Buenos_Aires')::date,
  fecha_entrega date,
  intentos int not null default 1,
  nota text not null default '',
  foto_path text,                           -- foto de la etiqueta en Storage
  lat double precision,
  lng double precision,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create unique index if not exists cargas_codigo_unico on public.cargas (codigo) where codigo is not null and codigo <> '';
create index if not exists cargas_repartidor_fecha on public.cargas (repartidor_id, fecha_retiro);
create index if not exists cargas_fecha on public.cargas (fecha_retiro);

create or replace function public.tocar_actualizado()
returns trigger language plpgsql as $$
begin new.actualizado_en = now(); return new; end $$;
drop trigger if exists cargas_actualizado on public.cargas;
create trigger cargas_actualizado before update on public.cargas
  for each row execute function public.tocar_actualizado();

-- ---------------------------------------------------------------------
-- Colectas, adelantos y pagos
-- ---------------------------------------------------------------------
create table if not exists public.colectas (
  id uuid primary key default gen_random_uuid(),
  repartidor_id uuid not null references public.perfiles (id) on delete cascade,
  fecha date not null default (now() at time zone 'America/Argentina/Buenos_Aires')::date,
  lugar text not null,
  cantidad int not null default 0,
  monto numeric(12, 2) not null default 0,
  nota text not null default '',
  creado_en timestamptz not null default now()
);

create table if not exists public.adelantos (
  id uuid primary key default gen_random_uuid(),
  repartidor_id uuid not null references public.perfiles (id) on delete cascade,
  fecha date not null default (now() at time zone 'America/Argentina/Buenos_Aires')::date,
  monto numeric(12, 2) not null,
  quien_dio text not null default 'admin' check (quien_dio in ('admin', 'logistica')),
  nota text not null default '',
  creado_en timestamptz not null default now()
);

create table if not exists public.pagos (
  id uuid primary key default gen_random_uuid(),
  repartidor_id uuid not null references public.perfiles (id) on delete cascade,
  semana_inicio date not null,              -- lunes de la semana liquidada
  monto numeric(12, 2) not null,
  pagado_en timestamptz not null default now(),
  unique (repartidor_id, semana_inicio)
);

-- ---------------------------------------------------------------------
-- Cierres del día (comparación contra la lista de la logística)
-- ---------------------------------------------------------------------
create table if not exists public.cierres (
  fecha date primary key,
  codigos_lista text[] not null default '{}',
  resumen jsonb not null default '{}',
  cerrado_por uuid references public.perfiles (id),
  cerrado_en timestamptz not null default now()
);

-- =====================================================================
-- Permisos (Row Level Security)
-- Repartidor: ve y edita solo lo suyo. Admin: ve y edita todo.
-- =====================================================================
alter table public.perfiles enable row level security;
alter table public.localidades enable row level security;
alter table public.tarifas enable row level security;
alter table public.tarifas_logistica enable row level security;
alter table public.cargas enable row level security;
alter table public.colectas enable row level security;
alter table public.adelantos enable row level security;
alter table public.pagos enable row level security;
alter table public.cierres enable row level security;

-- perfiles
drop policy if exists perfiles_leer on public.perfiles;
create policy perfiles_leer on public.perfiles for select using (id = auth.uid() or public.es_admin());
drop policy if exists perfiles_admin on public.perfiles;
create policy perfiles_admin on public.perfiles for update using (public.es_admin()) with check (public.es_admin());

-- localidades: todos leen, solo admin edita
drop policy if exists localidades_leer on public.localidades;
create policy localidades_leer on public.localidades for select using (auth.uid() is not null);
drop policy if exists localidades_admin on public.localidades;
create policy localidades_admin on public.localidades for all using (public.es_admin()) with check (public.es_admin());

-- tarifas del repartidor
drop policy if exists tarifas_propias on public.tarifas;
create policy tarifas_propias on public.tarifas for all
  using (repartidor_id = auth.uid() or public.es_admin())
  with check (repartidor_id = auth.uid() or public.es_admin());

-- tarifas de la logística: solo admin
drop policy if exists tarifas_logistica_admin on public.tarifas_logistica;
create policy tarifas_logistica_admin on public.tarifas_logistica for all using (public.es_admin()) with check (public.es_admin());

-- cargas
drop policy if exists cargas_leer on public.cargas;
create policy cargas_leer on public.cargas for select using (repartidor_id = auth.uid() or public.es_admin());
drop policy if exists cargas_insertar on public.cargas;
create policy cargas_insertar on public.cargas for insert with check (repartidor_id = auth.uid() or public.es_admin());
drop policy if exists cargas_editar on public.cargas;
create policy cargas_editar on public.cargas for update
  using (repartidor_id = auth.uid() or public.es_admin())
  with check (repartidor_id = auth.uid() or public.es_admin());
drop policy if exists cargas_borrar on public.cargas;
create policy cargas_borrar on public.cargas for delete using (repartidor_id = auth.uid() or public.es_admin());

-- colectas: cada uno las suyas
drop policy if exists colectas_propias on public.colectas;
create policy colectas_propias on public.colectas for all
  using (repartidor_id = auth.uid() or public.es_admin())
  with check (repartidor_id = auth.uid() or public.es_admin());

-- adelantos y pagos: el repartidor los ve, solo el admin los carga
drop policy if exists adelantos_leer on public.adelantos;
create policy adelantos_leer on public.adelantos for select using (repartidor_id = auth.uid() or public.es_admin());
drop policy if exists adelantos_admin on public.adelantos;
create policy adelantos_admin on public.adelantos for all using (public.es_admin()) with check (public.es_admin());

drop policy if exists pagos_leer on public.pagos;
create policy pagos_leer on public.pagos for select using (repartidor_id = auth.uid() or public.es_admin());
drop policy if exists pagos_admin on public.pagos;
create policy pagos_admin on public.pagos for all using (public.es_admin()) with check (public.es_admin());

-- cierres: solo admin
drop policy if exists cierres_admin on public.cierres;
create policy cierres_admin on public.cierres for all using (public.es_admin()) with check (public.es_admin());

-- El repartidor marca que ya cambió su contraseña (no puede tocar otros campos de su perfil)
create or replace function public.marcar_password_cambiada()
returns void language sql security definer set search_path = public as $$
  update public.perfiles set debe_cambiar_password = false where id = auth.uid();
$$;
grant execute on function public.marcar_password_cambiada() to authenticated;

-- =====================================================================
-- Fotos de etiquetas (Storage). Carpeta por repartidor: <id>/<archivo>.jpg
-- =====================================================================
insert into storage.buckets (id, name, public)
values ('etiquetas', 'etiquetas', false)
on conflict (id) do nothing;

drop policy if exists etiquetas_subir on storage.objects;
create policy etiquetas_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'etiquetas' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists etiquetas_leer on storage.objects;
create policy etiquetas_leer on storage.objects for select to authenticated
  using (bucket_id = 'etiquetas' and ((storage.foldername(name))[1] = auth.uid()::text or public.es_admin()));
drop policy if exists etiquetas_borrar on storage.objects;
create policy etiquetas_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'etiquetas' and ((storage.foldername(name))[1] = auth.uid()::text or public.es_admin()));
