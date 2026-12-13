import { useState, type FormEvent } from "react";
import { HashRouter, NavLink, Navigate, Route, Routes } from "react-router-dom";
import { ProveedorSesion, useSesion } from "./lib/sesion";
import { configurado, mensajeError } from "./lib/supabase";
import { Asignar } from "./paginas/Asignar";
import { Revisar } from "./paginas/Revisar";
import { Actividad } from "./paginas/Actividad";
import { useAnotarVistas, useNovedades } from "./lib/auditoria";
import { Cierre } from "./paginas/Cierre";
import { Graficos } from "./paginas/Graficos";
import { Liquidacion } from "./paginas/Liquidacion";
import { Mapa } from "./paginas/Mapa";
import { Panel } from "./paginas/Panel";
import { Repartidores } from "./paginas/Repartidores";
import { Zonas } from "./paginas/Zonas";

function Login() {
  const { entrar } = useSesion();
  const [usuario, setUsuario] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setCargando(true);
    setError("");
    try {
      await entrar(usuario, password);
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="login">
      <form onSubmit={enviar}>
        <h1>Cuadra</h1>
        <div className="sub" style={{ marginTop: -6 }}>
          Panel del admin
        </div>
        <label className="etiqueta">
          Usuario
          <input
            className="campo"
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            autoComplete="username"
            autoFocus
          />
        </label>
        <label className="etiqueta">
          Contraseña
          <input
            className="campo"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error && <div className="error">{error}</div>}
        <button
          className="boton primario"
          disabled={cargando || !usuario || !password}
        >
          {cargando ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </div>
  );
}

const SECCIONES = [
  ["/", "Panel"],
  ["/asignar", "Asignar envíos"],
  ["/repartidores", "Repartidores"],
  ["/zonas", "Zonas corto / largo"],
  ["/liquidacion", "Liquidación semanal"],
  ["/revisar", "Revisar cargas"],
  ["/cierre", "Cierre del día"],
  ["/mapa", "Mapa"],
  ["/graficos", "Gráficos"],
  ["/actividad", "Actividad"],
] as const;

function Interior() {
  const { cargando, sesion, perfil, salir } = useSesion();
  const esAdmin = perfil?.rol === "admin";
  useAnotarVistas(esAdmin ? perfil?.id : undefined);
  const novedades = useNovedades(esAdmin ? perfil?.id : undefined);
  if (!configurado) {
    return (
      <div className="contenido">
        <h1>Falta configurar Supabase</h1>
        <p>
          Completá el archivo .env con VITE_SUPABASE_URL y
          VITE_SUPABASE_ANON_KEY.
        </p>
      </div>
    );
  }
  if (cargando) return <div className="vacio">Cargando…</div>;
  if (!sesion) return <Login />;
  if (!perfil) return <div className="vacio">Cargando perfil…</div>;
  if (perfil.rol !== "admin") {
    return (
      <div className="login">
        <div
          style={{
            background: "#fff",
            borderRadius: 20,
            padding: 28,
            maxWidth: 380,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <h1>Solo para el admin</h1>
          <p className="sub">
            Este panel es para el admin del equipo. Para cargar tus paquetes usá
            la app del celular.
          </p>
          <button className="boton" onClick={salir}>
            Salir
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <nav className="menu" aria-label="Secciones">
        <div className="marca">Cuadra</div>
        {SECCIONES.map(([ruta, nombre]) => (
          <NavLink
            key={ruta}
            to={ruta}
            end={ruta === "/"}
            className={({ isActive }) => (isActive ? "activo" : "")}
          >
            {nombre}
            {ruta === "/actividad" && novedades > 0 && (
              <span className="globo" aria-label={`${novedades} novedades`}>
                {novedades > 99 ? "99+" : novedades}
              </span>
            )}
          </NavLink>
        ))}
        <div className="pie">
          <span>{perfil.nombre || perfil.usuario} · Admin</span>
          <button onClick={salir}>Salir</button>
        </div>
      </nav>
      <main className="contenido">
        <Routes>
          <Route path="/" element={<Panel />} />
          <Route path="/asignar" element={<Asignar />} />
          <Route path="/repartidores" element={<Repartidores />} />
          <Route path="/zonas" element={<Zonas />} />
          <Route path="/liquidacion" element={<Liquidacion />} />
          <Route path="/revisar" element={<Revisar />} />
          <Route path="/cierre" element={<Cierre />} />
          <Route path="/mapa" element={<Mapa />} />
          <Route path="/graficos" element={<Graficos />} />
          <Route path="/actividad" element={<Actividad />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ProveedorSesion>
      <HashRouter>
        <Interior />
      </HashRouter>
    </ProveedorSesion>
  );
}
