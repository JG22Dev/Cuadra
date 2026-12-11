// Tipos compartidos entre la app Android y el panel web.

export type Rol = 'admin' | 'repartidor';
export type Tipo = 'flex' | 'turbo' | 'particular';
export type Distancia = 'corto' | 'largo';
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
  lat: number | null;
  lng: number | null;
  creado_en: string;
}

export interface Tarifas {
  corto: number;
  largo: number;
  sabado: number;
}

export interface Colecta {
  id: string;
  repartidor_id: string;
  fecha: string;
  lugar: string;
  cantidad: number;
  monto: number;
  nota: string;
}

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
};

export const DOMINIO_USUARIOS = 'cuadra.app';

/** Los usuarios entran con "usuario"; Supabase necesita un mail, así que se arma uno interno. */
export function emailDeUsuario(usuario: string): string {
  const u = usuario.trim().toLowerCase();
  // Si escriben el mail completo (javier@cuadra.app), se usa tal cual.
  return u.includes('@') ? u : `${u}@${DOMINIO_USUARIOS}`;
}
