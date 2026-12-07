-- Permisos de acceso a las tablas para los usuarios que inician sesión.
-- Los proyectos nuevos de Supabase ya no los dan solos. Qué fila ve cada uno
-- lo siguen controlando las reglas (RLS) de 001_esquema.sql: un repartidor solo ve lo suyo.
-- Los visitantes sin sesión (anon) no tienen ningún acceso.
grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

grant execute on function public.es_admin() to authenticated;
grant execute on function public.marcar_password_cambiada() to authenticated;

-- Para tablas que se agreguen en el futuro
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant all on tables to service_role;
