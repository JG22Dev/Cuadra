import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert, FlatList, Text, View } from 'react-native';
import { descartarDeCola, useCola } from '../lib/cola';
import { ETIQUETA_ESTADO, ETIQUETA_TIPO } from '../shared';
import { Boton, Tarjeta, Vacio, c, s } from '../ui/componentes';
import { Icono } from '../ui/Icono';

export function PorSubir() {
  const { items, subiendo, conSenal, sincronizar } = useCola();
  const insets = useSafeAreaInsets();
  return (
    <FlatList
      data={items}
      keyExtractor={(x) => x.client_id}
      contentContainerStyle={{ padding: 20, gap: 12, paddingBottom: 40 + insets.bottom }}
      ListHeaderComponent={
        <Tarjeta estilo={{ padding: 14, gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Icono nombre={conSenal ? 'reloj' : 'sinSenal'} color={c.grisOscuro} />
            <Text style={{ fontWeight: '700', flex: 1 }}>
              {items.length} {items.length === 1 ? 'carga guardada' : 'cargas guardadas'} en el celu
            </Text>
          </View>
          <Text style={{ fontSize: 13, color: c.gris }}>
            {conSenal
              ? subiendo
                ? 'Subiendo…'
                : 'Se suben solas. Si alguna tiene un error, revisala abajo.'
              : 'Sin señal. Apenas vuelva internet se suben solas. No borres la app ni cierres sesión.'}
          </Text>
          <Boton texto="Reintentar ahora" tipo="secundario" onPress={sincronizar} cargando={subiendo} />
        </Tarjeta>
      }
      ListEmptyComponent={<Vacio texto="Todo subido ✓" />}
      renderItem={({ item }) => (
        <Tarjeta>
          <View style={[s.fila, { borderBottomWidth: 0 }]}>
            <View style={{ flex: 1 }}>
              <Text style={s.filaTitulo} numberOfLines={1}>
                {item.direccion || 'Sin dirección'}
                {item.localidad ? `, ${item.localidad}` : ''}
              </Text>
              <Text style={s.filaSub}>
                {ETIQUETA_TIPO[item.tipo]} · {ETIQUETA_ESTADO[item.estado]}
              </Text>
              {item.error ? <Text style={{ color: c.rojo, fontSize: 12, marginTop: 4 }}>{item.error}</Text> : null}
            </View>
            {item.error ? (
              <Text
                accessibilityRole="button"
                onPress={() =>
                  Alert.alert('Descartar carga', 'Se borra del celu y no se sube.', [
                    { text: 'Cancelar', style: 'cancel' },
                    { text: 'Descartar', style: 'destructive', onPress: () => descartarDeCola(item.client_id) },
                  ])
                }
                style={{ color: c.rojo, fontWeight: '700', padding: 8 }}
              >
                Descartar
              </Text>
            ) : null}
          </View>
        </Tarjeta>
      )}
    />
  );
}
