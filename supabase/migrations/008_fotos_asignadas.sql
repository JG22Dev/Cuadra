-- =====================================================================
-- 008 · Que el repartidor vea la foto de los envíos que le asignaste
-- Antes solo veía las fotos de su propia carpeta: las que subía el admin
-- (desde la compu o el celular) no se le mostraban en la app.
-- Se puede correr más de una vez.
-- =====================================================================

drop policy if exists etiquetas_leer on storage.objects;
create policy etiquetas_leer on storage.objects for select to authenticated
  using (
    bucket_id = 'etiquetas'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.es_admin()
      or exists (select 1 from public.cargas c where c.foto_path = storage.objects.name and c.repartidor_id = auth.uid())
    )
  );

create index if not exists cargas_foto_path_idx on public.cargas (foto_path);
