import { describe, expect, it } from 'vitest';
import {
  buscarDireccion,
  cambiosParaCorregir,
  leerListado,
  parsearRutaPdf,
  textoPorColumnas,
  compararCarga,
  estaBien,
  buscarRepetidos,
  buscarZona,
  codigoDesdeQr,
  compararCierre,
  diaDeCobro,
  extraerCodigos,
  finSemana,
  inicioSemana,
  leerEtiqueta,
  liquidar,
  moverPeriodo,
  rango,
  resumir,
  sugerirDistancia,
  type Carga,
  type Localidad,
} from '../src';

const L = (nombre: string, partido: string, distancia: 'corto' | 'largo'): Localidad => ({
  id: 0, nombre, partido, distancia, parcial: false,
});
const zonas: Localidad[] = [
  L('Wilde', 'Avellaneda', 'corto'),
  L('Avellaneda', 'Avellaneda', 'corto'),
  L('Lanús Este', 'Lanús', 'corto'),
  L('Banfield', 'Lomas de Zamora', 'corto'),
  L('Quilmes', 'Quilmes', 'largo'),
  L('Quilmes Oeste', 'Quilmes', 'largo'),
  L('San Francisco Solano', 'Quilmes', 'largo'),
  L('Hudson', 'Berazategui', 'largo'),
];

describe('fechas', () => {
  it('la semana va de lunes a domingo', () => {
    expect(inicioSemana('2026-12-03')).toBe('2026-11-30'); // jueves → lunes
    expect(inicioSemana('2026-12-06')).toBe('2026-11-30'); // domingo → lunes anterior
    expect(inicioSemana('2026-11-30')).toBe('2026-11-30');
    expect(finSemana('2026-12-03')).toBe('2026-12-06');
  });
  it('se cobra el viernes siguiente a la semana', () => {
    expect(diaDeCobro('2026-12-03')).toBe('2026-12-11');
  });
  it('rangos y movimiento de períodos', () => {
    expect(rango('mes', '2026-02-10')).toEqual(['2026-02-01', '2026-02-28']);
    expect(moverPeriodo('mes', '2026-12-15', 1)).toBe('2027-01-01');
    expect(moverPeriodo('semana', '2026-12-03', -1)).toBe('2026-11-26');
  });
});

describe('etiquetas', () => {
  it('lee el código del QR de Flex (JSON) o un número suelto', () => {
    expect(codigoDesdeQr('{"id":"44012345678","sender_id":123,"hash_code":"x"}')).toBe('44012345678');
    expect(codigoDesdeQr('Envio 44012345678')).toBe('44012345678');
    expect(codigoDesdeQr('')).toBeNull();
  });
  it('encuentra la localidad más específica y sin acentos', () => {
    expect(buscarZona('CP 1878 QUILMES OESTE, Buenos Aires', zonas)?.localidad).toBe('Quilmes Oeste');
    expect(buscarZona('Lanus Este', zonas)?.distancia).toBe('corto');
    expect(buscarZona('algo en Berazategui', zonas)).toEqual({ localidad: '', partido: 'Berazategui', distancia: 'largo' });
    expect(buscarZona('Córdoba capital', zonas)).toBeNull();
  });
  it('sugiere distancia por localidad o partido', () => {
    expect(sugerirDistancia('Wilde', 'Avellaneda', zonas)).toBe('corto');
    expect(sugerirDistancia('', 'Quilmes', zonas)).toBe('largo');
    expect(sugerirDistancia('Desconocida', '', zonas)).toBe('corto');
  });
  it('saca la dirección del texto de la etiqueta', () => {
    const texto = 'Venta: 2000001234\nDirección: Av. Mitre 1450 CP: 1875\nWilde, Buenos Aires\nTeléfono 1155556666';
    expect(buscarDireccion(texto)).toBe('Av. Mitre 1450');
    expect(buscarDireccion('JUAN PEREZ\nCalle 844 2210\nSan Francisco Solano')).toBe('Calle 844 2210');
    expect(buscarDireccion('sin nada útil')).toBe('');
  });
  it('arma los datos completos y avisa si hay que revisar', () => {
    const ok = leerEtiqueta('{"id":"44000000001"}', 'Dirección: Lavalle 320\nQuilmes', zonas);
    expect(ok).toMatchObject({ codigo: '44000000001', direccion: 'Lavalle 320', tipo: 'flex', distancia: 'largo', revisar: false });
    const mal = leerEtiqueta(null, 'borroso', zonas);
    expect(mal.tipo).toBe('particular');
    expect(mal.revisar).toBe(true);
    expect(leerEtiqueta('{"id":"1234567890"}', 'TURBO Dirección: Belgrano 9 Wilde', zonas).tipo).toBe('turbo');
  });
});

const carga = (p: Partial<Carga>): Carga => ({
  id: Math.random().toString(), client_id: '', repartidor_id: 'a', codigo: null, direccion: '', localidad: '', partido: '',
  tipo: 'flex', distancia: 'corto', distancia_cambiada: false, estado: 'entregado', fecha_retiro: '2026-12-03',
  fecha_entrega: null, intentos: 1, nota: '', foto_path: null, lat: null, lng: null, creado_en: '2026-12-03T19:00:00Z', ...p,
});

describe('cuentas', () => {
  it('resume por tipo, distancia y estado', () => {
    const r = resumir([carga({}), carga({ tipo: 'particular', distancia: 'largo' }), carga({ estado: 'ausente' })]);
    expect(r).toMatchObject({ total: 3, flex: 2, particular: 1, cortos: 2, largos: 1, entregados: 2, noEntregados: 1 });
  });
  it('liquida: solo entregados, sábado con su tarifa, suma colectas y resta adelantos', () => {
    const cargas = [
      carga({ distancia: 'corto' }),
      carga({ distancia: 'largo' }),
      carga({ distancia: 'largo', estado: 'ausente' }),
      carga({ distancia: 'largo', fecha_retiro: '2026-12-05' }), // sábado
    ];
    const l = liquidar(cargas, { corto: 1000, largo: 1500, sabado: 2500 }, [{ monto: 3000 }], [{ monto: 2000 }]);
    expect(l).toMatchObject({ cortos: 1, largos: 1, sabado: 1, subtotal: 1000 + 1500 + 2500 + 3000, aPagar: 6000 });
  });
  it('detecta el mismo código y la misma dirección escrita distinto', () => {
    const existentes = [
      carga({ codigo: '111', direccion: 'Av. Mitre 1450' }),
      carga({ codigo: '222', direccion: 'Avenida Mitre 1450' }),
      carga({ codigo: '333', direccion: 'Lavalle 320' }),
    ];
    const r = buscarRepetidos({ codigo: '111', direccion: 'av mitre 1450' }, existentes);
    expect(r.mismoCodigo).toHaveLength(1);
    expect(r.mismaDireccion.map((c) => c.codigo)).toEqual(['222']);
  });
  it('compara el cierre del día contra la lista', () => {
    const cargas = [
      carga({ codigo: '1000000001' }),
      carga({ codigo: '1000000002', estado: 'ausente' }),
      carga({ codigo: null, tipo: 'particular' }),
    ];
    const r = compararCierre(['1000000001', '1000000002', '1000000003'], cargas);
    expect(r.coinciden).toEqual(['1000000001']);
    expect(r.faltanCargar).toEqual(['1000000003']);
    expect(r.noEntregados).toHaveLength(1);
    expect(r.fueraDeLista).toHaveLength(1);
  });
  it('extrae códigos de un texto pegado', () => {
    expect(extraerCodigos('44000000001;44000000002\n44000000001 hola 12')).toEqual(['44000000001', '44000000002']);
  });
});

describe('extras en la liquidación', () => {
  it('solo suma los extras que el admin marcó como suyos', async () => {
    const { liquidar } = await import('../src');
    const cargas = [{ distancia: 'corto' as const, estado: 'entregado' as const, fecha_retiro: '2026-12-07' }];
    const t = { corto: 1000, largo: 2000, sabado: 1500 };
    const l = liquidar(cargas, t, [
      { monto: 5000, lo_pago_yo: true },
      { monto: 3000, lo_pago_yo: false },
      { monto: 700, lo_pago_yo: null },
    ]);
    expect(l.importeColectas).toBe(5000);
    expect(l.colectas).toBe(1);
    expect(l.aPagar).toBe(6000);
  });
});

describe('revisión de cargas', () => {
  const base = {
    id: 'x', client_id: 'x', repartidor_id: 'r', codigo: '1', direccion: 'Av. Mitre 1450', localidad: 'Wilde', partido: 'Avellaneda',
    tipo: 'flex', distancia: 'corto', distancia_cambiada: false, estado: 'entregado', fecha_retiro: '2026-12-12', fecha_entrega: null,
    intentos: 1, nota: '', foto_path: null, lat: null, lng: null, creado_en: '',
  } as Carga;
  it('si todo coincide está bien', () => {
    const d = compararCarga(base, { direccion: 'AV MITRE 1450', localidad: 'Wilde', partido: 'Avellaneda', distancia: 'corto', tipo: 'flex', estado: 'entregado' });
    expect(d).toEqual([]);
  });
  it('marca corto/largo, zona y dirección distintos y arma la corrección', () => {
    const ref = { direccion: 'Calle 844 2210', localidad: 'San Francisco Solano', partido: 'Quilmes', distancia: 'largo' as const };
    const d = compararCarga(base, ref);
    expect(d.map((x) => x.campo)).toEqual(['distancia', 'zona', 'direccion']);
    expect(estaBien(d)).toBe(false);
    expect(cambiosParaCorregir(d, ref)).toEqual({ distancia: 'largo', distancia_cambiada: false, localidad: 'San Francisco Solano', partido: 'Quilmes', direccion: 'Calle 844 2210' });
  });
  it('el estado distinto solo avisa; XL no es error; vacío no se compara', () => {
    const d = compararCarga({ ...base, tipo: 'xl', estado: 'ausente' }, { tipo: 'flex', estado: 'entregado', direccion: '' });
    expect(d.map((x) => x.campo)).toEqual(['estado']);
    expect(estaBien(d)).toBe(true);
  });
  it('carga solo con QR: falta la dirección', () => {
    const d = compararCarga({ ...base, direccion: '' }, { direccion: 'Brown 2200' });
    expect(d[0].campo).toBe('direccion');
  });
});

describe('otros formatos de Cardinal', () => {
  it('Excel de ruta', () => {
    const tabla = [
      ['Fecha', 'Estado', 'Ext. ID', 'Int. ID', 'Tipo Orden', 'Destino', 'Piso', 'Puerta', 'CP', 'Localidad', 'Nombre', 'Observación', 'Tipo Dest.', 'Chofer', 'Cliente', 'Cobro destino'],
      ['10/12/2026 10:00:41', 'Entregado', '2000000000000001', 'AAA1', 'Flex', 'Calle Falsa 123, Don Bosco', null, null, '1877', 'Don Bosco', 'Ana', 'entre 1 y 2', 'Residencial', 'Javier  javier', 'TIENDA', null],
      ['10/12/2026 11:00:00', 'Reprogramado', '2000000000000002', 'BBB2', 'Flex', 'Calle Inventada 9, Wilde', null, null, '1875', '', '', '', '', 'Javier javier', 'OTRA', null],
    ];
    const r = leerListado({ tabla });
    expect(r?.formato).toBe('ruta-excel');
    expect(r?.filas[0]).toMatchObject({ fecha: '2026-12-10', idExterno: '2000000000000001', direccion: 'Calle Falsa 123', localidad: 'Don Bosco', estadoNormal: 'entregado', chofer: 'Javier javier', observacion: 'Ana · entre 1 y 2' });
    expect(r?.filas[1]).toMatchObject({ localidad: 'Wilde', estadoNormal: 'no_entregado' });
  });
  it('hoja de ruta en PDF, leída por columnas', () => {
    const it = (str: string, x: number, y: number, pagina = 1) => ({ str, x, y, pagina });
    const items = [
      it('JAVIER JAVIER - 10/12/2026', 400, 800), it('PÁGINA 1', 450, 785),
      it('Calle Uno 10, Quilmes', 20, 700), it('Calle Dos 20, Villa', 300, 700), it('Domínico, Buenos Aires', 300, 690),
      it('INT. ID: I1', 20, 680), it('INT. ID: I2', 300, 670), it('EXT. ID: E1', 20, 670), it('EXT. ID: 16538', 300, 660),
      it('Origen: ML', 20, 650), it('Origen: Tienda-Nube', 300, 640),
    ];
    const filas = parsearRutaPdf(textoPorColumnas(items));
    expect(filas.map((f) => [f.idInterno, f.idExterno, f.direccion, f.localidad, f.tipo])).toEqual([
      ['I1', 'E1', 'Calle Uno 10', 'Quilmes', 'Flex'],
      ['I2', '16538', 'Calle Dos 20', 'Villa Domínico', 'Tienda-Nube'],
    ]);
    expect(filas[0]).toMatchObject({ chofer: 'JAVIER JAVIER', fecha: '2026-12-10', sinEstado: true });
  });
});

describe('cuatro zonas (CABA, Corto, Largo, XL)', () => {
  it('liquida cada zona con su precio; CABA y XL sin precio se pagan como Corto y Largo', () => {
    const c = (distancia: 'caba' | 'corto' | 'largo' | 'xl') => ({ distancia, estado: 'entregado' as const, fecha_retiro: '2026-12-09' });
    const cargas = [c('caba'), c('corto'), c('largo'), c('xl'), c('xl')];
    const con = liquidar(cargas, { corto: 1000, largo: 1500, sabado: 0, caba: 1200, xl: 2500 });
    expect([con.cabas, con.cortos, con.largos, con.xls]).toEqual([1, 1, 1, 2]);
    expect(con.subtotal).toBe(1200 + 1000 + 1500 + 5000);
    const sin = liquidar(cargas, { corto: 1000, largo: 1500, sabado: 0 });
    expect(sin.subtotal).toBe(1000 + 1000 + 1500 + 3000);
  });
  it('resumen por zona', () => {
    const r = resumir([
      { tipo: 'flex', distancia: 'caba', estado: 'entregado' },
      { tipo: 'flex', distancia: 'xl', estado: 'pendiente' },
    ]);
    expect(r.zonas).toEqual({ caba: 1, corto: 0, largo: 0, xl: 1 });
  });
});
