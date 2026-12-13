-- =====================================================================
-- 010 · Cuatro zonas, como Garano: CABA · Corto (GBA 1) · Largo (GBA 2) · XL (GBA 3)
--  - Las cargas y las localidades aceptan las 4 zonas.
--  - Tarifas con precio para CABA y XL (si quedan en 0, CABA se paga como
--    Corto y XL como Largo).
--  - NO cambia ningún envío ya cargado: solo amplía lo que se puede elegir
--    y agrega localidades nuevas a la guía (las que ya tenés no se tocan).
--  - Se suman las localidades de la guía de zonas de Garano (no se pisan las tuyas).
-- Se puede correr más de una vez.
-- =====================================================================

alter table public.localidades drop constraint if exists localidades_distancia_check;
alter table public.localidades add constraint localidades_distancia_check check (distancia in ('caba', 'corto', 'largo', 'xl'));
alter table public.cargas drop constraint if exists cargas_distancia_check;
alter table public.cargas add constraint cargas_distancia_check check (distancia in ('caba', 'corto', 'largo', 'xl'));

alter table public.tarifas add column if not exists caba numeric(12, 2) not null default 0;
alter table public.tarifas add column if not exists xl numeric(12, 2) not null default 0;
alter table public.tarifas_logistica add column if not exists caba numeric(12, 2) not null default 0;
alter table public.tarifas_logistica add column if not exists xl numeric(12, 2) not null default 0;
do $$
begin
  if to_regclass('public.tarifas_admin') is not null then
    alter table public.tarifas_admin add column if not exists caba numeric(12, 2) not null default 0;
    alter table public.tarifas_admin add column if not exists xl numeric(12, 2) not null default 0;
  end if;
end $$;

insert into public.localidades (nombre, partido, distancia, parcial) values
  ('CABA', 'CABA', 'caba', false),
  ('Capital Federal', 'CABA', 'caba', false),
  ('Ciudad Autónoma de Buenos Aires', 'CABA', 'caba', false),
  ('Ciudad de Buenos Aires', 'CABA', 'caba', false),
  ('Puerto Madero', 'CABA', 'caba', false),
  ('Palermo', 'CABA', 'caba', false),
  ('Núñez', 'CABA', 'caba', false),
  ('Villa Urquiza', 'CABA', 'caba', false),
  ('Villa Devoto', 'CABA', 'caba', false),
  ('Villa Crespo', 'CABA', 'caba', false),
  ('Villa del Parque', 'CABA', 'caba', false),
  ('Villa Lugano', 'CABA', 'caba', false),
  ('Villa Luro', 'CABA', 'caba', false),
  ('Villa Ortúzar', 'CABA', 'caba', false),
  ('Villa Pueyrredón', 'CABA', 'caba', false),
  ('Villa Real', 'CABA', 'caba', false),
  ('Villa Riachuelo', 'CABA', 'caba', false),
  ('Villa Santa Rita', 'CABA', 'caba', false),
  ('Villa Soldati', 'CABA', 'caba', false),
  ('Villa General Mitre', 'CABA', 'caba', false),
  ('Parque Chas', 'CABA', 'caba', false),
  ('Parque Patricios', 'CABA', 'caba', false),
  ('Parque Chacabuco', 'CABA', 'caba', false),
  ('Parque Avellaneda', 'CABA', 'caba', false),
  ('Nueva Pompeya', 'CABA', 'caba', false),
  ('Monte Castro', 'CABA', 'caba', false),
  ('San Cristóbal', 'CABA', 'caba', false),
  ('San Nicolás', 'CABA', 'caba', false),
  ('San Telmo', 'CABA', 'caba', false),
  ('Vélez Sarsfield', 'CABA', 'caba', false),
  ('Balvanera', 'CABA', 'caba', false),
  ('Barracas', 'CABA', 'caba', false),
  ('Caballito', 'CABA', 'caba', false),
  ('Chacarita', 'CABA', 'caba', false),
  ('Coghlan', 'CABA', 'caba', false),
  ('Colegiales', 'CABA', 'caba', false),
  ('Floresta', 'CABA', 'caba', false),
  ('La Boca', 'CABA', 'caba', false),
  ('La Paternal', 'CABA', 'caba', false),
  ('Mataderos', 'CABA', 'caba', false),
  ('Montserrat', 'CABA', 'caba', false),
  ('Agronomía', 'CABA', 'caba', false),
  ('Versalles', 'CABA', 'caba', false),
  ('Recoleta', 'CABA', 'caba', false),
  ('Hurlingham', 'Hurlingham', 'corto', false),
  ('Ituzaingó', 'Ituzaingó', 'corto', false),
  ('Morón', 'Morón', 'corto', false),
  ('Castelar', 'Morón', 'corto', false),
  ('Haedo', 'Morón', 'corto', false),
  ('El Palomar', 'Morón', 'corto', false),
  ('San Fernando', 'San Fernando', 'corto', false),
  ('Victoria', 'San Fernando', 'corto', false),
  ('San Isidro', 'San Isidro', 'corto', false),
  ('Martínez', 'San Isidro', 'corto', false),
  ('Boulogne', 'San Isidro', 'corto', false),
  ('General San Martín', 'General San Martín', 'corto', false),
  ('Villa Ballester', 'General San Martín', 'corto', false),
  ('José León Suárez', 'General San Martín', 'corto', false),
  ('Tres de Febrero', 'Tres de Febrero', 'corto', false),
  ('Caseros', 'Tres de Febrero', 'corto', false),
  ('Ciudadela', 'Tres de Febrero', 'corto', false),
  ('Vicente López', 'Vicente López', 'corto', false),
  ('Olivos', 'Vicente López', 'corto', false),
  ('Florida', 'Vicente López', 'corto', false),
  ('Munro', 'Vicente López', 'corto', false),
  ('La Matanza norte', 'La Matanza', 'corto', false),
  ('San Justo', 'La Matanza', 'corto', false),
  ('Ramos Mejía', 'La Matanza', 'corto', false),
  ('Lomas del Mirador', 'La Matanza', 'corto', false),
  ('Villa Madero', 'La Matanza', 'corto', false),
  ('Tapiales', 'La Matanza', 'corto', false),
  ('Aldo Bonzi', 'La Matanza', 'corto', false),
  ('Villa Celina', 'La Matanza', 'corto', false),
  ('Villa Insuperable', 'La Matanza', 'corto', false),
  ('Villa Eduardo Madero', 'La Matanza', 'corto', false),
  ('Eduardo Madero', 'La Matanza', 'corto', false),
  ('Esteban Echeverría', 'Esteban Echeverría', 'largo', false),
  ('Monte Grande', 'Esteban Echeverría', 'largo', false),
  ('Ezeiza', 'Ezeiza', 'largo', false),
  ('José C. Paz', 'José C. Paz', 'largo', false),
  ('Merlo', 'Merlo', 'largo', false),
  ('Paso del Rey', 'Moreno', 'largo', false),
  ('San Miguel', 'San Miguel', 'largo', false),
  ('Bella Vista', 'San Miguel', 'largo', false),
  ('Tigre', 'Tigre', 'largo', false),
  ('Don Torcuato', 'Tigre', 'largo', false),
  ('General Pacheco', 'Tigre', 'largo', false),
  ('Malvinas Argentinas', 'Malvinas Argentinas', 'largo', false),
  ('Grand Bourg', 'Malvinas Argentinas', 'largo', false),
  ('La Matanza sur', 'La Matanza', 'largo', false),
  ('Matanza sur', 'La Matanza', 'largo', false),
  ('González Catán', 'La Matanza', 'largo', false),
  ('Gregorio de Laferrere', 'La Matanza', 'largo', false),
  ('Isidro Casanova', 'La Matanza', 'largo', false),
  ('Rafael Castillo', 'La Matanza', 'largo', false),
  ('Ciudad Evita', 'La Matanza', 'largo', false),
  ('Virrey del Pino', 'La Matanza', 'largo', false),
  ('20 de Junio', 'La Matanza', 'largo', false),
  ('Veinte de Junio', 'La Matanza', 'largo', false),
  ('Troncos del Talar', 'Tigre', 'largo', false),
  ('Berisso', 'Berisso', 'xl', false),
  ('Ensenada', 'Ensenada', 'xl', false),
  ('La Plata', 'La Plata', 'xl', false),
  ('Campana', 'Campana', 'xl', false),
  ('Zárate', 'Zárate', 'xl', false),
  ('Cañuelas', 'Cañuelas', 'xl', false),
  ('Belén de Escobar', 'Escobar', 'xl', false),
  ('Escobar', 'Escobar', 'xl', false),
  ('Ingeniero Maschwitz', 'Escobar', 'xl', false),
  ('Pilar', 'Pilar', 'xl', false),
  ('Del Viso', 'Pilar', 'xl', false),
  ('Presidente Derqui', 'Pilar', 'xl', false),
  ('Derqui', 'Pilar', 'xl', false),
  ('General Rodríguez', 'General Rodríguez', 'xl', false),
  ('Guernica', 'Presidente Perón', 'xl', false),
  ('Luján', 'Luján', 'xl', false),
  ('Marcos Paz', 'Marcos Paz', 'xl', false),
  ('San Vicente', 'San Vicente', 'xl', false)
on conflict (nombre, partido) do nothing;
