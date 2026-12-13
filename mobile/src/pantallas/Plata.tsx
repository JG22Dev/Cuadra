import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { adelantosEntre, colectasEntre, guardarTarifas, pagoDeSemana, traerTarifas } from '../lib/datos';
import { useSesion } from '../lib/sesion';
import { mensajeError } from '../lib/supabase';
import { useCargas } from '../lib/useCargas';
import { diaDeCobro, fechaCorta, hoy, liquidar, pesos, rango, tarifaDeZona, type Adelanto, type Colecta, type Pago, type Tarifas } from '../shared';
import { Boton, Campo, Tarjeta, Titulo, c, s } from '../ui/componentes';
import { SelectorPeriodo } from '../ui/SelectorPeriodo';
import { MisExtras } from '../ui/Extras';
import { ConTeclado } from '../ui/Teclado';

const aNumero = (t: string) => Number(t.replace(/[^\d]/g, '') || 0);

export function Plata() {
  const { perfil } = useSesion();
  const [fecha, setFecha] = useState(hoy());
  const [desde, hasta] = rango('semana', fecha);
  const { cargas, recargar: recargarCargas } = useCargas(desde, hasta);
  const [tarifas, setTarifas] = useState<Tarifas>({ corto: 0, largo: 0, sabado: 0 });
  const [textoTarifas, setTextoTarifas] = useState({ corto: '', largo: '', sabado: '', caba: '', xl: '' });
  const [colectas, setColectas] = useState<Colecta[]>([]);
  const [adelantos, setAdelantos] = useState<Adelanto[]>([]);
  const [pago, setPago] = useState<Pago | null>(null);
  const [cargando, setCargando] = useState(false);
  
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
      const txt = (v?: number) => (v ? String(v) : '');
      setTextoTarifas({ corto: txt(t.corto), largo: txt(t.largo), sabado: txt(t.sabado), caba: txt(t.caba), xl: txt(t.xl) });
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
    const t = {
      corto: aNumero(textoTarifas.corto),
      largo: aNumero(textoTarifas.largo),
      sabado: aNumero(textoTarifas.sabado),
      caba: aNumero(textoTarifas.caba),
      xl: aNumero(textoTarifas.xl),
    };
    try {
      await guardarTarifas(perfil.id, t);
      setTarifas(t);
      Alert.alert('Listo', 'Tarifas guardadas');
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
              ...(l.cabas ? [[`${l.cabas} CABA × ${pesos(tarifaDeZona(tarifas, 'caba'))}`, l.importeCabas]] : []),
              [`${l.cortos} cortos × ${pesos(tarifas.corto)}`, l.importeCortos],
              [`${l.largos} largos × ${pesos(tarifas.largo)}`, l.importeLargos],
              ...(l.xls ? [[`${l.xls} XL × ${pesos(tarifaDeZona(tarifas, 'xl'))}`, l.importeXls]] : []),
              [`${l.sabado} de sábado × ${pesos(tarifas.sabado)}`, l.importeSabado],
              [`${l.colectas} ${l.colectas === 1 ? 'extra' : 'extras'} que paga Javier`, l.importeColectas],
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
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {(['caba', 'corto', 'largo', 'xl', 'sabado'] as const).map((k) => (
                <View key={k} style={{ flexBasis: '30%', flexGrow: 1 }}>
                  <Campo
                    etiqueta={{ caba: 'CABA', corto: 'Corto', largo: 'Largo', xl: 'XL', sabado: 'Sábado' }[k]}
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

          {perfil && (
            <MisExtras
              repartidorId={perfil.id}
              extras={colectas}
              fechaPorDefecto={hoy() >= desde && hoy() <= hasta ? hoy() : desde}
              onCambio={recargar}
            />
          )}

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
