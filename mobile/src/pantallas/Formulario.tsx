import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';
import { useHeaderHeight } from '@react-navigation/elements';
import { Alert, Image, Text, View } from 'react-native';
import { agregarACola, guardarFotoLocal } from '../lib/cola';
import { actualizarCarga, traerLocalidades } from '../lib/datos';
import { mensajeError } from '../lib/supabase';
import { confirmarSiRepetido } from '../lib/repetidos';
import { useSesion } from '../lib/sesion';
import type { PropsDe } from '../navegacion';
import { hoy, type Localidad } from '../shared';
import { CamposCarga, type ValoresCarga } from '../ui/CamposCarga';
import { Boton, c } from '../ui/componentes';
import { ConTeclado } from '../ui/Teclado';

export function Formulario({ route, navigation }: PropsDe<'Formulario'>) {
  const lectura = route.params?.lectura;
  const { perfil } = useSesion();
  const encabezado = useHeaderHeight();
  const [zonas, setZonas] = useState<Localidad[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [v, setV] = useState<ValoresCarga>({
    direccion: lectura?.direccion ?? '',
    localidad: lectura?.localidad ?? '',
    partido: lectura?.partido ?? '',
    tipo: lectura?.tipo ?? 'flex',
    distancia: lectura?.distancia ?? 'corto',
    distancia_cambiada: false,
    estado: 'entregado',
    nota: '',
  });

  useEffect(() => {
    traerLocalidades().then(setZonas);
  }, []);

  async function guardar() {
    if (!perfil) return;
    setGuardando(true);
    try {
      const fecha = hoy();
      const decision = await confirmarSiRepetido(perfil.id, { codigo: lectura?.codigo ?? null, direccion: v.direccion, fecha_retiro: fecha });
      if (decision.tipo === 'descartar') {
        navigation.goBack();
        return;
      }
      if (decision.tipo === 'actualizar') {
        // Es un envío que te asignaron: se marca ese, no se crea otro.
        const c = decision.carga;
        try {
          await actualizarCarga(c.id, {
            estado: v.estado,
            fecha_entrega: v.estado === 'entregado' ? fecha : null,
            intentos: c.estado === 'pendiente' ? c.intentos : c.intentos + 1,
            nota: v.nota || c.nota,
          });
          Alert.alert('Listo', v.estado === 'entregado' ? 'Envío asignado marcado como entregado ✓' : 'Envío asignado actualizado');
          navigation.goBack();
        } catch (e) {
          Alert.alert('No se pudo guardar', `${mensajeError(e)}. Si estás sin señal, probá de nuevo cuando vuelva, o marcalo desde Pendientes.`);
        }
        return;
      }
      const client_id = randomUUID();
      const foto_local = lectura?.fotoUri ? await guardarFotoLocal(lectura.fotoUri, client_id) : null;
      await agregarACola([
        {
          client_id,
          repartidor_id: perfil.id,
          codigo: lectura?.codigo ?? null,
          ...v,
          fecha_retiro: fecha,
          fecha_entrega: v.estado === 'entregado' ? fecha : null,
          foto_local,
          creado_en: new Date().toISOString(),
        },
      ]);
      navigation.goBack(); // vuelve a la cámara (o a donde estaba) para cargar el siguiente
    } finally {
      setGuardando(false);
    }
  }

  return (
    <ConTeclado encabezado={encabezado}>
        {lectura && (
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: c.oscuro, borderRadius: 14, padding: 10 }}>
            <Image source={{ uri: lectura.fotoUri }} style={{ width: 64, height: 64, borderRadius: 8 }} accessibilityLabel="Foto de la etiqueta" />
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#fff', fontWeight: '700' }}>{lectura.revisar ? 'Revisá los datos' : 'Etiqueta leída ✓'}</Text>
              <Text style={{ color: '#C9CED6', fontSize: 12 }}>
                {lectura.codigo ? `Código ${lectura.codigo}` : 'Sin QR'}
                {lectura.motivo ? ` · ${lectura.motivo}` : ''}
              </Text>
            </View>
          </View>
        )}
        <CamposCarga v={v} set={(cambios) => setV((a) => ({ ...a, ...cambios }))} zonas={zonas} />
        <Boton texto="Guardar" onPress={guardar} cargando={guardando} deshabilitado={!v.direccion.trim()} />
        <Text style={{ fontSize: 12, color: c.gris, textAlign: 'center' }}>Se guarda con fecha, hora y tu usuario. Sin señal, se sube después.</Text>
    </ConTeclado>
  );
}
