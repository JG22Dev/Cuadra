import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';
import { useHeaderHeight } from '@react-navigation/elements';
import { Alert, Image, Text, View } from 'react-native';
import { agregarACola, guardarFotoLocal } from '../lib/cola';
import { actualizarCarga, traerLocalidades } from '../lib/datos';
import { fotosYaCargadas, recordarFotos } from '../lib/huella';
import { ParaQuien, datosDeDestino, destinoInicial, nombreCorto, useEquipo } from '../ui/ParaQuien';
import { aplicarCotejo, cargasPorCodigos, diferenciasCon, preguntarCotejo } from '../lib/cotejo';
import { mensajeError, supabase } from '../lib/supabase';
import { confirmarSiRepetido } from '../lib/repetidos';
import { useSesion } from '../lib/sesion';
import type { PropsDe } from '../navegacion';
import { fechaCorta, hoy, type Localidad } from '../shared';
import { CamposCarga, type ValoresCarga } from '../ui/CamposCarga';
import { Boton, c } from '../ui/componentes';
import { ConTeclado } from '../ui/Teclado';

export function Formulario({ route, navigation }: PropsDe<'Formulario'>) {
  const lectura = route.params?.lectura;
  const { perfil } = useSesion();
  const equipo = useEquipo();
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

  const [aviso, setAviso] = useState('');
  // Admin: para quién es el paquete (por defecto, para él mismo).
  const [destino, setDestino] = useState(() => (perfil ? destinoInicial(perfil.id) : ''));
  const { paraOtro, sinAsignar, repartidor_id: idDestino } = datosDeDestino(destino, perfil?.id ?? '');

  useEffect(() => {
    traerLocalidades().then(setZonas);
  }, []);

  // Si la foto es solo del QR (sin dirección), buscamos el envío por código:
  // si te lo asignaron, la dirección y la zona salen de ahí.
  useEffect(() => {
    if (!lectura?.codigo || lectura.direccion.trim()) return;
    supabase
      .from('cargas')
      .select('direccion, localidad, partido, distancia')
      .eq('codigo', lectura.codigo)
      .limit(1)
      .then(({ data }) => {
        const c = data?.[0];
        if (c?.direccion) {
          setV((a) => ({ ...a, direccion: c.direccion, localidad: c.localidad, partido: c.partido, distancia: c.distancia }));
          setAviso('Dirección tomada del envío asignado ✓');
        } else {
          setAviso('Solo se leyó el QR. Fijate si es corto o largo; la dirección la completa tu encargado.');
        }
      });
  }, [lectura]);

  async function guardar() {
    if (!perfil) return;
    setGuardando(true);
    try {
      const fecha = hoy();
      // ¿Es la misma foto que ya se cargó antes?
      if (lectura?.huella) {
        const vieja = (await fotosYaCargadas(perfil.id, [lectura.huella])).get(lectura.huella);
        if (vieja) {
          const seguir = await new Promise<boolean>((ok) =>
            Alert.alert(
              'Esta foto ya la cargaste',
              `El ${fechaCorta(vieja.fecha.slice(0, 10))}${vieja.direccion ? `, ${vieja.direccion}` : ''}.`,
              [
                { text: 'Descartar', style: 'cancel', onPress: () => ok(false) },
                { text: 'Guardar igual', onPress: () => ok(true) },
              ],
              { cancelable: false },
            ),
          );
          if (!seguir) {
            navigation.goBack();
            return;
          }
        }
      }
      // (Admin) Si ya lo cargó un repartidor, no se duplica: se compara y decidís.
      if (perfil.rol === 'admin' && lectura?.codigo) {
        let existente;
        try {
          existente = (await cargasPorCodigos([lectura.codigo])).get(lectura.codigo);
        } catch {
          // sin señal: sigue como siempre
        }
        if (existente && existente.repartidor_id !== perfil.id) {
          const p = equipo.find((x) => x.id === existente.repartidor_id);
          const nombre = p ? nombreCorto(p) : 'otro repartidor';
          const elegida = await preguntarCotejo(nombre, diferenciasCon(existente, v));
          if (elegida === 'cancelar') return;
          try {
            await aplicarCotejo(existente, v, elegida, perfil.id);
            Alert.alert('Listo', elegida === 'corregir' ? 'Corregido con tu foto ✓' : 'Aprobado ✓');
            navigation.goBack();
          } catch (e) {
            Alert.alert('No se pudo guardar', mensajeError(e));
          }
          return;
        }
      }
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
          repartidor_id: idDestino,
          ...(sinAsignar ? { por_asignar: true } : {}),
          codigo: lectura?.codigo ?? null,
          ...v,
          // Si el admin se lo asigna a otro, queda pendiente para que lo entregue ese repartidor.
          estado: paraOtro ? 'pendiente' : v.estado,
          fecha_retiro: fecha,
          fecha_entrega: !paraOtro && v.estado === 'entregado' ? fecha : null,
          foto_local,
          foto_hash: lectura?.huella ?? null,
          creado_en: new Date().toISOString(),
        },
      ]);
      await recordarFotos([{ hash: lectura?.huella, direccion: v.direccion }]);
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
              {aviso ? <Text style={{ color: '#FFD58A', fontSize: 12, marginTop: 2 }}>{aviso}</Text> : null}
            </View>
          </View>
        )}
        <ParaQuien valor={destino} onChange={setDestino} />
        <CamposCarga v={v} set={(cambios) => setV((a) => ({ ...a, ...cambios }))} zonas={zonas} conEstado={!paraOtro} />
        <Boton texto="Guardar" onPress={guardar} cargando={guardando} deshabilitado={!v.direccion.trim() && !lectura?.codigo} />
        <Text style={{ fontSize: 12, color: c.gris, textAlign: 'center' }}>Se guarda con fecha, hora y tu usuario. Sin señal, se sube después.</Text>
    </ConTeclado>
  );
}
