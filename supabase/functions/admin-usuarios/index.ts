// Función del servidor para que el admin cree usuarios y les cambie la contraseña.
// Necesita la clave "service_role", que nunca va en la app: solo vive acá, en Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';

const DOMINIO = 'cuadra.app'; // los usuarios entran con "usuario"; por dentro es usuario@cuadra.app

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function responder(cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return responder({ error: 'Método no permitido' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const servicio = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  // ¿Quién llama? Tiene que ser un admin activo.
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data: quien } = await servicio.auth.getUser(token);
  if (!quien?.user) return responder({ error: 'Sesión inválida' }, 401);
  const { data: perfil } = await servicio.from('perfiles').select('rol, activo').eq('id', quien.user.id).single();
  if (!perfil || perfil.rol !== 'admin' || !perfil.activo) return responder({ error: 'Solo el admin puede hacer esto' }, 403);

  let body: Record<string, string>;
  try {
    body = await req.json();
  } catch {
    return responder({ error: 'Datos inválidos' }, 400);
  }

  const usuario = (body.usuario ?? '').trim().toLowerCase();

  if (body.accion === 'crear') {
    if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) {
      return responder({ error: 'El usuario debe tener entre 3 y 30 letras o números, sin espacios' }, 400);
    }
    if ((body.password ?? '').length < 6) return responder({ error: 'La contraseña debe tener al menos 6 caracteres' }, 400);
    const rol = body.rol === 'admin' ? 'admin' : 'repartidor';
    const { data, error } = await servicio.auth.admin.createUser({
      email: `${usuario}@${DOMINIO}`,
      password: body.password,
      email_confirm: true,
      user_metadata: {
        usuario,
        nombre: body.nombre ?? '',
        apellido: body.apellido ?? '',
        telefono: body.telefono ?? '',
        rol,
      },
    });
    if (error) {
      const yaExiste = /already|registered|exists/i.test(error.message);
      return responder({ error: yaExiste ? 'Ese usuario ya existe' : error.message }, 400);
    }
    return responder({ ok: true, id: data.user.id });
  }

  if (body.accion === 'nueva_password') {
    if ((body.password ?? '').length < 6) return responder({ error: 'La contraseña debe tener al menos 6 caracteres' }, 400);
    const { error } = await servicio.auth.admin.updateUserById(body.id, { password: body.password });
    if (error) return responder({ error: error.message }, 400);
    await servicio.from('perfiles').update({ debe_cambiar_password: true }).eq('id', body.id);
    return responder({ ok: true });
  }

  if (body.accion === 'activar' || body.accion === 'desactivar') {
    const activo = body.accion === 'activar';
    if (body.id === quien.user.id && !activo) return responder({ error: 'No podés desactivarte a vos mismo' }, 400);
    const { error } = await servicio.auth.admin.updateUserById(body.id, { ban_duration: activo ? 'none' : '876000h' });
    if (error) return responder({ error: error.message }, 400);
    await servicio.from('perfiles').update({ activo }).eq('id', body.id);
    return responder({ ok: true });
  }

  return responder({ error: 'Acción desconocida' }, 400);
});
