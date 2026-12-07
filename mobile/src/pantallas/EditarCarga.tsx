import { useEffect, useState } from 'react';
import { useHeaderHeight } from '@react-navigation/elements';
import { Alert, Image, Text, View } from 'react-native';
import { actualizarCarga, borrarCarga, traerLocalidades } from '../lib/datos';
import { mensajeError, supabase } from '../lib/supabase';
import type { PropsDe } from '../navegacion';
import { fechaLarga, hoy, sumarDias, type Localidad } from '../shared';
import { CamposCarga, type ValoresCarga } from '../ui/CamposCarga';
import { Boton, Etiqueta, c } from '../ui/componentes';
import { ConTeclado } from '../ui/Teclado';

export function EditarCarga({ route, navigation }: PropsDe<'EditarCarga'>) {
  const carga = route.params.carga;
  const encabezado = useHeaderHeight();
  const [zonas, setZonas] = useState<Localidad[]>([]);
  const [foto, setFoto] = useState<string | null>(null);
  const [fechaRetiro, setFechaRetiro] = useState(carga.fecha_retiro);
  const [guardando, setGuardando] = useState(false);
  const [v, setV] = useState<ValoresCarga>({
    direccion: carga.direccion,
    localidad: carga.localidad,
    partido: carga.partido,
    tipo: carga.tipo,
    distancia: carga.distancia,
    distancia_cambiada: carga.distancia_cambiada,
    estado: carga.estado,
    nota: carga.nota,
  });

  useEffect(() => {
    traerLocalidades().then(setZonas);
    if (carga.foto_path) {
      supabase.storage
        .from('etiquetas')
        .createSignedUrl(carga.foto_path, 600)
        .then(({ data }) => setFoto(data?.signedUrl ?? null));
    }
  }, [carga.foto_path]);

  async function guardar() {
    setGuardando(true);
    try {
      const entregadoAhora = v.estado === 'entregado' && carga.estado !== 'entregado';
      await actualizarCarga(carga.id, {
        ...v,
        fecha_retiro: fechaRetiro,
        fecha_entrega: v.estado === 'entregado' ? carga.fecha_entrega ?? (entregadoAhora ? hoy() : fechaRetiro) : null,
      });
      navigation.goBack();
    } catch (e) {
      Alert.alert('No se pudo guardar', mensajeError(e));
    } finally {
      setGuardando(false);
    }
  }

  function borrar() {
    Alert.alert('Borrar carga', 'Se borra este paquete de tus viajes. No se puede deshacer.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar',
        style: 'destructive',
        onPress: async () => {
          try {
            await borrarCarga(carga);
            navigation.goBack();
          } catch (e) {
            Alert.alert('No se pudo borrar', mensajeError(e));
          }
        },
      },
    ]);
  }

  return (
    <ConTeclado encabezado={encabezado}>
      {foto && <Image source={{ uri: foto }} style={{ width: '100%', height: 220, borderRadius: 12, backgroundColor: '#DDE2E9' }} resizeMode="contain" accessibilityLabel="Foto de la etiqueta" />}
      {carga.codigo ? <Text style={{ color: c.gris }}>Código {carga.codigo}</Text> : null}
      <View style={{ gap: 6 }}>
        <Etiqueta>Fecha de retiro (cuenta para esa semana)</Etiqueta>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Boton texto="−1 día" tipo="secundario" onPress={() => setFechaRetiro(sumarDias(fechaRetiro, -1))} estilo={{ minHeight: 40, flex: 1 }} />
          <Text style={{ flex: 2, textAlign: 'center', fontWeight: '700' }}>{fechaLarga(fechaRetiro)}</Text>
          <Boton texto="+1 día" tipo="secundario" onPress={() => setFechaRetiro(sumarDias(fechaRetiro, 1))} estilo={{ minHeight: 40, flex: 1 }} />
        </View>
      </View>
      <CamposCarga v={v} set={(cambios) => setV((a) => ({ ...a, ...cambios }))} zonas={zonas} />
      <Boton texto="Guardar cambios" onPress={guardar} cargando={guardando} />
      <Boton texto="Borrar carga" tipo="peligro" onPress={borrar} />
    </ConTeclado>
  );
}
