import { Alert } from 'react-native';
import { buscarRepetidos, claveDireccion, hora, type Carga } from '../shared';
import { leerCola } from './cola';
import { cargasParaComparar } from './datos';

/**
 * guardar: es un paquete nuevo.
 * descartar: ya estaba cargado, no hacer nada.
 * actualizar: es un envío que el admin le asignó y todavía no entregó: hay que actualizar ESE envío.
 */
export type Decision = { tipo: 'guardar' } | { tipo: 'descartar' } | { tipo: 'actualizar'; carga: Carga };

function preguntar(titulo: string, texto: string, botones: { texto: string; decision: Decision; estilo?: 'cancel' }[]): Promise<Decision> {
  return new Promise((resolver) =>
    Alert.alert(
      titulo,
      texto,
      botones.map((b) => ({ text: b.texto, style: b.estilo, onPress: () => resolver(b.decision) })),
      { cancelable: false },
    ),
  );
}

/**
 * Antes de guardar, se fija si ya hay un paquete con el mismo código o para la misma dirección:
 * - si es un envío asignado que está pendiente, ofrece marcar ESE como entregado;
 * - si ya estaba cargado, lo frena;
 * - si es la misma dirección con otro código, pregunta (puede ser otro paquete del mismo comprador).
 */
export async function confirmarSiRepetido(
  repartidorId: string,
  nueva: { codigo: string | null; direccion: string; fecha_retiro: string },
): Promise<Decision> {
  let servidor: Carga[] = [];
  try {
    servidor = await cargasParaComparar(repartidorId, nueva.codigo, nueva.fecha_retiro);
  } catch {
    // sin señal: comparamos solo con lo que está en el celular
  }

  // 1) Envío asignado y pendiente con el mismo código: se actualiza ese.
  const asignado = nueva.codigo
    ? servidor.find((c) => c.codigo === nueva.codigo && c.repartidor_id === repartidorId && c.estado !== 'entregado')
    : undefined;
  if (asignado) return { tipo: 'actualizar', carga: asignado };

  const locales = (await leerCola()).filter((l) => l.fecha_retiro === nueva.fecha_retiro || (nueva.codigo && l.codigo === nueva.codigo));
  const r = buscarRepetidos(nueva, [...servidor, ...locales.map((l) => ({ ...l, id: l.client_id }))]);

  if (r.mismoCodigo.length > 0) {
    return preguntar(
      'Este paquete ya está cargado',
      `Tiene el mismo código que uno que cargaste a las ${hora(r.mismoCodigo[0].creado_en)}.`,
      [{ texto: 'Entendido, descartar', decision: { tipo: 'descartar' } }],
    );
  }

  // 2) Sin código (o código distinto) pero misma dirección que un envío asignado pendiente.
  const clave = claveDireccion(nueva.direccion);
  const asignadoPorDireccion = clave
    ? servidor.find((c) => c.repartidor_id === repartidorId && c.estado === 'pendiente' && claveDireccion(c.direccion) === clave)
    : undefined;
  if (asignadoPorDireccion) {
    return preguntar(
      'Tenés un envío asignado en esta dirección',
      `${asignadoPorDireccion.direccion}${asignadoPorDireccion.localidad ? `, ${asignadoPorDireccion.localidad}` : ''}. ¿Es este paquete?`,
      [
        { texto: 'Es otro, guardar aparte', decision: { tipo: 'guardar' }, estilo: 'cancel' },
        { texto: 'Sí, es ese', decision: { tipo: 'actualizar', carga: asignadoPorDireccion } },
      ],
    );
  }

  if (r.mismaDireccion.length > 0) {
    const n = r.mismaDireccion.length;
    return preguntar(
      `Ya ${n === 1 ? 'hay 1 paquete' : `hay ${n} paquetes`} para esta dirección hoy`,
      'Si el código es distinto, es otro paquete (mismo comprador) y se cuenta aparte.',
      [
        { texto: 'Es el mismo, descartar', decision: { tipo: 'descartar' }, estilo: 'cancel' },
        { texto: 'Es otro, guardar', decision: { tipo: 'guardar' } },
      ],
    );
  }
  return { tipo: 'guardar' };
}
