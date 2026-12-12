import { useSesion } from '../lib/sesion';
import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { normalizar, sugerirDistancia, type Distancia, type Estado, type Localidad, type Tipo } from '../shared';
import { Campo, Etiqueta, Opciones, c } from './componentes';

export interface ValoresCarga {
  direccion: string;
  localidad: string;
  partido: string;
  tipo: Tipo;
  distancia: Distancia;
  distancia_cambiada: boolean;
  estado: Estado;
  nota: string;
}

/** Los campos de un paquete. Se usa al cargar, al editar y al revisar varias fotos. */
export function CamposCarga({
  v,
  set,
  zonas,
  conEstado = true,
}: {
  v: ValoresCarga;
  set: (cambios: Partial<ValoresCarga>) => void;
  zonas: Localidad[];
  conEstado?: boolean;
}) {
  const { perfil } = useSesion();
  const sugeridas = useMemo(() => {
    const t = normalizar(v.localidad);
    if (t.length < 2) return [];
    const exacta = zonas.some((z) => normalizar(z.nombre) === t);
    if (exacta) return [];
    return zonas.filter((z) => normalizar(z.nombre).includes(t) || normalizar(z.partido).includes(t)).slice(0, 6);
  }, [v.localidad, zonas]);

  const sugerida = sugerirDistancia(v.localidad, v.partido, zonas);

  function elegirLocalidad(z: Localidad) {
    set({ localidad: z.nombre, partido: z.partido, ...(v.distancia_cambiada ? {} : { distancia: z.distancia }) });
  }

  return (
    <View style={{ gap: 14 }}>
      <Campo etiqueta="Dirección" value={v.direccion} onChangeText={(direccion) => set({ direccion })} placeholder="Calle y número" />

      <View style={{ gap: 6 }}>
        <Campo
          etiqueta="Localidad"
          value={v.localidad}
          onChangeText={(localidad) => set({ localidad, partido: '' })}
          placeholder="Ej: Wilde, Bernal, Banfield"
        />
        {sugeridas.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {sugeridas.map((z) => (
              <Pressable
                key={z.id}
                onPress={() => elegirLocalidad(z)}
                style={{ paddingHorizontal: 10, minHeight: 36, justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderColor: '#D5DAE1', backgroundColor: '#fff' }}
              >
                <Text style={{ fontSize: 13 }}>
                  {z.nombre} <Text style={{ color: c.gris }}>· {z.partido}</Text>
                </Text>
              </Pressable>
            ))}
          </View>
        )}
        {v.partido ? <Text style={{ fontSize: 13, color: c.grisOscuro }}>Partido de {v.partido}</Text> : null}
      </View>

      <View style={{ gap: 6 }}>
        <Etiqueta>Tipo de envío</Etiqueta>
        <Opciones<Tipo>
          valor={v.tipo}
          onChange={(tipo) => set({ tipo })}
          opciones={[
            { valor: 'flex', texto: 'Flex' },
            { valor: 'turbo', texto: 'Turbo' },
            { valor: 'particular', texto: 'Particular' },
            // XL por ahora lo marca solo el admin
            ...(perfil?.rol === 'admin' || v.tipo === 'xl' ? [{ valor: 'xl' as Tipo, texto: 'XL' }] : []),
          ]}
        />
      </View>

      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Etiqueta>Distancia</Etiqueta>
          {v.partido ? <Text style={{ fontSize: 11, color: c.gris }}>Sugerido: {sugerida}</Text> : null}
        </View>
        <Opciones<Distancia>
          valor={v.distancia}
          onChange={(distancia) => set({ distancia, distancia_cambiada: distancia !== sugerida })}
          opciones={[
            { valor: 'corto', texto: 'Corto' },
            { valor: 'largo', texto: 'Largo', color: c.naranja, fondo: c.naranjaSuave },
          ]}
        />
      </View>

      {conEstado && (
        <View style={{ gap: 6 }}>
          <Etiqueta>Estado</Etiqueta>
          <Opciones<Estado>
            valor={v.estado}
            onChange={(estado) => set({ estado })}
            opciones={[
              { valor: 'entregado', texto: 'Entregado', color: c.verde, fondo: c.verdeSuave },
              { valor: 'ausente', texto: 'Ausente', color: c.ambar, fondo: c.ambarSuave },
              { valor: 'rechazado', texto: 'Rechazado', color: c.rojo, fondo: c.rojoSuave },
            ]}
          />
        </View>
      )}

      <Campo etiqueta="Nota (opcional)" value={v.nota} onChangeText={(nota) => set({ nota })} placeholder="Ej: lo recibió el vecino del 2° B" />
    </View>
  );
}
