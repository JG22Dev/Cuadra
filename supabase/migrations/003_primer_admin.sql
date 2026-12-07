-- Convierte en ADMIN al usuario que creaste a mano en Authentication > Users.
-- Cambiá 'javier' si usaste otro usuario (es lo que va antes de @cuadra.app).
update public.perfiles
set rol = 'admin', debe_cambiar_password = false, nombre = 'Javier'
where usuario = 'javier';

select usuario, rol from public.perfiles;
