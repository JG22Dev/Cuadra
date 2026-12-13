// Auditoría: anotar qué páginas mira el admin, contar novedades y pasar cada registro a palabras.
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { ETIQUETA_ESTADO, ETIQUETA_EXTRA, ETIQUETA_TIPO } from "../shared";
import { supabase } from "./supabase";

export interface Registro {
  id: number;
  en: string;
  usuario_id: string | null;
  accion: "crear" | "cambiar" | "borrar" | "ver";
  tabla: string;
  fila_id: string | null;
  cambios: Record<string, [unknown, unknown]> | null;
  datos: Record<string, unknown> | null;
  repartidor_id: string | null;
}

export const NOMBRE_PAGINA: Record<string, string> = {
  "/": "el Panel",
  "/asignar": "Asignar envíos",
  "/repartidores": "Repartidores",
  "/zonas": "Zonas",
  "/liquidacion": "la Liquidación",
  "/revisar": "Revisar cargas",
  "/cierre": "el Cierre del día",
  "/mapa": "el Mapa",
  "/graficos": "los Gráficos",
  "/actividad": "la Actividad",
};

/** Anota cada página que abre el admin (una vez por página cada 10 minutos, para no llenar la lista). */
export function useAnotarVistas(miId: string | undefined) {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!miId) return;
    const clave = `cuadra.vio.${pathname}`;
    try {
      const ultima = Number(sessionStorage.getItem(clave) ?? 0);
      if (Date.now() - ultima < 10 * 60 * 1000) return;
      sessionStorage.setItem(clave, String(Date.now()));
    } catch {
      // sin sessionStorage: se anota igual
    }
    supabase
      .from("auditoria")
      .insert({
        usuario_id: miId,
        accion: "ver",
        tabla: "pagina",
        datos: { ruta: pathname },
      })
      .then(() => undefined); // si falta la migración 007, no pasa nada
  }, [pathname, miId]);
}

const CLAVE_VISTO = "cuadra.actividad.visto";
export const marcarActividadVista = () => {
  try {
    localStorage.setItem(CLAVE_VISTO, new Date().toISOString());
  } catch {
    // nada
  }
};

/** Cuántos cambios hicieron los repartidores desde la última vez que abriste Actividad. */
export function useNovedades(miId: string | undefined): number {
  const [n, setN] = useState(0);
  const { pathname } = useLocation();
  useEffect(() => {
    if (!miId) return;
    let vivo = true;
    const contar = async () => {
      let desde = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      try {
        desde = localStorage.getItem(CLAVE_VISTO) ?? desde;
      } catch {
        // nada
      }
      const { count } = await supabase
        .from("auditoria")
        .select("id", { count: "exact", head: true })
        .gt("en", desde)
        .neq("accion", "ver")
        .neq("usuario_id", miId);
      if (vivo) setN(count ?? 0);
    };
    contar();
    const t = setInterval(contar, 60_000);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [miId, pathname]);
  return n;
}

const TABLA: Record<string, string> = {
  cargas: "el envío",
  colectas: "el extra",
  adelantos: "el adelanto",
  pagos: "el pago",
  tarifas: "las tarifas",
  tarifas_admin: "tus tarifas",
  tarifas_logistica: "las tarifas de la logística",
  perfiles: "el usuario",
  localidades: "la zona",
  cierres: "el cierre del día",
};

const CAMPO: Record<string, string> = {
  estado: "Estado",
  distancia: "Corto / largo",
  repartidor_id: "Repartidor",
  direccion: "Dirección",
  localidad: "Localidad",
  partido: "Partido",
  tipo: "Tipo",
  codigo: "Código",
  nota: "Nota",
  monto: "Monto",
  lugar: "Lugar",
  cantidad: "Cantidad",
  lo_pago_yo: "Lo pagás vos",
  quien_paga: "Quién paga",
  cobrado: "Cobrado",
  corto: "Corto",
  largo: "Largo",
  sabado: "Sábado",
  activo: "Activo",
  rol: "Rol",
  nombre: "Nombre",
  apellido: "Apellido",
  fecha_retiro: "Fecha",
  fecha_entrega: "Entregado el",
  por_asignar: "Sin asignar",
  revisado_en: "Revisado",
  intentos: "Intentos",
  pagado_en: "Pagado",
};

export const etiquetaCampo = (campo: string) =>
  CAMPO[campo] ?? campo.replace(/_/g, " ");

// Campos que no le dicen nada a una persona
const OCULTOS = new Set([
  "foto_path",
  "distancia_cambiada",
  "debe_cambiar_password",
  "cobro_estimado",
  "cobrado_en",
  "quien_paga_detalle",
]);

export function valorLegible(
  campo: string,
  v: unknown,
  nombre: (id: string) => string,
): string {
  if (v === null || v === undefined || v === "") return "—";
  if (campo === "repartidor_id") return nombre(String(v));
  if (campo === "estado")
    return ETIQUETA_ESTADO[v as keyof typeof ETIQUETA_ESTADO] ?? String(v);
  if (campo === "tipo")
    return (
      ETIQUETA_TIPO[v as keyof typeof ETIQUETA_TIPO] ??
      ETIQUETA_EXTRA[v as keyof typeof ETIQUETA_EXTRA] ??
      String(v)
    );
  if (campo === "distancia")
    return v === "corto" ? "Corto" : v === "largo" ? "Largo" : String(v);
  if (typeof v === "boolean") return v ? "sí" : "no";
  if (campo === "revisado_en" || campo === "pagado_en") return "sí";
  if (["monto", "corto", "largo", "sabado"].includes(campo))
    return `$${Number(v).toLocaleString("es-AR")}`;
  return String(v);
}

/** "cambió el envío Av. Mitre 1450" / "vio Revisar cargas" */
export function describir(r: Registro): {
  verbo: string;
  objeto: string;
  detalle: { campo: string; antes: unknown; despues: unknown }[];
} {
  if (r.accion === "ver")
    return {
      verbo: "abrió",
      objeto:
        NOMBRE_PAGINA[String(r.datos?.ruta ?? "")] ??
        String(r.datos?.ruta ?? "una página"),
      detalle: [],
    };
  const d = r.datos ?? {};
  const que =
    r.tabla === "cargas"
      ? String(d.direccion || d.codigo || "")
      : r.tabla === "colectas"
        ? [
            ETIQUETA_EXTRA[d.tipo as keyof typeof ETIQUETA_EXTRA] ?? "",
            d.lugar,
            d.monto ? `$${Number(d.monto).toLocaleString("es-AR")}` : "",
          ]
            .filter(Boolean)
            .join(" · ")
        : r.tabla === "perfiles"
          ? String(
              [d.nombre, d.apellido].filter(Boolean).join(" ") ||
                d.usuario ||
                "",
            )
          : r.tabla === "localidades"
            ? String(d.nombre ?? "")
            : String(d.semana_inicio ?? d.fecha ?? "");
  const detalle = Object.entries(r.cambios ?? {})
    .filter(([campo]) => !OCULTOS.has(campo))
    .map(([campo, [antes, despues]]) => ({ campo, antes, despues }));
  // Casos con nombre propio
  if (
    r.tabla === "cargas" &&
    r.cambios?.revisado_en &&
    !r.cambios.revisado_en[0] &&
    detalle.length === 1
  )
    return { verbo: "aprobó (revisó)", objeto: `el envío ${que}`, detalle: [] };
  if (r.tabla === "cargas" && r.cambios?.por_asignar && r.cambios.repartidor_id)
    return {
      verbo: "asignó",
      objeto: `el envío ${que}`,
      detalle: detalle.filter((x) => x.campo === "repartidor_id"),
    };
  if (r.tabla === "colectas" && r.cambios?.lo_pago_yo)
    return {
      verbo: r.cambios.lo_pago_yo[1]
        ? "marcó «Lo pago yo» en"
        : "marcó «No me corresponde» en",
      objeto: `el extra ${que}`,
      detalle: [],
    };
  const verbo =
    r.accion === "crear"
      ? r.tabla === "cargas"
        ? "cargó"
        : "agregó"
      : r.accion === "borrar"
        ? "borró"
        : "cambió";
  return {
    verbo,
    objeto: `${TABLA[r.tabla] ?? r.tabla}${que ? ` ${que}` : ""}`,
    detalle: r.accion === "cambiar" ? detalle : [],
  };
}
