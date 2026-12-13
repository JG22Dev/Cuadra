// Tipos compartidos entre la app Android y el panel web.

export type Rol = 'admin' | 'repartidor';
export type Tipo = 'flex' | 'turbo' | 'particular' | 'xl';
/** Zona de entrega (como Garano): CABA, Corto (GBA 1), Largo (GBA 2) y XL (GBA 3). */
export type Distancia = 'caba' | 'corto' | 'largo' | 'xl';
export const ZONAS: Distancia[] = ['caba', 'corto', 'largo', 'xl'];
export const ETIQUETA_ZONA: Record<Distancia, string> = { caba: 'CABA', corto: 'Corto', largo: 'Largo', xl: 'XL' };
export const SUB_ZONA: Record<Distancia, string> = { caba: 'Capital Federal', corto: 'GBA 1', largo: 'GBA 2', xl: 'GBA 3' };
export type Estado = 'entregado' | 'ausente' | 'rechazado' | 'pendiente' | 'devuelto';

export interface Perfil {
  id: string;
  usuario: string;
  nombre: string;
  apellido: string;
  telefono: string;
  rol: Rol;
  activo: boolean;
  debe_cambiar_password: boolean;
}

export interface Localidad {
  id: number;
  nombre: string;
  partido: string;
  distancia: Distancia;
  parcial: boolean;
}

export interface Carga {
  id: string;
  client_id: string;
  repartidor_id: string;
  codigo: string | null;
  direccion: string;
  localidad: string;
  partido: string;
  tipo: Tipo;
  distancia: Distancia;
  distancia_cambiada: boolean;
  estado: Estado;
  fecha_retiro: string; // AAAA-MM-DD
  fecha_entrega: string | null;
  intentos: number;
  nota: string;
  foto_path: string | null;
  foto_hash?: string | null;
  /** cuándo el admin la revisó y la dio por buena (null = sin revisar) */
  revisado_en?: string | null;
  revisado_por?: string | null;
  /** el admin la cargó con foto y todavía no se la dio a ningún repartidor */
  por_asignar?: boolean;
  lat: number | null;
  lng: number | null;
  creado_en: string;
}

export interface Tarifas {
  corto: number;
  largo: number;
  sabado: number;
  caba?: number;
  xl?: number;
}

/** Precio de una zona. Si CABA o XL no tienen precio cargado, se pagan como Corto o Largo. */
export function tarifaDeZona(t: Tarifas, z: Distancia): number {
  const v = Number(t[z] ?? 0);
  if (v > 0) return v;
  if (z === 'caba') return Number(t.corto || 0);
  if (z === 'xl') return Number(t.largo || 0);
  return v;
}

/** Qué tipo de extra es. */
export type TipoExtra = 'colecta' | 'deposito' | 'viaje' | 'otro';
/** Quién le paga el extra al repartidor. */
export type QuienPaga = 'admin' | 'logistica' | 'cliente' | 'otro';

/**
 * Extra de un repartidor (colecta, horas en depósito, viaje especial…).
 * Se guarda en la tabla "colectas". Lo anota cada repartidor para llevar su control;
 * el admin decide con lo_pago_yo si le corresponde pagarlo a él.
 */
export interface Colecta {
  id: string;
  repartidor_id: string;
  fecha: string;
  tipo?: TipoExtra;
  /** qué fue: lugar de la colecta, depósito, etc. */
  lugar: string;
  /** paquetes u horas */
  cantidad: number;
  monto: number;
  nota: string;
  quien_paga?: QuienPaga;
  quien_paga_detalle?: string;
  cobrado?: boolean;
  cobrado_en?: string | null;
  cobro_estimado?: string | null;
  /** null = el admin no lo revisó · true = lo paga el admin · false = no le corresponde */
  lo_pago_yo?: boolean | null;
}
export type Extra = Colecta;

export const ETIQUETA_EXTRA: Record<TipoExtra, string> = {
  colecta: 'Colecta',
  deposito: 'Depósito',
  viaje: 'Viaje especial',
  otro: 'Otro',
};
export const ETIQUETA_QUIEN_PAGA: Record<QuienPaga, string> = {
  admin: 'Javier (admin)',
  logistica: 'La logística',
  cliente: 'El cliente',
  otro: 'Otro',
};

/** El extra entra en lo que paga el admin. (Si la base todavía no tiene la columna, se cuenta como antes.) */
export const loPagaElAdmin = (e: Pick<Colecta, 'lo_pago_yo'>) => e.lo_pago_yo === true || e.lo_pago_yo === undefined;

export interface Adelanto {
  id: string;
  repartidor_id: string;
  fecha: string;
  monto: number;
  quien_dio: 'admin' | 'logistica';
  nota: string;
}

export interface Pago {
  id: string;
  repartidor_id: string;
  semana_inicio: string;
  monto: number;
  pagado_en: string;
}

export const ESTADOS_NO_ENTREGADOS: Estado[] = ['ausente', 'rechazado', 'pendiente'];

export const ETIQUETA_ESTADO: Record<Estado, string> = {
  entregado: 'Entregado',
  ausente: 'Ausente',
  rechazado: 'Rechazado',
  pendiente: 'Sin intentar',
  devuelto: 'Devuelto',
};

export const ETIQUETA_TIPO: Record<Tipo, string> = {
  flex: 'Flex',
  turbo: 'Turbo',
  particular: 'Particular',
  xl: 'XL',
};

export const DOMINIO_USUARIOS = 'cuadra.app';

/** Los usuarios entran con "usuario"; Supabase necesita un mail, así que se arma uno interno. */
export function emailDeUsuario(usuario: string): string {
  const u = usuario.trim().toLowerCase();
  // Si escriben el mail completo (javier@cuadra.app), se usa tal cual.
  return u.includes('@') ? u : `${u}@${DOMINIO_USUARIOS}`;
}
