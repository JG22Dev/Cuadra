import AsyncStorage from '@react-native-async-storage/async-storage';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PropsDe } from '../navegacion';
import { Boton, c } from '../ui/componentes';
import { Icono, type NombreIcono } from '../ui/Icono';

/** Se guarda por usuario para mostrar el tutorial solo la primera vez. */
export const claveTutorial = (usuarioId: string) => `cuadra.tutorial.visto.${usuarioId}`;

export async function tutorialVisto(usuarioId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(claveTutorial(usuarioId))) === '1';
  } catch {
    return true; // si falla, no molestamos
  }
}

interface Paso {
  icono: NombreIcono;
  titulo: string;
  texto: string;
  /** Lo que tiene que tocar, tal cual lo ve en la app. */
  toca?: string[];
  consejo?: string;
}

const PASOS: Paso[] = [
  {
    icono: 'camion',
    titulo: '¡Bienvenido a Cuadra!',
    texto:
      'Cuadra sirve para anotar cada paquete que repartís. Así sabés cuántos entregaste, cuántos te faltan y cuánta plata llevás ganada en la semana.',
    consejo: 'Son pocos pasos. Lo podés volver a ver cuando quieras tocando el botón de ayuda (?) en la pantalla Hoy.',
  },
  {
    icono: 'inicio',
    titulo: 'Los 4 botones de abajo',
    texto:
      'Hoy: lo que hiciste en el día.\nAnotar: para anotar un paquete.\nViajes: todo lo que entregaste otros días.\nPlata: cuánto vas a cobrar.',
  },
  {
    icono: 'escanear',
    titulo: 'Entregaste un paquete: anotalo',
    texto: 'Tocá Anotar y después "Sacar foto a la etiqueta". Apuntá la cámara al código cuadrado (QR) de la etiqueta y la app lee la dirección sola.',
    toca: ['Anotar', 'Sacar foto a la etiqueta'],
    consejo: 'Revisá que la dirección esté bien y tocá Guardar. Listo.',
  },
  {
    icono: 'check',
    titulo: '¿Qué pasó con el paquete?',
    texto:
      'Antes de guardar elegís:\n• Entregado: lo recibió alguien.\n• Ausente: no había nadie.\n• Rechazado: no lo quisieron recibir.',
    consejo: 'Si quedó ausente, después lo encontrás en "Me faltan entregar" para volver a intentarlo.',
  },
  {
    icono: 'galeria',
    titulo: '¿Muchos paquetes? Anotalos todos juntos',
    texto:
      'Durante el día sacale una foto con la cámara del celu a cada etiqueta. Al final tocá Anotar y "Elegir fotos que ya saqué": marcás todas y la app las lee de una.',
    toca: ['Anotar', 'Elegir fotos que ya saqué'],
    consejo: 'Una etiqueta por foto, de cerca, derecha y con luz.',
  },
  {
    icono: 'reloj',
    titulo: 'Los paquetes que te asignaron',
    texto:
      'Si tu encargado te asignó envíos, los ves en Anotar → "Me faltan entregar". Cuando le sacás foto a esa etiqueta, la app lo marca como entregado solo.',
    toca: ['Anotar', 'Me faltan entregar'],
  },
  {
    icono: 'lapiz',
    titulo: 'Corto y largo',
    texto:
      'La app sabe si el viaje es corto o largo según la localidad. Si se equivoca, tocá el paquete y cambialo. Si la etiqueta está rota, usá "Escribir la dirección".',
  },
  {
    icono: 'sinSenal',
    titulo: '¿Sin señal? No pasa nada',
    texto:
      'Podés anotar igual. Los paquetes quedan guardados en el celular y se suben solos cuando vuelve la señal. Arriba en Hoy te avisa cuántos faltan subir.',
  },
  {
    icono: 'plata',
    titulo: 'Tu plata',
    texto:
      'En Plata ponés una sola vez cuánto te pagan por viaje corto, largo y sábado. Ahí ves cuánto cobrás la semana. En "Extras" anotás colectas, horas en depósito o viajes especiales: quién te los paga y si ya los cobraste.',
    toca: ['Plata'],
    consejo: '¡Eso es todo! Ya podés empezar.',
  },
];

export function Tutorial({ navigation, route }: PropsDe<'Tutorial'>) {
  const [i, setI] = useState(0);
  const insets = useSafeAreaInsets();
  const paso = PASOS[i];
  const ultimo = i === PASOS.length - 1;

  async function terminar() {
    const usuarioId = route.params?.usuarioId;
    if (usuarioId) await AsyncStorage.setItem(claveTutorial(usuarioId), '1').catch(() => undefined);
    navigation.goBack();
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.fondo }} edges={['top', 'left', 'right']}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8 }}>
        <Text style={{ fontSize: 14, color: c.gris, fontWeight: '600' }}>
          Paso {i + 1} de {PASOS.length}
        </Text>
        {!ultimo && (
          <Pressable accessibilityRole="button" onPress={terminar} hitSlop={12} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ color: c.azul, fontWeight: '600', fontSize: 15 }}>Saltar</Text>
          </Pressable>
        )}
      </View>

      <ScrollView contentContainerStyle={{ padding: 24, gap: 18, flexGrow: 1 }}>
        <View style={{ alignItems: 'center', marginTop: 12 }}>
          <View style={{ width: 96, height: 96, borderRadius: 30, backgroundColor: c.azulSuave, alignItems: 'center', justifyContent: 'center' }}>
            <Icono nombre={paso.icono} color={c.azul} tamano={46} />
          </View>
        </View>
        <Text style={{ fontSize: 24, fontWeight: '800', color: c.tinta, textAlign: 'center' }}>{paso.titulo}</Text>
        <Text style={{ fontSize: 17, lineHeight: 25, color: c.grisOscuro }}>{paso.texto}</Text>

        {paso.toca && (
          <View style={{ backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: c.borde, padding: 14, gap: 8 }}>
            <Text style={{ fontSize: 13, color: c.gris, fontWeight: '600' }}>TOCÁ</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              {paso.toca.map((t, n) => (
                <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {n > 0 && <Text style={{ fontSize: 18, color: c.gris }}>→</Text>}
                  <View style={{ backgroundColor: c.azul, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
                    <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{t}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}

        {paso.consejo && (
          <View style={{ backgroundColor: c.ambarSuave, borderRadius: 14, padding: 14 }}>
            <Text style={{ fontSize: 15, lineHeight: 22, color: c.tinta }}>💡 {paso.consejo}</Text>
          </View>
        )}
      </ScrollView>

      <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 + insets.bottom, gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }} accessibilityElementsHidden>
          {PASOS.map((_, n) => (
            <View key={n} style={{ width: n === i ? 20 : 8, height: 8, borderRadius: 4, backgroundColor: n === i ? c.azul : '#C9CED6' }} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {i > 0 && (
            <View style={{ flex: 1 }}>
              <Boton texto="Atrás" tipo="secundario" onPress={() => setI(i - 1)} />
            </View>
          )}
          <View style={{ flex: 2 }}>
            <Boton texto={ultimo ? 'Empezar' : 'Siguiente'} onPress={() => (ultimo ? terminar() : setI(i + 1))} />
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}
