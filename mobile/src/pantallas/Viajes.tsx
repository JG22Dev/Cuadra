import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, SectionList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCargas, type CargaVista } from '../lib/useCargas';
import type { Rutas } from '../navegacion';
import { ETIQUETA_TIPO, ETIQUETA_ZONA, ZONAS, fechaLarga, hoy, hora, rango, resumir, type Periodo } from '../shared';
import { COLOR_ZONA, Numero, PildoraDistancia, PildoraEstado, Titulo, Vacio, c, s } from '../ui/componentes';
import { SelectorPeriodo } from '../ui/SelectorPeriodo';

type Filtro = 'todos' | 'entregados' | 'no';

export function Viajes() {
  const nav = useNavigation<NavigationProp<Rutas>>();
  const [periodo, setPeriodo] = useState<Periodo>('semana');
  const [fecha, setFecha] = useState(hoy());
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [desde, hasta] = rango(periodo, fecha);
  const { cargas, cargando, recargar, error } = useCargas(desde, hasta);
  const r = resumir(cargas);

  const secciones = useMemo(() => {
    const filtradas = cargas.filter((x) => (filtro === 'todos' ? true : filtro === 'entregados' ? x.estado === 'entregado' : x.estado !== 'entregado'));
    const porDia = new Map<string, CargaVista[]>();
    for (const x of filtradas) porDia.set(x.fecha_retiro, [...(porDia.get(x.fecha_retiro) ?? []), x]);
    return [...porDia.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([dia, data]) => ({ dia, data }));
  }, [cargas, filtro]);

  return (
    <SafeAreaView style={s.pantalla} edges={['top']}>
      <SectionList
        sections={secciones}
        keyExtractor={(x) => x.id}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={cargando} onRefresh={recargar} />}
        contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 8 }}>
            <Titulo>Mis viajes</Titulo>
            <SelectorPeriodo periodo={periodo} fecha={fecha} onPeriodo={setPeriodo} onFecha={setFecha} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Numero etiqueta="Flex" valor={r.flex + r.turbo} />
              <Numero etiqueta="Partic." valor={r.particular} />
              {ZONAS.filter((z) => z === 'corto' || z === 'largo' || r.zonas[z]).map((z) => (
                <Numero key={z} etiqueta={ETIQUETA_ZONA[z]} valor={r.zonas[z]} color={COLOR_ZONA[z].color} />
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              {(
                [
                  ['todos', `Todos ${r.total}`, c.tinta],
                  ['entregados', `Entregados ${r.entregados}`, c.verde],
                  ['no', `No entregados ${r.total - r.entregados}`, c.ambar],
                ] as const
              ).map(([f, t, col]) => (
                <Pressable
                  key={f}
                  onPress={() => setFiltro(f)}
                  style={{ minHeight: 36, paddingHorizontal: 12, borderRadius: 18, justifyContent: 'center', backgroundColor: filtro === f ? c.oscuro : '#fff', borderWidth: filtro === f ? 0 : 1, borderColor: '#D5DAE1' }}
                >
                  <Text style={{ fontSize: 13, color: filtro === f ? '#fff' : col }}>{t}</Text>
                </Pressable>
              ))}
            </View>
            {error ? <Text style={{ color: c.rojo }}>{error}</Text> : null}
          </View>
        }
        ListEmptyComponent={<Vacio texto="No hay viajes en este período" />}
        renderSectionHeader={({ section }) => (
          <Text style={{ fontSize: 12, fontWeight: '700', color: c.gris, textTransform: 'uppercase', marginTop: 14, marginBottom: 6 }}>
            {fechaLarga(section.dia)} · {section.data.length} {section.data.length === 1 ? 'paquete' : 'paquetes'}
          </Text>
        )}
        renderItem={({ item, index, section }) => (
          <Pressable
            disabled={Boolean(item.local)}
            onPress={() => nav.navigate('EditarCarga', { carga: item })}
            style={[
              s.fila,
              { backgroundColor: '#fff', borderLeftWidth: 1, borderRightWidth: 1, borderColor: c.borde },
              index === 0 && { borderTopWidth: 1, borderTopLeftRadius: 14, borderTopRightRadius: 14 },
              index === section.data.length - 1 && { borderBottomColor: c.borde, borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={s.filaTitulo} numberOfLines={1}>
                {item.direccion || 'Sin dirección'}
                {item.localidad ? `, ${item.localidad}` : ''}
              </Text>
              <Text style={s.filaSub}>
                {ETIQUETA_TIPO[item.tipo]} · {item.local ? 'en el celu, falta subir' : hora(item.creado_en)}
              </Text>
            </View>
            <PildoraDistancia d={item.distancia} />
            <PildoraEstado e={item.estado} />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}
