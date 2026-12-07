import { Pressable, Text, View } from 'react-native';
import { moverPeriodo, textoPeriodo, type Periodo } from '../shared';
import { c } from './componentes';
import { Icono } from './Icono';

export function SelectorPeriodo({
  periodo,
  fecha,
  onPeriodo,
  onFecha,
  periodos = ['dia', 'semana', 'mes'],
}: {
  periodo: Periodo;
  fecha: string;
  onPeriodo?: (p: Periodo) => void;
  onFecha: (f: string) => void;
  periodos?: Periodo[];
}) {
  const nombres: Record<Periodo, string> = { dia: 'Día', semana: 'Semana', mes: 'Mes' };
  return (
    <View style={{ gap: 8 }}>
      {onPeriodo && periodos.length > 1 && (
        <View style={{ flexDirection: 'row', backgroundColor: '#E3E6EB', borderRadius: 12, padding: 4, gap: 4 }}>
          {periodos.map((p) => (
            <Pressable
              key={p}
              accessibilityRole="tab"
              accessibilityState={{ selected: p === periodo }}
              onPress={() => onPeriodo(p)}
              style={{ flex: 1, minHeight: 40, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: p === periodo ? '#fff' : 'transparent' }}
            >
              <Text style={{ fontSize: 14, fontWeight: p === periodo ? '700' : '400', color: p === periodo ? c.tinta : c.grisOscuro }}>{nombres[p]}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable accessibilityLabel="Anterior" onPress={() => onFecha(moverPeriodo(periodo, fecha, -1))} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Icono nombre="volver" />
        </Pressable>
        <Text style={{ fontWeight: '700', color: c.tinta }}>{textoPeriodo(periodo, fecha)}</Text>
        <Pressable
          accessibilityLabel="Siguiente"
          onPress={() => onFecha(moverPeriodo(periodo, fecha, 1))}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', transform: [{ scaleX: -1 }] }}
        >
          <Icono nombre="volver" />
        </Pressable>
      </View>
    </View>
  );
}
