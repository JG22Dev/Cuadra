import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCola } from '../lib/cola';
import { cargasPendientes } from '../lib/datos';
import { useSesion } from '../lib/sesion';
import { useCargas } from '../lib/useCargas';
import type { Rutas } from '../navegacion';
import { ETIQUETA_TIPO, fechaLarga, hoy, hora, resumir } from '../shared';
import { PildoraDistancia, PildoraEstado, Tarjeta, Vacio, c, s } from '../ui/componentes';
import { Icono } from '../ui/Icono';
import { tutorialVisto } from './Tutorial';

export function Hoy() {
  const nav = useNavigation<NavigationProp<Rutas & { Viajes: undefined }>>();
  const { perfil, salir } = useSesion();
  const dia = hoy();
  const { cargas, cargando, recargar } = useCargas(dia, dia);
  const { items, conSenal, subiendo } = useCola();
  const [pendientes, setPendientes] = useState(0);
  const r = resumir(cargas);

  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    if (!perfil) return;
    let vigente = true;
    cargasPendientes(perfil.id)
      .then((l) => vigente && setPendientes(l.length))
      .catch(() => undefined); // sin señal: queda el número anterior
    return () => {
      vigente = false;
    };
  }, [perfil, cargas.length, vuelta]);

  // La primera vez que entra, le mostramos el tutorial.
  useEffect(() => {
    if (!perfil) return;
    tutorialVisto(perfil.id).then((visto) => {
      if (!visto) nav.navigate('Tutorial', { usuarioId: perfil.id });
    });
  }, [perfil?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const iniciales = `${perfil?.nombre?.[0] ?? perfil?.usuario?.[0] ?? ''}${perfil?.apellido?.[0] ?? ''}`.toUpperCase();

  return (
    <SafeAreaView style={s.pantalla} edges={['top']}>
      <ScrollView
        contentContainerStyle={s.contenido}
        refreshControl={<RefreshControl refreshing={cargando} onRefresh={() => { recargar(); setVuelta((n) => n + 1); }} />}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={{ fontSize: 13, color: c.gris }}>{fechaLarga(dia)}</Text>
            <Text style={{ fontSize: 26, fontWeight: '800', color: c.tinta }}>Hola, {perfil?.nombre || perfil?.usuario}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cómo se usa la app"
            onPress={() => nav.navigate('Tutorial', { usuarioId: perfil?.id })}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.azulSuave, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icono nombre="ayuda" color={c.azul} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cerrar sesión"
            onPress={() => Alert.alert('Cerrar sesión', '¿Querés salir de tu usuario?', [{ text: 'Cancelar' }, { text: 'Salir', style: 'destructive', onPress: salir }])}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.azul, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ color: '#fff', fontWeight: '700' }}>{iniciales || '?'}</Text>
          </Pressable>
          </View>
        </View>

        {items.length > 0 && (
          <Pressable onPress={() => nav.navigate('PorSubir')} style={{ backgroundColor: c.grisOscuro, borderRadius: 12, padding: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Icono nombre={conSenal ? 'reloj' : 'sinSenal'} color="#fff" tamano={20} />
            <Text style={{ color: '#fff', flex: 1, fontSize: 14 }}>
              {conSenal ? (subiendo ? 'Subiendo' : 'Por subir') : 'Sin señal'}: {items.length} {items.length === 1 ? 'carga guardada' : 'cargas guardadas'} en el celu
            </Text>
          </Pressable>
        )}

        <View style={{ backgroundColor: c.oscuro, borderRadius: 18, padding: 18, gap: 14 }}>
          <Text style={{ color: '#C9CED6', fontSize: 13 }}>Entregados hoy</Text>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <Text style={{ color: '#fff', fontSize: 48, fontWeight: '800', lineHeight: 52 }}>{r.entregados}</Text>
            <Text style={{ color: '#C9CED6', fontSize: 14 }}>paquetes ·</Text>
            <Pressable onPress={() => nav.navigate('Pendientes')} accessibilityRole="link">
              <Text style={{ color: '#FFB58A', fontSize: 14, textDecorationLine: 'underline' }}>
                {pendientes === 0 ? 'no te falta ninguno' : `te ${pendientes === 1 ? 'falta' : 'faltan'} ${pendientes}`}
              </Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[
              ['Flex', r.flex + r.turbo, '#C9CED6'],
              ['Particular', r.particular, '#C9CED6'],
              ['Cortos', r.cortos, '#9DB8FF'],
              ['Largos', r.largos, '#FFB58A'],
              ...(r.zonas.caba ? [['CABA', r.zonas.caba, '#C9B8FF']] : []),
              ...(r.zonas.xl ? [['XL', r.zonas.xl, '#FF9C95']] : []),
            ].map(([t, v, col]) => (
              <View key={String(t)} style={{ flex: 1, backgroundColor: c.oscuro2, borderRadius: 10, padding: 8 }}>
                <Text style={{ color: String(col), fontSize: 11 }}>{t}</Text>
                <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700' }}>{v}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable accessibilityRole="button" onPress={() => nav.navigate('Escanear')} style={{ flex: 1, minHeight: 84, borderRadius: 16, backgroundColor: c.azul, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <Icono nombre="escanear" color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>Escanear uno</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => nav.navigate('Lote')} style={{ flex: 1, minHeight: 84, borderRadius: 16, backgroundColor: '#fff', borderWidth: 2, borderColor: c.azul, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <Icono nombre="galeria" color={c.azul} />
            <Text style={{ color: c.azul, fontWeight: '700', fontSize: 15 }}>Subir varias</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontWeight: '700', color: c.tinta }}>Últimas cargas</Text>
          <Pressable onPress={() => nav.navigate('Viajes')} accessibilityRole="link">
            <Text style={{ color: c.azul, fontWeight: '600' }}>Ver todas</Text>
          </Pressable>
        </View>
        <Tarjeta>
          {cargas.length === 0 ? (
            <Vacio texto="Todavía no anotaste paquetes hoy. Tocá Anotar, abajo." />
          ) : (
            cargas.slice(0, 5).map((carga) => (
              <Pressable
                key={carga.id}
                style={s.fila}
                disabled={Boolean(carga.local)}
                onPress={() => nav.navigate('EditarCarga', { carga })}
              >
                <View style={{ flex: 1 }}>
                  <Text style={s.filaTitulo} numberOfLines={1}>{carga.direccion || 'Sin dirección'}{carga.localidad ? `, ${carga.localidad}` : ''}</Text>
                  <Text style={s.filaSub}>
                    {ETIQUETA_TIPO[carga.tipo]} · {carga.partido || '—'} · {carga.local ? 'en el celu' : hora(carga.creado_en)}
                  </Text>
                </View>
                <PildoraDistancia d={carga.distancia} />
                <PildoraEstado e={carga.estado} />
              </Pressable>
            ))
          )}
        </Tarjeta>
      </ScrollView>
    </SafeAreaView>
  );
}
