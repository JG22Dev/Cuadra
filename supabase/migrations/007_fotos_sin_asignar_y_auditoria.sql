-- =====================================================================
-- 007 · Fotos sin asignar + Auditoría
--  1) El admin puede cargar fotos de etiquetas "sin asignar" y repartirlas
--     después desde el panel (Asignar envíos → Desde fotos).
--  2) Auditoría: queda registrado quién cambió qué y cuándo (admin y
--     repartidores), y qué páginas miró el admin. Solo el admin la ve.
-- Se puede correr más de una vez.
-- =====================================================================

-- 1) Fotos sin asignar -------------------------------------------------
alter table public.cargas add column if not exists por_asignar boolean not null default false;
create index if not exists cargas_por_asignar_idx on public.cargas (por_asignar) where por_asignar;

-- 2) Auditoría ---------------------------------------------------------
create table if not exists public.auditoria (
  id bigint generated always as identity primary key,
  en timestamptz not null default now(),
  usuario_id uuid references public.perfiles (id) on delete set null, -- quién lo hizo (null = sistema / SQL)
  accion text not null check (accion in ('crear', 'cambiar', 'borrar', 'ver')),
  tabla text not null,
  fila_id text,
  cambios jsonb, -- { campo: [antes, después] }
  datos jsonb, -- un resumen de la fila (o la página, si es "ver")
  repartidor_id uuid -- de quién es el dato, para filtrar
);
create index if not exists auditoria_en_idx on public.auditoria (en desc);
create index if not exists auditoria_usuario_idx on public.auditoria (usuario_id, en desc);
create index if not exists auditoria_repartidor_idx on public.auditoria (repartidor_id, en desc);

alter table public.auditoria enable row level security;
drop policy if exists auditoria_leer on public.auditoria;
create policy auditoria_leer on public.auditoria for select using (public.es_admin());
-- Desde la app solo se anotan las páginas que uno mira ("ver"); los cambios los anota la base sola.
drop policy if exists auditoria_ver on public.auditoria;
create policy auditoria_ver on public.auditoria for insert with check (accion = 'ver' and usuario_id = auth.uid());
grant select, insert on public.auditoria to authenticated;

create or replace function public.auditar() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_viejo jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_nuevo jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_fila jsonb := coalesce(v_nuevo, v_viejo);
  v_cambios jsonb := '{}'::jsonb;
  v_clave text;
  -- campos que cambian solos o no dicen nada (ubicación del mapa, huellas, fechas internas)
  v_ignorar text[] := array['lat', 'lng', 'foto_hash', 'creado_en', 'actualizado_en', 'client_id', 'revisado_por'];
  v_resumen text[] := array['direccion', 'localidad', 'codigo', 'tipo', 'lugar', 'monto', 'nombre', 'apellido', 'usuario', 'fecha', 'semana_inicio', 'estado'];
  v_datos jsonb := '{}'::jsonb;
begin
  if tg_op = 'UPDATE' then
    for v_clave in select jsonb_object_keys(v_nuevo) loop
      if not v_clave = any (v_ignorar) and (v_viejo -> v_clave) is distinct from (v_nuevo -> v_clave) then
        v_cambios := v_cambios || jsonb_build_object(v_clave, jsonb_build_array(v_viejo -> v_clave, v_nuevo -> v_clave));
      end if;
    end loop;
    if v_cambios = '{}'::jsonb then
      return null; -- no cambió nada que importe (por ejemplo, el mapa guardó la ubicación)
    end if;
  end if;
  for v_clave in select unnest(v_resumen) loop
    if v_fila ? v_clave then
      v_datos := v_datos || jsonb_build_object(v_clave, v_fila -> v_clave);
    end if;
  end loop;
  insert into public.auditoria (usuario_id, accion, tabla, fila_id, cambios, datos, repartidor_id)
  values (
    auth.uid(),
    case tg_op when 'INSERT' then 'crear' when 'UPDATE' then 'cambiar' else 'borrar' end,
    tg_table_name,
    coalesce(v_fila ->> 'id', v_fila ->> 'repartidor_id', v_fila ->> 'fecha'),
    nullif(v_cambios, '{}'::jsonb),
    v_datos,
    case when tg_table_name = 'perfiles' then (v_fila ->> 'id')::uuid else (v_fila ->> 'repartidor_id')::uuid end
  );
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['cargas', 'colectas', 'adelantos', 'pagos', 'tarifas', 'tarifas_admin', 'tarifas_logistica', 'perfiles', 'localidades', 'cierres'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists %I on public.%I', t || '_auditoria', t);
      execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.auditar()', t || '_auditoria', t);
    end if;
  end loop;
end $$;
