import { useState, type FormEvent } from 'react';
import { cargasEntre, nombreDe, perfiles, useDatos } from '../lib/api';
import { adminUsuarios, mensajeError } from '../lib/supabase';
import { hoy, rango, type Perfil } from '../shared';
import { Estado_ } from '../ui/comun';

const vacio = { nombre: '', apellido: '', telefono: '', usuario: '', password: '', rol: 'repartidor' };

export function Repartidores() {
  const [desde, hasta] = rango('mes', hoy());
  const { datos, error, cargando, recargar } = useDatos(perfiles, []);
  const mes = useDatos(() => cargasEntre(desde, hasta), [desde, hasta]);
  const [form, setForm] = useState(vacio);
  const [mensaje, setMensaje] = useState('');
  const [errorForm, setErrorForm] = useState('');
  const [enviando, setEnviando] = useState(false);

  const delMes = new Map<string, number>();
  for (const c of mes.datos ?? []) delMes.set(c.repartidor_id, (delMes.get(c.repartidor_id) ?? 0) + 1);

  async function crear(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErrorForm('');
    setMensaje('');
    try {
      await adminUsuarios({ accion: 'crear', ...form });
      setMensaje(`Usuario "${form.usuario.trim().toLowerCase()}" creado. Pasale el usuario y la contraseña: la cambia la primera vez que entra.`);
      setForm(vacio);
      recargar();
    } catch (err) {
      setErrorForm(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  }

  async function nuevaPassword(p: Perfil) {
    const password = prompt(`Nueva contraseña provisoria para ${nombreDe(p)} (mínimo 6 caracteres):`);
    if (!password) return;
    try {
      await adminUsuarios({ accion: 'nueva_password', id: p.id, password });
      alert('Listo. Pasale la contraseña nueva: la va a tener que cambiar al entrar.');
      recargar();
    } catch (err) {
      alert(mensajeError(err));
    }
  }

  async function activar(p: Perfil) {
    const accion = p.activo ? 'desactivar' : 'activar';
    if (p.activo && !confirm(`¿Desactivar a ${nombreDe(p)}? No va a poder entrar a la app. Sus cargas quedan guardadas.`)) return;
    try {
      await adminUsuarios({ accion, id: p.id });
      recargar();
    } catch (err) {
      alert(mensajeError(err));
    }
  }

  const set = (k: keyof typeof vacio) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const activos = (datos ?? []).filter((p) => p.activo).length;

  return (
    <>
      <div>
        <h1>Repartidores</h1>
        <p className="sub">Solo el admin crea usuarios. Cada repartidor entra con su usuario y ve únicamente sus propios viajes.</p>
      </div>
      <Estado_ cargando={cargando} error={error} />
      <div className="dos-columnas">
        <section className="tarjeta tabla principal">
          <h2>Equipo · {activos} activos</h2>
          <table style={{ minWidth: 640 }}>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Usuario</th>
                <th>Teléfono</th>
                <th>Rol</th>
                <th>Paquetes del mes</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {(datos ?? []).map((p) => (
                <tr key={p.id}>
                  <td style={{ fontWeight: 600 }}>{nombreDe(p)}</td>
                  <td>{p.usuario}</td>
                  <td style={{ color: 'var(--gris)' }}>{p.telefono || '—'}</td>
                  <td>{p.rol === 'admin' ? 'Admin' : 'Repartidor'}</td>
                  <td>{delMes.get(p.id) ?? 0}</td>
                  <td>
                    <span className={`pildora ${p.activo ? 'p-entregado' : 'p-devuelto'}`}>{p.activo ? 'Activo' : 'Desactivado'}</span>
                    {p.debe_cambiar_password && p.activo && <div style={{ fontSize: 12, color: 'var(--gris)' }}>todavía no cambió la contraseña</div>}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="enlace" onClick={() => nuevaPassword(p)}>
                      Nueva contraseña
                    </button>
                    {' · '}
                    <button className="enlace" onClick={() => activar(p)}>
                      {p.activo ? 'Desactivar' : 'Activar'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <form className="tarjeta form lateral" onSubmit={crear}>
          <h2 style={{ fontSize: 18 }}>Nuevo repartidor</h2>
          <div className="fila-form">
            <label className="etiqueta">
              Nombre
              <input className="campo" value={form.nombre} onChange={set('nombre')} required />
            </label>
            <label className="etiqueta">
              Apellido
              <input className="campo" value={form.apellido} onChange={set('apellido')} />
            </label>
          </div>
          <label className="etiqueta">
            Teléfono
            <input className="campo" value={form.telefono} onChange={set('telefono')} placeholder="11 …" />
          </label>
          <label className="etiqueta">
            Usuario
            <input
              className="campo"
              value={form.usuario}
              onChange={set('usuario')}
              placeholder="ej: zoe"
              required
              pattern="[A-Za-z0-9._\-]{3,30}"
              title="Entre 3 y 30 letras o números, sin espacios"
            />
          </label>
          <label className="etiqueta">
            Contraseña provisoria
            <input className="campo" type="text" value={form.password} onChange={set('password')} required minLength={6} />
            <span style={{ fontWeight: 400, color: 'var(--gris)', fontSize: 12 }}>La cambia la primera vez que entra.</span>
          </label>
          <label className="etiqueta">
            Rol
            <select className="campo" value={form.rol} onChange={set('rol')}>
              <option value="repartidor">Repartidor</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          {errorForm && <div className="error">{errorForm}</div>}
          {mensaje && <div style={{ color: 'var(--verde)', fontSize: 14 }}>{mensaje}</div>}
          <button className="boton primario" disabled={enviando}>
            {enviando ? 'Creando…' : 'Crear usuario'}
          </button>
        </form>
      </div>
    </>
  );
}
