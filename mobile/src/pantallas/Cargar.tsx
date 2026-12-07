import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSesion } from '../lib/sesion';
import type { Rutas } from '../navegacion';
import { Titulo, c, s } from '../ui/componentes';
import { Icono, type NombreIcono } from '../ui/Icono';

function Opcion({ icono, titulo, texto, onPress, recomendado }: { icono: NombreIcono; titulo: string; texto: string; onPress: () => void; recomendado?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [{ backgroundColor: '#fff', borderWidth: recomendado ? 2 : 1, borderColor: recomendado ? c.azul : c.borde, borderRadius: 16, padding: 18, flexDirection: 'row', gap: 14, alignItems: 'center', opacity: pressed ? 0.85 : 1 }]}>
      <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: c.azulSuave, alignItems: 'center', justifyContent: 'center' }}>
        <Icono nombre={icono} color={c.azul} />
      </View>
      <View style={{ flex: 1 }}>
        {recomendado && <Text style={{ fontSize: 11, fontWeight: '800', color: c.azul, marginBottom: 2 }}>RECOMENDADO</Text>}
        <Text style={{ fontSize: 17, fontWeight: '700', color: c.tinta }}>{titulo}</Text>
        <Text style={{ fontSize: 14, color: c.gris, marginTop: 2 }}>{texto}</Text>
      </View>
    </Pressable>
  );
}

export function Cargar() {
  const nav = useNavigation<NavigationProp<Rutas>>();
  const { perfil } = useSesion();
  return (
    <SafeAreaView style={s.pantalla} edges={['top']}>
      <ScrollView contentContainerStyle={s.contenido}>
        <Titulo>Anotar un paquete</Titulo>
        <Text style={{ fontSize: 15, color: c.grisOscuro, marginTop: -4 }}>
          Cada vez que entregás un paquete (o no pudiste entregarlo), anotalo acá. Elegí cómo:
        </Text>
        <Opcion
          icono="escanear"
          titulo="Sacar foto a la etiqueta"
          texto="Lo más fácil. Apuntás la cámara al código de la etiqueta y se completa solo."
          recomendado
          onPress={() => nav.navigate('Escanear')}
        />
        <Opcion
          icono="galeria"
          titulo="Elegir fotos que ya saqué"
          texto="Si sacaste fotos de varias etiquetas, las elegís todas juntas de la galería."
          onPress={() => nav.navigate('Lote')}
        />
        <Opcion
          icono="lapiz"
          titulo="Escribir la dirección"
          texto="Si la etiqueta está rota o no tenés foto."
          onPress={() => nav.navigate('Formulario', {})}
        />
        <Text style={{ fontSize: 13, fontWeight: '700', color: c.gris, marginTop: 8 }}>TAMBIÉN</Text>
        <Opcion
          icono="reloj"
          titulo="Me faltan entregar"
          texto="Los que te asignaron y los que quedaron ausentes para volver a intentar."
          onPress={() => nav.navigate('Pendientes')}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => nav.navigate('Tutorial', { usuarioId: perfil?.id })}
          style={{ minHeight: 48, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icono nombre="ayuda" color={c.azul} tamano={20} />
          <Text style={{ color: c.azul, fontWeight: '600', fontSize: 15 }}>¿No sabés cómo? Mirá el tutorial</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
