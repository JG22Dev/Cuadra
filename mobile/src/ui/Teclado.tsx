import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { s } from './componentes';

/**
 * Pantalla con campos de texto: cuando aparece el teclado, el contenido se corre para arriba
 * y se puede seguir scrolleando, así el campo donde escribís nunca queda tapado.
 * También deja espacio abajo para la barra de gestos/botones de Android.
 *
 * `encabezado`: alto del encabezado de la pantalla (si tiene uno arriba), para calcular bien cuánto subir.
 */
export function ConTeclado({
  children,
  encabezado = 0,
  estilo,
  ...resto
}: {
  children: ReactNode;
  encabezado?: number;
  estilo?: StyleProp<ViewStyle>;
} & Omit<ScrollViewProps, 'contentContainerStyle'>) {
  const insets = useSafeAreaInsets();
  return (
    // En Android las apps ahora ocupan toda la pantalla (de borde a borde), y el sistema
    // ya no achica la pantalla solo cuando sale el teclado: por eso usamos "padding" en los dos sistemas.
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={encabezado}>
      <ScrollView
        contentContainerStyle={[s.contenido, { paddingBottom: 40 + insets.bottom }, estilo]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        {...resto}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
