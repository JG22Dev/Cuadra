// Extras del repartidor: colectas, horas en depósito, viajes especiales…
// Cada uno anota quién se lo paga, si ya lo cobró y cuándo lo cobra.
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { agregarColecta, borrarColecta, actualizarColecta } from '../lib/datos';
import { mensajeError } from '../lib/supabase';
import { ETIQUETA_EXTRA, fechaCorta, hoy, pesos, type Colecta, type QuienPaga, type TipoExtra } from '../shared';
import { Boton, Campo, Etiqueta, Opciones, Pildora, Tarjeta, Vacio, c, s } from './componentes';

const aNumero = (t: string) => Number(t.replace(/[^\d]/g, '') || 0);

const PAGA_CORTO: Record<QuienPaga, string> = { admin: 'Javier', logistica: 'La logística', cliente: 'El cliente', otro: 'Otro' };

/** "15/12" → "2026-12-15" (año actual). Vacío o inválido → null. */
function fechaDe(texto: string): string | null {
  const m = texto.trim().match(/^(\d{1,2})[/-](\d{1,2})$/);
  if (!m) return null;
  const [d, mes] = [Number(m[1]), Number(m[2])];
  if (d < 1 || d > 31 || mes < 1 || mes > 12) return null;
  return `${hoy().slice(0, 4)}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function estadoAdmin(e: Colecta): { texto: string; color: string; fondo: string } | null {
  if (e.lo_pago_yo === undefined) return null;
  if (e.lo_pago_yo === true) return { texto: 'Lo paga Javier', color: c.verde, fondo: c.verdeSuave };
  if (e.lo_pago_yo === false) return { texto: 'Lo paga otro', color: c.gris, fondo: '#EEF0F3' };
  return { texto: 'Sin revisar', color: c.naranja, fondo: c.naranjaSuave };
}

export function textoCobro(e: Colecta): string {
  if (e.cobrado) return `Cobrado${e.cobrado_en ? ` el ${fechaCorta(e.cobrado_en)}` : ''} ✓`;
  return e.cobro_estimado ? `Lo cobrás el ${fechaCorta(e.cobro_estimado)}` : 'Todavía no lo cobraste';
}

interface Nuevo {
  tipo: TipoExtra;
  lugar: string;
  cantidad: string;
  monto: string;
  quien: QuienPaga;
  cobrado: 'si' | 'no';
  cuando: string;
}

export function MisExtras({
  repartidorId,
  extras,
  fechaPorDefecto,
  onCambio,
}: {
  repartidorId: string;
  extras: Colecta[];
  fechaPorDefecto: string;
  onCambio: () => void;
}) {
  const [nuevo, setNuevo] = useState<Nuevo | null>(null);
  const aCobrar = extras.filter((e) => !e.cobrado).reduce((t, e) => t + Number(e.monto || 0), 0);
  const cobrados = extras.filter((e) => e.cobrado).reduce((t, e) => t + Number(e.monto || 0), 0);

  async function guardar() {
    if (!nuevo) return;
    if (!nuevo.lugar.trim()) return Alert.alert('Falta el detalle', 'Escribí qué fue: dónde fue la colecta, qué depósito, etc.');
    if (!aNumero(nuevo.monto)) return Alert.alert('Falta el monto', 'Poné cuánto te pagan por esto.');
    const cuando = nuevo.cobrado === 'no' ? fechaDe(nuevo.cuando) : null;
    if (nuevo.cobrado === 'no' && nuevo.cuando.trim() && !cuando) return Alert.alert('Fecha', 'Escribí la fecha así: 15/12');
    try {
      await agregarColecta({
        repartidor_id: repartidorId,
        fecha: fechaPorDefecto,
        tipo: nuevo.tipo,
        lugar: nuevo.lugar.trim(),
        cantidad: aNumero(nuevo.cantidad),
        monto: aNumero(nuevo.monto),
        nota: '',
        quien_paga: nuevo.quien,
        cobrado: nuevo.cobrado === 'si',
        cobrado_en: nuevo.cobrado === 'si' ? hoy() : null,
        cobro_estimado: cuando,
      });
      setNuevo(null);
      onCambio();
    } catch (e) {
      Alert.alert(
        'No se pudo guardar',
        /column|tipo|quien_paga/.test(mensajeError(e)) ? 'Falta actualizar la base de datos. Avisale a Javier.' : mensajeError(e),
      );
    }
  }

  function opcionesDe(e: Colecta) {
    Alert.alert(`${ETIQUETA_EXTRA[e.tipo ?? 'colecta']} · ${e.lugar}`, `${pesos(e.monto)} · ${textoCobro(e)}`, [
      e.cobrado
        ? { text: 'Marcar como NO cobrado', onPress: () => actualizarColecta(e.id, { cobrado: false, cobrado_en: null }).then(onCambio) }
        : { text: 'Ya lo cobré', onPress: () => actualizarColecta(e.id, { cobrado: true, cobrado_en: hoy() }).then(onCambio) },
      {
        text: 'Borrar',
        style: 'destructive',
        onPress: () => borrarColecta(e.id).then(onCambio),
      },
      { text: 'Cerrar', style: 'cancel' },
    ]);
  }

  const etiquetaCantidad = nuevo?.tipo === 'deposito' ? 'Horas' : nuevo?.tipo === 'colecta' ? 'Paquetes' : 'Cantidad';

  return (
    <>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontWeight: '700' }}>Extras</Text>
        {!nuevo && (
          <Boton
            texto="+ Agregar extra"
            tipo="borde"
            onPress={() => setNuevo({ tipo: 'colecta', lugar: '', cantidad: '', monto: '', quien: 'logistica', cobrado: 'no', cuando: '' })}
            estilo={{ minHeight: 40 }}
          />
        )}
      </View>
      <Text style={{ fontSize: 13, color: c.gris, marginTop: -6 }}>
        Colectas, horas en depósito, viajes especiales… Anotalos para llevar tu cuenta de lo que te deben.
      </Text>

      {nuevo && (
        <Tarjeta estilo={{ padding: 14, gap: 10 }}>
          <Etiqueta>¿Qué fue?</Etiqueta>
          <Opciones
            valor={nuevo.tipo}
            onChange={(tipo) => setNuevo({ ...nuevo, tipo })}
            opciones={[
              { valor: 'colecta', texto: 'Colecta' },
              { valor: 'deposito', texto: 'Depósito' },
              { valor: 'viaje', texto: 'Viaje' },
              { valor: 'otro', texto: 'Otro' },
            ]}
          />
          <Campo
            etiqueta="Detalle"
            value={nuevo.lugar}
            onChangeText={(lugar) => setNuevo({ ...nuevo, lugar })}
            placeholder={nuevo.tipo === 'deposito' ? 'Ej: ayudé en el depósito de Garano' : 'Ej: vendedor en Sarandí'}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Campo etiqueta={etiquetaCantidad} value={nuevo.cantidad} onChangeText={(cantidad) => setNuevo({ ...nuevo, cantidad })} keyboardType="number-pad" />
            </View>
            <View style={{ flex: 1 }}>
              <Campo etiqueta="Te pagan" value={nuevo.monto} onChangeText={(monto) => setNuevo({ ...nuevo, monto })} keyboardType="number-pad" placeholder="$ 0" />
            </View>
          </View>
          <Etiqueta>¿Quién te lo paga?</Etiqueta>
          <Opciones
            valor={nuevo.quien}
            onChange={(quien) => setNuevo({ ...nuevo, quien })}
            opciones={[
              { valor: 'logistica', texto: 'Logística' },
              { valor: 'admin', texto: 'Javier' },
              { valor: 'cliente', texto: 'Cliente' },
              { valor: 'otro', texto: 'Otro' },
            ]}
          />
          <Etiqueta>¿Ya lo cobraste?</Etiqueta>
          <Opciones
            valor={nuevo.cobrado}
            onChange={(cobrado) => setNuevo({ ...nuevo, cobrado })}
            opciones={[
              { valor: 'no', texto: 'Todavía no' },
              { valor: 'si', texto: 'Sí, ya lo cobré' },
            ]}
          />
          {nuevo.cobrado === 'no' && (
            <Campo
              etiqueta="¿Cuándo lo cobrás? (si sabés)"
              value={nuevo.cuando}
              onChangeText={(cuando) => setNuevo({ ...nuevo, cuando })}
              placeholder="Ej: 19/12"
              keyboardType="numbers-and-punctuation"
            />
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Boton texto="Cancelar" tipo="secundario" onPress={() => setNuevo(null)} estilo={{ flex: 1 }} />
            <Boton texto="Guardar" onPress={guardar} estilo={{ flex: 1 }} />
          </View>
        </Tarjeta>
      )}

      {extras.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Tarjeta estilo={{ flex: 1, padding: 12 }}>
            <Text style={{ fontSize: 12, color: c.gris }}>Te deben</Text>
            <Text style={{ fontSize: 18, fontWeight: '800', color: c.naranja }}>{pesos(aCobrar)}</Text>
          </Tarjeta>
          <Tarjeta estilo={{ flex: 1, padding: 12 }}>
            <Text style={{ fontSize: 12, color: c.gris }}>Ya cobraste</Text>
            <Text style={{ fontSize: 18, fontWeight: '800', color: c.verde }}>{pesos(cobrados)}</Text>
          </Tarjeta>
        </View>
      )}

      <Tarjeta>
        {extras.length === 0 ? (
          <Vacio texto="Sin extras esta semana" />
        ) : (
          extras.map((e) => {
            const adm = estadoAdmin(e);
            return (
              <Pressable key={e.id} style={s.fila} onPress={() => opcionesDe(e)} accessibilityRole="button" accessibilityHint="Marcar cobrado o borrar">
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.filaTitulo}>
                    {ETIQUETA_EXTRA[e.tipo ?? 'colecta']} · {e.lugar}
                  </Text>
                  <Text style={s.filaSub}>
                    {fechaCorta(e.fecha)}
                    {e.cantidad ? ` · ${e.cantidad} ${e.tipo === 'deposito' ? 'h' : 'paq.'}` : ''} · Paga: {PAGA_CORTO[e.quien_paga ?? 'admin']}
                  </Text>
                  <Text style={[s.filaSub, { color: e.cobrado ? c.verde : c.naranja }]}>{textoCobro(e)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={{ fontWeight: '700' }}>{pesos(e.monto)}</Text>
                  {adm && <Pildora texto={adm.texto} color={adm.color} fondo={adm.fondo} />}
                </View>
              </Pressable>
            );
          })
        )}
      </Tarjeta>
      {extras.length > 0 && <Text style={{ fontSize: 12, color: c.gris, marginTop: -6 }}>Tocá un extra para marcarlo cobrado o borrarlo.</Text>}
    </>
  );
}
