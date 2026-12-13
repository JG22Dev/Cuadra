import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert, FlatList, RefreshControl, Text, View } from 'react-native';
import { actualizarCarga, cargasPendientes } from '../lib/datos';
import { useSesion } from '../lib/sesion';
import { mensajeError } from '../lib/supabase';
import type { PropsDe } from '../navegacion';
import { ETIQUETA_TIPO, ETIQUETA_ZONA, fechaCorta, hoy, type Carga } from '../shared';
import { Boton, PildoraEstado, Tarjeta, Vacio, c, s } from '../ui/componentes';

export function Pendientes({ navigation }: PropsDe<'Pendientes'>) {
  const { perfil } = useSesion();
  const insets = useSafeAreaInsets();
  const [lista, setLista] = useState<Carga[]>([]);
  const [cargando, setCargando] = useState(true);

  const recargar = useCallback(async () => {
    if (!perfil) return;
    setCargando(true);
    try {
      setLista(await cargasPendientes(perfil.id));
    } catch (e) {
      Alert.alert('Sin conexión', mensajeError(e));
    } finally {
      setCargando(false);
    }
  }, [perfil]);

  useFocusEffect(
    useCallback(() => {
      recargar();
    }, [recargar]),
  );

  async function cambiar(carga: Carga, cambios: Partial<Carga>) {
    try {
      await actualizarCarga(carga.id, cambios);
      recargar();
    } catch (e) {
      Alert.alert('No se pudo guardar', mensajeError(e));
    }
  }

  function opciones(carga: Carga) {
    Alert.alert(carga.direccion || 'Paquete', '¿Qué pasó en este intento?', [
      { text: 'Entregado', onPress: () => cambiar(carga, { estado: 'entregado', fecha_entrega: hoy(), intentos: carga.intentos + 1 }) },
      { text: 'Ausente otra vez', onPress: () => cambiar(carga, { estado: 'ausente', intentos: carga.intentos + 1 }) },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  }

  return (
    <FlatList
      data={lista}
      keyExtractor={(x) => x.id}
      refreshControl={<RefreshControl refreshing={cargando} onRefresh={recargar} />}
      contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 40 + insets.bottom }}
      ListHeaderComponent={
        <View style={{ backgroundColor: c.ambarSuave, borderWidth: 1, borderColor: '#F2DDB0', borderRadius: 14, padding: 12 }}>
          <Text style={{ color: '#6B4100', fontSize: 13 }}>
            Cuentan para la semana en que los <Text style={{ fontWeight: '700' }}>retiraste</Text>, aunque los entregues otro día.
          </Text>
        </View>
      }
      ListEmptyComponent={cargando ? undefined : <Vacio texto="No te falta entregar ninguno 👍" />}
      renderItem={({ item }) => (
        <Tarjeta estilo={{ padding: 14, gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={[s.filaTitulo, { fontSize: 15 }]}>
                {item.direccion}
                {item.localidad ? `, ${item.localidad}` : ''}
              </Text>
              <Text style={s.filaSub}>
                {ETIQUETA_TIPO[item.tipo]} · {ETIQUETA_ZONA[item.distancia] ?? item.distancia}
              </Text>
            </View>
            <PildoraEstado e={item.estado} />
          </View>
          <Text style={{ fontSize: 12, color: c.grisOscuro }}>
            Retirado: <Text style={{ fontWeight: '700' }}>{fechaCorta(item.fecha_retiro)}</Text> · Intentos: <Text style={{ fontWeight: '700' }}>{item.intentos}</Text>
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Boton texto="Registrar intento" onPress={() => opciones(item)} estilo={{ flex: 1, minHeight: 44 }} />
            <Boton
              texto="Devolver"
              tipo="secundario"
              estilo={{ flex: 1, minHeight: 44 }}
              onPress={() =>
                Alert.alert('Devolver a la logística', 'El paquete deja de figurar como pendiente.', [
                  { text: 'Cancelar', style: 'cancel' },
                  { text: 'Devolver', onPress: () => cambiar(item, { estado: 'devuelto' }) },
                ])
              }
            />
          </View>
          <Text onPress={() => navigation.navigate('EditarCarga', { carga: item })} style={{ color: c.azul, fontSize: 13, paddingVertical: 4 }}>
            Editar datos
          </Text>
        </Tarjeta>
      )}
    />
  );
}
