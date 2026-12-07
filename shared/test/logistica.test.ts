import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { choferesDelListado, cruzarListado, esListadoLogistica, extraerCodigos, fechasDelListado, parsearListadoLogistica, type Carga } from '../src';

// Archivo inventado con el mismo formato que exporta la logística (Cardinal)
const csv = readFileSync(new URL('./cardinal-ejemplo.csv', import.meta.url), 'utf8');

const carga = (p: Partial<Carga>): Carga => ({
  id: Math.random().toString(), client_id: '', repartidor_id: 'j', codigo: null, direccion: '', localidad: '', partido: '',
  tipo: 'flex', distancia: 'corto', distancia_cambiada: false, estado: 'entregado', fecha_retiro: '2026-12-04',
  fecha_entrega: null, intentos: 1, nota: '', foto_path: null, lat: null, lng: null, creado_en: '2026-12-04T15:00:00Z', ...p,
});

describe('listado de la logística', () => {
  it('reconoce el formato y lee las filas', () => {
    expect(esListadoLogistica(csv)).toBe(true);
    expect(esListadoLogistica('44000000001\n44000000002')).toBe(false);
    const filas = parsearListadoLogistica(csv);
    expect(filas).toHaveLength(6);
    expect(filas[0]).toMatchObject({
      fecha: '2026-12-04', idExterno: '2000010000000001', direccion: 'Calle Falsa 2563', localidad: 'Quilmes Oeste',
      chofer: 'Javier javier', estadoNormal: 'entregado',
    });
    expect(filas[3]).toMatchObject({ idExterno: '', tipo: 'Normal', direccion: 'Pasaje Prueba 252', estadoNormal: 'en_curso' });
    expect(filas[4].estadoNormal).toBe('cancelado');
    expect(filas[2].estadoNormal).toBe('no_entregado');
    expect(filas[5].direccion).toBe('Calle "Con Comillas" 879');
  });
  it('lista choferes y fechas', () => {
    const filas = parsearListadoLogistica(csv);
    expect(choferesDelListado(filas)).toEqual(['Javier javier', 'Luis luis']);
    expect(fechasDelListado(filas)).toEqual(['2026-12-04', '2026-12-03']);
  });
  it('cruza por código y por dirección', () => {
    const filas = parsearListadoLogistica(csv);
    const cargas = [
      carga({ codigo: '2000010000000001' }), // por código, coincide
      carga({ direccion: 'calle inventada 149', localidad: 'Quilmes' }), // sin código: por dirección
      carga({ direccion: 'Pasaje Prueba 252', localidad: 'Wilde' }), // Cuadra entregado, logística en reparto
      carga({ codigo: '2000010000000005', estado: 'entregado' }), // cancelado en la logística
      carga({ direccion: 'Calle Particular 10', tipo: 'particular' }), // no está en el listado
    ];
    const r = cruzarListado(filas, cargas);
    expect(r.coinciden.map((x) => x.por)).toEqual(['codigo', 'direccion']);
    expect(r.estadoDistinto).toHaveLength(1);
    expect(r.canceladosConCarga).toHaveLength(1);
    expect(r.entregadoSinCargar.map((x) => x.fila.idExterno)).toEqual(['2000010000000006']);
    expect(r.pendientesLogistica.map((x) => x.fila.idExterno)).toEqual(['2000010000000003']);
    expect(r.fueraDeLista).toHaveLength(1);
  });
  it('extrae códigos largos completos (16 dígitos) sin cortarlos', () => {
    expect(extraerCodigos('2000019981520178;AB2000;44000000001')).toEqual(['2000019981520178', '44000000001']);
  });
});

describe('pasar el listado a cargas', () => {
  it('arma la carga con zona, distancia y estado', async () => {
    const { filaACarga } = await import('../src');
    const zonas = [
      { id: 1, nombre: 'Quilmes Oeste', partido: 'Quilmes', distancia: 'largo' as const, parcial: false },
      { id: 2, nombre: 'Wilde', partido: 'Avellaneda', distancia: 'corto' as const, parcial: false },
    ];
    const filas = parsearListadoLogistica(csv);
    expect(filaACarga(filas[0], zonas)).toMatchObject({
      codigo: '2000010000000001', direccion: 'Calle Falsa 2563', localidad: 'Quilmes Oeste', partido: 'Quilmes',
      distancia: 'largo', estado: 'entregado', fecha_retiro: '2026-12-04', fecha_entrega: '2026-12-04', tipo: 'flex',
    });
    const normal = filaACarga(filas[3], zonas);
    expect(normal).toMatchObject({ codigo: 'DDD041226130948450', partido: 'Avellaneda', distancia: 'corto', estado: 'pendiente', fecha_entrega: null });
    expect(normal.nota).toBe('CLIENTE D · Normal');
  });
});
