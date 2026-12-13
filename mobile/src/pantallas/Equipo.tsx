// Pestaña "Equipo": solo para el admin. Lo que hizo cada repartidor, cuánto les toca
// y los extras que cargaron, para revisar desde el celular.
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { mensajeError, supabase } from '../lib/supabase';
import {
  ESTADOS_NO_ENTREGADOS,
  ETIQUETA_EXTRA,
  ETIQUETA_QUIEN_PAGA,
  fechaCorta,
  hoy,
  liquidar,
  pesos,
  rango,
  resumir,
  type Adelanto,
  type Carga,
  type Colecta,
  type Pago,
  type Periodo,
  type Perfil,
  type Tarifas,
  ETIQUETA_ZONA,
  ZONAS,
} from '../shared';
import { estadoAdmin, textoCobro } from '../ui/Extras';
import { Boton, Numero, Pildora, Tarjeta, Titulo, Vacio, c, s } from '../ui/componentes';
import { SelectorPeriodo } from '../ui/SelectorPeriodo';

const PANEL_WEB = 'https://jg22dev.github.io/Cuadra/';

interface Datos {
  equipo: Perfil[];
  cargas: Carga[];
  extras: Colecta[];
  adelantos: Adelanto[];
  pagos: Pago[];
  tarifas: Map<string, Tarifas>;
  mias: Map<string, Tarifas>;
}

async function traer(desde: string, hasta: string): Promise<Datos> {
  const [eq, ca, ex, ad, pa, ta, mi] = await Promise.all([
    supabase.from('perfiles').select('*').order('nombre'),
    supabase.from('cargas').select('*').gte('fecha_retiro', desde).lte('fecha_retiro', hasta).range(0, 4999),
    supabase.from('colectas').select('*').gte('fecha', desde).lte('fecha', hasta).order('fecha', { ascending: false }),
    supabase.from('adelantos').select('*').gte('fecha', desde).lte('fecha', hasta),
    supabase.from('pagos').select('*').eq('semana_inicio', desde),
    supabase.from('tarifas').select('*'),
    supabase.from('tarifas_admin').select('*'), // si falta la tabla, queda vacío
  ]);
  for (const r of [eq, ca, ex, ad, pa, ta]) if (r.error) throw r.error;
  const aMapa = (filas: (Tarifas & { repartidor_id: string })[] | null) =>
    new Map((filas ?? []).map((t) => [t.repartidor_id, { corto: Number(t.corto), largo: Number(t.largo), sabado: Number(t.sabado), caba: Number(t.caba ?? 0), xl: Number(t.xl ?? 0) }]));
  return {
    equipo: eq.data as Perfil[],
    cargas: (ca.data as Carga[]).filter((x) => !x.por_asignar),
    extras: ex.data as Colecta[],
    adelantos: ad.data as Adelanto[],
    pagos: pa.data as Pago[],
    tarifas: aMapa(ta.data as never),
    mias: mi.error ? new Map() : aMapa(mi.data as never),
  };
}

export function Equipo() {
  const [periodo, setPeriodo] = useState<Periodo>('semana');
  const [fecha, setFecha] = useState(hoy());
  const [desde, hasta] = rango(periodo, fecha);
  const [datos, setDatos] = useState<Datos | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [abierto, setAbierto] = useState<string | null>(null);

  const recargar = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      setDatos(await traer(desde, hasta));
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setCargando(false);
    }
  }, [desde, hasta]);

  useFocusEffect(
    useCallback(() => {
      recargar();
    }, [recargar]),
  );

  const repartidores = (datos?.equipo ?? []).filter((p) => p.activo);
  const filas = repartidores
    .map((p) => {
      const cargas = (datos?.cargas ?? []).filter((x) => x.repartidor_id === p.id);
      const extras = (datos?.extras ?? []).filter((x) => x.repartidor_id === p.id);
      const adelantos = (datos?.adelantos ?? []).filter((x) => x.repartidor_id === p.id);
      const tarifas = datos?.mias.get(p.id) ?? datos?.tarifas.get(p.id) ?? { corto: 0, largo: 0, sabado: 0 };
      const l = liquidar(cargas, tarifas, extras, adelantos);
      const r = resumir(cargas.filter((x) => x.estado === 'entregado'));
      const noEntregados = cargas.filter((x) => ESTADOS_NO_ENTREGADOS.includes(x.estado)).length;
      const pago = datos?.pagos.find((x) => x.repartidor_id === p.id) ?? null;
      return { p, cargas, extras, l, r, noEntregados, pago, sinTarifa: !tarifas.corto && !tarifas.largo };
    })
    .filter((f) => f.cargas.length > 0 || f.extras.length > 0 || f.p.rol === 'repartidor');

  const total = resumir((datos?.cargas ?? []).filter((x) => x.estado === 'entregado'));
  const totalPagar = filas.reduce((t, f) => t + f.l.aPagar, 0);
  const sinRevisar = (datos?.extras ?? []).filter((e) => e.lo_pago_yo === null);
  const nombre = (id: string) => {
    const p = datos?.equipo.find((x) => x.id === id);
    return p ? `${p.nombre} ${p.apellido}`.trim() || p.usuario : '—';
  };

  async function decidir(e: Colecta, loPagoYo: boolean) {
    const { error: err } = await supabase.from('colectas').update({ lo_pago_yo: loPagoYo }).eq('id', e.id);
    if (err) return Alert.alert('No se pudo guardar', /lo_pago_yo/.test(err.message) ? 'Falta correr la migración 005 en Supabase.' : mensajeError(err));
    recargar();
  }

  function marcarPagado(f: (typeof filas)[number]) {
    Alert.alert('Marcar pagado', `¿Le pagaste ${pesos(f.l.aPagar)} a ${nombre(f.p.id)} por la semana del ${fechaCorta(desde)}?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Sí, pagado',
        onPress: async () => {
          const { error: err } = await supabase
            .from('pagos')
            .upsert({ repartidor_id: f.p.id, semana_inicio: desde, monto: f.l.aPagar, pagado_en: new Date().toISOString() }, { onConflict: 'repartidor_id,semana_inicio' });
          if (err) return Alert.alert('No se pudo guardar', mensajeError(err));
          recargar();
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={s.pantalla} edges={['top']}>
      <ScrollView contentContainerStyle={s.contenido} refreshControl={<RefreshControl refreshing={cargando} onRefresh={recargar} />}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Titulo>Mi equipo</Titulo>
          <Pressable onPress={() => Linking.openURL(PANEL_WEB)} hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }} accessibilityRole="link">
            <Text style={{ color: c.azul, fontWeight: '600' }}>Panel web ↗</Text>
          </Pressable>
        </View>
        <SelectorPeriodo periodo={periodo} fecha={fecha} onPeriodo={setPeriodo} onFecha={setFecha} />
        {error ? <Text style={{ color: c.rojo }}>{error}</Text> : null}

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Tarjeta estilo={{ flex: 1, padding: 12 }}>
            <Numero etiqueta="Entregados" valor={total.total} />
          </Tarjeta>
          <Tarjeta estilo={{ flex: 1, padding: 12 }}>
            <Numero etiqueta="CABA·Corto·Largo·XL" valor={ZONAS.map((z) => total.zonas[z]).join('·')} />
          </Tarjeta>
          {periodo === 'semana' && (
            <Tarjeta estilo={{ flex: 1.2, padding: 12 }}>
              <Numero etiqueta="Pagás" valor={pesos(totalPagar)} />
            </Tarjeta>
          )}
        </View>

        {sinRevisar.length > 0 && (
          <Tarjeta estilo={{ padding: 14, gap: 10, borderLeftWidth: 4, borderLeftColor: c.naranja }}>
            <Text style={{ fontWeight: '700' }}>
              {sinRevisar.length} {sinRevisar.length === 1 ? 'extra para revisar' : 'extras para revisar'}
            </Text>
            <Text style={{ fontSize: 13, color: c.gris, marginTop: -4 }}>Decidí si te corresponde pagarlo a vos. Si sí, se suma a su liquidación.</Text>
            {sinRevisar.map((e) => (
              <View key={e.id} style={{ borderTopWidth: 1, borderTopColor: c.borde, paddingTop: 10, gap: 8 }}>
                <Text style={s.filaTitulo}>
                  {nombre(e.repartidor_id)} · {ETIQUETA_EXTRA[e.tipo ?? 'colecta']} · {pesos(e.monto)}
                </Text>
                <Text style={s.filaSub}>
                  {e.lugar} · {fechaCorta(e.fecha)} · Dice que paga: {ETIQUETA_QUIEN_PAGA[e.quien_paga ?? 'logistica']}
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Boton texto="No me corresponde" tipo="secundario" onPress={() => decidir(e, false)} estilo={{ flex: 1, minHeight: 42 }} />
                  <Boton texto="Lo pago yo" onPress={() => decidir(e, true)} estilo={{ flex: 1, minHeight: 42 }} />
                </View>
              </View>
            ))}
          </Tarjeta>
        )}

        {filas.length === 0 && !cargando && <Vacio texto="Sin movimientos en este período" />}
        {filas.map((f) => {
          const verDetalle = abierto === f.p.id;
          return (
            <Tarjeta key={f.p.id} estilo={{ padding: 14, gap: 8 }}>
              <Pressable onPress={() => setAbierto(verDetalle ? null : f.p.id)} accessibilityRole="button" style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 17, fontWeight: '700', color: c.tinta }}>{nombre(f.p.id)}</Text>
                  {periodo === 'semana' &&
                    (f.pago ? (
                      <Pildora texto={`Pagado ${pesos(f.pago.monto)}`} color={c.verde} fondo={c.verdeSuave} />
                    ) : (
                      <Text style={{ fontWeight: '800', fontSize: 16 }}>{f.sinTarifa ? 'sin tarifa' : pesos(f.l.aPagar)}</Text>
                    ))}
                </View>
                <Text style={s.filaSub}>
                  {f.r.total} entregados · {ZONAS.filter((z) => f.r.zonas[z]).map((z) => `${f.r.zonas[z]} ${ETIQUETA_ZONA[z]}`).join(' · ')}
                  {f.noEntregados ? ` · ${f.noEntregados} sin entregar` : ''}
                </Text>
                <Text style={s.filaSub}>
                  Flex {f.r.flex} · Turbo {f.r.turbo} · Particulares {f.r.particular}
                  {f.extras.length ? ` · ${f.extras.length} extras` : ''}
                </Text>
              </Pressable>

              {verDetalle && (
                <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: c.borde, paddingTop: 8 }}>
                  {periodo === 'semana' && (
                    <>
                      {[
                        ...(f.l.cabas ? [[`${f.l.cabas} CABA`, f.l.importeCabas]] : []),
                        [`${f.l.cortos} cortos`, f.l.importeCortos],
                        [`${f.l.largos} largos`, f.l.importeLargos],
                        ...(f.l.xls ? [[`${f.l.xls} XL`, f.l.importeXls]] : []),
                        [`${f.l.sabado} de sábado`, f.l.importeSabado],
                        [`Extras que pagás vos`, f.l.importeColectas],
                        [`Adelantos`, -f.l.adelantos],
                      ].map(([t, v]) => (
                        <View key={String(t)} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ color: c.gris }}>{t}</Text>
                          <Text>{pesos(Number(v))}</Text>
                        </View>
                      ))}
                    </>
                  )}
                  {f.extras.filter((e) => e.lo_pago_yo !== false).map((e) => {
                    const adm = estadoAdmin(e);
                    return (
                      <View key={e.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontWeight: '600' }}>
                            {ETIQUETA_EXTRA[e.tipo ?? 'colecta']} · {e.lugar}
                          </Text>
                          <Text style={s.filaSub}>
                            Paga: {ETIQUETA_QUIEN_PAGA[e.quien_paga ?? 'logistica']} · {textoCobro(e)}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end', gap: 4 }}>
                          <Text style={{ fontWeight: '700' }}>{pesos(e.monto)}</Text>
                          {adm && (
                            <Pressable onPress={() => decidir(e, !(e.lo_pago_yo === true))} accessibilityRole="button" accessibilityHint="Cambiar quién lo paga">
                              <Pildora texto={adm.texto} color={adm.color} fondo={adm.fondo} />
                            </Pressable>
                          )}
                        </View>
                      </View>
                    );
                  })}
                  {f.extras.some((e) => e.lo_pago_yo === false) && (
                    <Text style={s.filaSub}>
                      {f.extras.filter((e) => e.lo_pago_yo === false).length} extra(s) que no te corresponden: ocultos (no se suman).
                    </Text>
                  )}
                  {periodo === 'semana' && !f.pago && !f.sinTarifa && f.l.aPagar > 0 && (
                    <Boton texto={`Marcar pagado ${pesos(f.l.aPagar)}`} tipo="borde" onPress={() => marcarPagado(f)} estilo={{ minHeight: 44 }} />
                  )}
                </View>
              )}
            </Tarjeta>
          );
        })}
        <Text style={{ fontSize: 12, color: c.gris, textAlign: 'center' }}>
          Tocá un repartidor para ver el detalle. Las tarifas, asignar envíos y el mapa están en el panel web.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
