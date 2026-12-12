-- =====================================================================
-- 006 · Revisión de cargas
-- El admin compara lo que cargó cada repartidor (con el listado de la
-- logística o con sus propias fotos) y lo da por bueno o lo corrige.
-- =====================================================================

alter table public.cargas add column if not exists revisado_en timestamptz;
alter table public.cargas add column if not exists revisado_por uuid references public.perfiles(id) on delete set null;

-- Solo el admin puede marcar una carga como revisada.
-- Si el repartidor después cambia los datos, vuelve a quedar "sin revisar".
create or replace function public.cuidar_revision() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then
    if tg_op = 'INSERT' then
      new.revisado_en := null;
      new.revisado_por := null;
    else
      new.revisado_en := old.revisado_en;
      new.revisado_por := old.revisado_por;
      if (new.direccion, new.localidad, new.partido, new.distancia, new.tipo)
         is distinct from (old.direccion, old.localidad, old.partido, old.distancia, old.tipo) then
        new.revisado_en := null;
        new.revisado_por := null;
      end if;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists cargas_revision on public.cargas;
create trigger cargas_revision before insert or update on public.cargas
  for each row execute function public.cuidar_revision();
