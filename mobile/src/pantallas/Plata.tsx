import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { adelantosEntre, agregarColecta, borrarColecta, colectasEntre, guardarTarifas, pagoDeSemana, traerTarifas } from '../lib/datos';
import { useSesion } from '../lib/sesion';
import { mensajeError } from '../lib/supabase';
import { useCargas } from '../lib/useCargas';
import { diaDeCobro, fechaCorta, hoy, liquidar, pesos, rango, type Adelanto, type Colecta, type Pago, type Tarifas } from '../shared';
import { Boton, Campo, Tarjeta, Titulo, Vacio, c, s } from '../ui/componentes';
import { SelectorPeriodo } from '../ui/SelectorPeriodo';
import { ConTeclado } from '../ui/Teclado';

const aNumero = (t: string) => Number(t.replace(/[^\d]/g, '') || 0);

export function Plata() {
  const { perfil } = useSesion();
  const [fecha, setFecha] = useState(hoy());
  const [desde, hasta] = rango('semana', fecha);
  const { cargas, recargar: recargarCargas } = useCargas(desde, hasta);
  const [tarifas, setTarifas] = useState<Tarifas>({ corto: 0, largo: 0, sabado: 0 });
  const [textoTarifas, setTextoTarifas] = useState({ corto: '', largo: '', sabado: '' });
  const [colectas, setColectas] = useState<Colecta[]>([]);
  const [adelantos, setAdelantos] = useState<Adelanto[]>([]);
  const [pago, setPago] = useState<Pago | null>(null);
  const [cargando, setCargando] = useState(false);
  const [nueva, setNueva] = useState<{ lugar: string; cantidad: string; monto: string } | null>(null);

  const recargar = useCallback(async () => {
    if (!perfil) return;
    setCargando(true);
    try {
      const [t, col, ade, pag] = await Promise.all([
        traerTarifas(perfil.id),
        colectasEntre(perfil.id, desde, hasta),
        adelantosEntre(perfil.id, desde, hasta),
        pagoDeSemana(perfil.id, desde),
      ]);
      setTarifas(t);
      setTextoTarifas({ corto: t.corto ? String(t.corto) : '', largo: t.largo ? String(t.largo) : '', sabado: t.sabado ? String(t.sabado) : '' });
      setColectas(col);
      setAdelantos(ade);
      setPago(pag);
    } catch {
      // sin señal: se ve lo último
    } finally {
      setCargando(false);
    }
  }, [perfil, desde, hasta]);

  useFocusEffect(
    useCallback(() => {
      recargar();
    }, [recargar]),
  );

  const l = liquidar(cargas, tarifas, colectas, adelantos);
  const sinTarifas = !tarifas.corto && !tarifas.largo;

  async function guardarMisTarifas() {
    if (!perfil) return;
    const t = { corto: aNumero(textoTarifas.corto), largo: aNumero(textoTarifas.largo), sabado: aNumero(textoTarifas.sabado) };
    try {
      await guardarTarifas(perfil.id, t);
      setTarifas(t);
      Alert.alert('Listo', 'Tarifas guardadas');
    } catch (e) {
      Alert.alert('No se pudo guardar', mensajeError(e));
    }
  }

  async function guardarColecta() {
    if (!perfil || !nueva) return;
    if (!nueva.lugar.trim()) return Alert.alert('Falta el lugar', 'Escribí dónde hiciste la colecta');
    try {
      await agregarColecta({
        repartidor_id: perfil.id,
        fecha: hoy() >= desde && hoy() <= hasta ? hoy() : desde,
        lugar: nueva.lugar.trim(),
        cantidad: aNumero(nueva.cantidad),
        monto: aNumero(nueva.monto),
        nota: '',
      });
      setNueva(null);
      recargar();
    } catch (e) {
      Alert.alert('No se pudo guardar', mensajeError(e));
    }
  }

  return (
    <SafeAreaView style={s.pantalla} edges={['top']}>
      <ConTeclado refreshControl={<RefreshControl refreshing={cargando} onRefresh={() => { recargar(); recargarCargas(); }} />}>
          <Titulo>Mi plata</Titulo>
          <SelectorPeriodo periodo="semana" fecha={fecha} onFecha={setFecha} />

          <View style={{ backgroundColor: c.oscuro, borderRadius: 18, padding: 18, gap: 10 }}>
            <Text style={{ color: '#C9CED6', fontSize: 13 }}>{pago ? 'Te pagaron esta semana' : 'Llevás ganado esta semana'}</Text>
            <Text style={{ color: '#fff', fontSize: 36, fontWeight: '800' }}>{sinTarifas ? '—' : pesos(pago ? pago.monto : l.aPagar)}</Text>
            {sinTarifas && <Text style={{ color: '#FFB58A', fontSize: 13 }}>Cargá tus tarifas abajo para ver la plata.</Text>}
            {[
              [`${l.cortos} cortos × ${pesos(tarifas.corto)}`, l.importeCortos],
              [`${l.largos} largos × ${pesos(tarifas.largo)}`, l.importeLargos],
              [`${l.sabado} de sábado × ${pesos(tarifas.sabado)}`, l.importeSabado],
              [`${l.colectas} ${l.colectas === 1 ? 'colecta' : 'colectas'}`, l.importeColectas],
            ].map(([t, v]) => (
              <View key={String(t)} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: '#C9CED6', fontSize: 13 }}>{t}</Text>
                <Text style={{ color: '#fff', fontSize: 13 }}>{pesos(Number(v))}</Text>
              </View>
            ))}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#343B47', paddingTop: 6 }}>
              <Text style={{ color: '#FFB58A', fontSize: 13 }}>Adelantos recibidos</Text>
              <Text style={{ color: '#FFB58A', fontSize: 13 }}>− {pesos(l.adelantos)}</Text>
            </View>
            <Text style={{ color: '#C9CED6', fontSize: 12 }}>
              {pago ? `Pagado el ${fechaCorta(pago.pagado_en.slice(0, 10))}` : `Se cobra el ${fechaCorta(diaDeCobro(desde))}`} · solo cuentan los entregados
            </Text>
          </View>

          <Tarjeta estilo={{ padding: 14, gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontWeight: '700' }}>Mis tarifas por paquete</Text>
              <Text style={{ fontSize: 12, color: c.gris }}>Las cargás vos</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['corto', 'largo', 'sabado'] as const).map((k) => (
                <View key={k} style={{ flex: 1 }}>
                  <Campo
                    etiqueta={k === 'sabado' ? 'Sábado' : k === 'corto' ? 'Corto' : 'Largo'}
                    value={textoTarifas[k]}
                    onChangeText={(t) => setTextoTarifas((a) => ({ ...a, [k]: t }))}
                    keyboardType="number-pad"
                    placeholder="$ 0"
                  />
                </View>
              ))}
            </View>
            <Boton texto="Guardar tarifas" tipo="borde" onPress={guardarMisTarifas} estilo={{ minHeight: 44 }} />
          </Tarjeta>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontWeight: '700' }}>Colectas</Text>
            {!nueva && <Boton texto="+ Agregar colecta" tipo="borde" onPress={() => setNueva({ lugar: '', cantidad: '', monto: '' })} estilo={{ minHeight: 40 }} />}
          </View>
          {nueva && (
            <Tarjeta estilo={{ padding: 14, gap: 10 }}>
              <Campo etiqueta="Dónde" value={nueva.lugar} onChangeText={(lugar) => setNueva({ ...nueva, lugar })} placeholder="Ej: vendedor en Sarandí" />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Campo etiqueta="Paquetes" value={nueva.cantidad} onChangeText={(cantidad) => setNueva({ ...nueva, cantidad })} keyboardType="number-pad" />
                </View>
                <View style={{ flex: 1 }}>
                  <Campo etiqueta="Te pagan" value={nueva.monto} onChangeText={(monto) => setNueva({ ...nueva, monto })} keyboardType="number-pad" placeholder="$ 0" />
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Boton texto="Cancelar" tipo="secundario" onPress={() => setNueva(null)} estilo={{ flex: 1 }} />
                <Boton texto="Guardar" onPress={guardarColecta} estilo={{ flex: 1 }} />
              </View>
            </Tarjeta>
          )}
          <Tarjeta>
            {colectas.length === 0 ? (
              <Vacio texto="Sin colectas esta semana" />
            ) : (
              colectas.map((col) => (
                <View key={col.id} style={s.fila}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.filaTitulo}>{col.lugar}</Text>
                    <Text style={s.filaSub}>
                      {fechaCorta(col.fecha)} · {col.cantidad} paquetes retirados
                    </Text>
                  </View>
                  <Text
                    style={{ fontWeight: '700' }}
                    onLongPress={() =>
                      Alert.alert('Borrar colecta', `¿Borrar la colecta de ${col.lugar}?`, [
                        { text: 'Cancelar', style: 'cancel' },
                        { text: 'Borrar', style: 'destructive', onPress: () => borrarColecta(col.id).then(recargar) },
                      ])
                    }
                  >
                    {pesos(col.monto)}
                  </Text>
                </View>
              ))
            )}
          </Tarjeta>

          {adelantos.length > 0 && (
            <>
              <Text style={{ fontWeight: '700' }}>Adelantos</Text>
              <Tarjeta>
                {adelantos.map((a) => (
                  <View key={a.id} style={s.fila}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.filaTitulo}>{a.quien_dio === 'logistica' ? 'De la logística' : 'Del admin'}</Text>
                      <Text style={s.filaSub}>{fechaCorta(a.fecha)}{a.nota ? ` · ${a.nota}` : ''}</Text>
                    </View>
                    <Text style={{ fontWeight: '700', color: c.naranja }}>− {pesos(a.monto)}</Text>
                  </View>
                ))}
              </Tarjeta>
            </>
          )}
      </ConTeclado>
    </SafeAreaView>
  );
}
