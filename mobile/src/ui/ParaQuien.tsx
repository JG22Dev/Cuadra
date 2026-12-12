// Solo para el admin: elegir para qué repartidor son los paquetes que está cargando.
// Así el admin puede sacarle foto a las etiquetas y asignárselas a cada uno.
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSesion } from '../lib/sesion';
import { supabase } from '../lib/supabase';
import type { Perfil } from '../shared';
import { c } from './componentes';

/** Último repartidor elegido: se recuerda mientras la app está abierta, para escanear varios seguidos. */
let ultimoDestino: string | null = null;
export const destinoInicial = (miId: string) => ultimoDestino ?? miId;

export function useEquipo(): Perfil[] {
  const { perfil } = useSesion();
  const [equipo, setEquipo] = useState<Perfil[]>([]);
  useEffect(() => {
    if (perfil?.rol !== 'admin') return;
    supabase
      .from('perfiles')
      .select('*')
      .eq('activo', true)
      .order('nombre')
      .then(({ data }) => setEquipo((data as Perfil[]) ?? []));
  }, [perfil?.id, perfil?.rol]);
  return equipo;
}

export const nombreCorto = (p: Perfil) => p.nombre || p.usuario;

/** Fila de botones "¿Para quién?". Si el que usa la app no es admin, no muestra nada. */
export function ParaQuien({ valor, onChange }: { valor: string; onChange: (id: string) => void }) {
  const { perfil } = useSesion();
  const equipo = useEquipo();
  if (perfil?.rol !== 'admin' || equipo.length === 0) return null;
  const elegido = equipo.find((p) => p.id === valor);
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 13, fontWeight: '700', color: c.gris }}>¿PARA QUIÉN SON?</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {equipo.map((p) => {
          const activo = p.id === valor;
          return (
            <Pressable
              key={p.id}
              onPress={() => {
                ultimoDestino = p.id;
                onChange(p.id);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: activo }}
              style={{
                minHeight: 40,
                paddingHorizontal: 14,
                borderRadius: 20,
                justifyContent: 'center',
                backgroundColor: activo ? c.azul : '#fff',
                borderWidth: 1,
                borderColor: activo ? c.azul : c.borde,
              }}
            >
              <Text style={{ color: activo ? '#fff' : c.tinta, fontWeight: '600' }}>{p.id === perfil.id ? 'Yo' : nombreCorto(p)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {elegido && elegido.id !== perfil.id && (
        <Text style={{ fontSize: 12, color: c.naranja }}>
          Se le asignan a {nombreCorto(elegido)} como pendientes: le aparecen en «Me faltan entregar».
        </Text>
      )}
    </View>
  );
}
