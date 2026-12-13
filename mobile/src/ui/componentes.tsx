import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import type { Distancia, Estado } from '../shared';
import { ETIQUETA_ESTADO, ETIQUETA_ZONA } from '../shared';

export const c = {
  fondo: '#F4F5F7',
  tarjeta: '#FFFFFF',
  borde: '#E3E6EB',
  bordeSuave: '#EEF0F3',
  tinta: '#12161C',
  gris: '#5B6472',
  grisOscuro: '#3A4250',
  azul: '#1F4FD1',
  azulSuave: '#E6EDFF',
  naranja: '#B23A0A',
  naranjaSuave: '#FFEDE3',
  verde: '#157347',
  verdeSuave: '#E6F4EC',
  ambar: '#8A5300',
  ambarSuave: '#FFF4DC',
  rojo: '#B42318',
  rojoSuave: '#FDECEA',
  oscuro: '#12161C',
  oscuro2: '#232934',
};

export function Boton({
  texto,
  onPress,
  tipo = 'primario',
  cargando,
  deshabilitado,
  estilo,
}: {
  texto: string;
  onPress: () => void;
  tipo?: 'primario' | 'secundario' | 'peligro' | 'borde';
  cargando?: boolean;
  deshabilitado?: boolean;
  estilo?: ViewStyle;
}) {
  const colores = {
    primario: { bg: c.azul, fg: '#fff', borde: c.azul },
    secundario: { bg: '#fff', fg: c.tinta, borde: '#D5DAE1' },
    borde: { bg: '#fff', fg: c.azul, borde: c.azul },
    peligro: { bg: '#fff', fg: c.rojo, borde: '#F5C6C1' },
  }[tipo];
  const apagado = deshabilitado || cargando;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={apagado}
      style={({ pressed }) => [
        s.boton,
        { backgroundColor: colores.bg, borderColor: colores.borde, opacity: apagado ? 0.55 : pressed ? 0.85 : 1 },
        estilo,
      ]}
    >
      {cargando ? <ActivityIndicator color={colores.fg} /> : <Text style={[s.botonTexto, { color: colores.fg }]}>{texto}</Text>}
    </Pressable>
  );
}

export function Tarjeta({ children, estilo }: { children: ReactNode; estilo?: ViewStyle }) {
  return <View style={[s.tarjeta, estilo]}>{children}</View>;
}

export function Titulo({ children }: { children: ReactNode }) {
  return <Text style={s.titulo}>{children}</Text>;
}

export function Etiqueta({ children }: { children: ReactNode }) {
  return <Text style={s.etiqueta}>{children}</Text>;
}

export function Campo(props: TextInputProps & { etiqueta: string }) {
  const { etiqueta, style, ...resto } = props;
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.etiqueta}>{etiqueta}</Text>
      <TextInput placeholderTextColor="#8A93A0" style={[s.campo, style]} accessibilityLabel={etiqueta} {...resto} />
    </View>
  );
}

/** Botones de opción: elegís una. */
export function Opciones<T extends string>({
  valor,
  opciones,
  onChange,
}: {
  valor: T;
  opciones: { valor: T; texto: string; color?: string; fondo?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {opciones.map((o) => {
        const activo = o.valor === valor;
        const color = o.color ?? c.azul;
        return (
          <Pressable
            key={o.valor}
            accessibilityRole="radio"
            accessibilityState={{ selected: activo }}
            onPress={() => onChange(o.valor)}
            style={[
              s.opcion,
              activo
                ? { borderWidth: 2, borderColor: color, backgroundColor: o.fondo ?? c.azulSuave }
                : { borderWidth: 1, borderColor: '#D5DAE1', backgroundColor: '#fff' },
            ]}
          >
            <Text style={{ color: activo ? color : o.color ?? c.tinta, fontWeight: activo ? '700' : '400', fontSize: 14 }}>{o.texto}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Pildora({ texto, color, fondo }: { texto: string; color: string; fondo: string }) {
  return (
    <View style={{ backgroundColor: fondo, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
      <Text style={{ color, fontSize: 11, fontWeight: '700' }}>{texto}</Text>
    </View>
  );
}

/** Colores de cada zona (CABA, Corto, Largo, XL). */
export const COLOR_ZONA: Record<Distancia, { color: string; fondo: string }> = {
  caba: { color: '#5B34C7', fondo: '#F1ECFF' },
  corto: { color: c.azul, fondo: c.azulSuave },
  largo: { color: c.naranja, fondo: c.naranjaSuave },
  xl: { color: c.rojo, fondo: c.rojoSuave },
};

export function PildoraDistancia({ d }: { d: Distancia }) {
  const z = COLOR_ZONA[d] ?? COLOR_ZONA.corto;
  return <Pildora texto={ETIQUETA_ZONA[d] ?? d} color={z.color} fondo={z.fondo} />;
}

export function PildoraEstado({ e }: { e: Estado }) {
  const m: Record<Estado, [string, string]> = {
    entregado: [c.verde, c.verdeSuave],
    ausente: [c.ambar, c.ambarSuave],
    pendiente: [c.ambar, c.ambarSuave],
    rechazado: [c.rojo, c.rojoSuave],
    devuelto: [c.grisOscuro, c.bordeSuave],
  };
  return <Pildora texto={ETIQUETA_ESTADO[e]} color={m[e][0]} fondo={m[e][1]} />;
}

export function Cargando() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fondo }}>
      <ActivityIndicator size="large" color={c.azul} />
    </View>
  );
}

export function Vacio({ texto }: { texto: string }) {
  return <Text style={{ color: c.gris, textAlign: 'center', paddingVertical: 24, fontSize: 14 }}>{texto}</Text>;
}

export function Numero({ etiqueta, valor, color }: { etiqueta: string; valor: number | string; color?: string }) {
  return (
    <View style={s.numero}>
      <Text style={{ fontSize: 11, color: color ?? c.gris }}>{etiqueta}</Text>
      <Text style={{ fontSize: 20, fontWeight: '700', color: c.tinta }}>{valor}</Text>
    </View>
  );
}

export const s = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: c.fondo },
  contenido: { padding: 20, gap: 14, paddingBottom: 40 },
  boton: { minHeight: 52, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  botonTexto: { fontSize: 16, fontWeight: '700' },
  tarjeta: { backgroundColor: c.tarjeta, borderWidth: 1, borderColor: c.borde, borderRadius: 14 },
  titulo: { fontSize: 26, fontWeight: '800', color: c.tinta },
  etiqueta: { fontSize: 13, fontWeight: '700', color: c.tinta },
  campo: { borderWidth: 1, borderColor: '#D5DAE1', borderRadius: 10, paddingHorizontal: 12, minHeight: 46, fontSize: 15, color: c.tinta, backgroundColor: '#fff' },
  opcion: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  numero: { flex: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: c.borde, borderRadius: 12, padding: 10 },
  fila: { paddingVertical: 11, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: c.bordeSuave },
  filaTitulo: { fontSize: 14, fontWeight: '700', color: c.tinta },
  filaSub: { fontSize: 12, color: c.gris, marginTop: 2 },
});
