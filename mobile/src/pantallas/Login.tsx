import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSesion } from '../lib/sesion';
import { mensajeError } from '../lib/supabase';
import { Boton, Campo, c } from '../ui/componentes';

export function Login() {
  const { entrar } = useSesion();
  const insets = useSafeAreaInsets();
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  async function ingresar() {
    if (!usuario.trim() || !password) {
      setError('Completá usuario y contraseña');
      return;
    }
    setError('');
    setCargando(true);
    try {
      await entrar(usuario, password);
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setCargando(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.oscuro }} edges={['top', 'left', 'right']}>
      {/* "padding" en los dos sistemas: con la app de borde a borde, Android ya no sube solo los campos */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between' }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          style={{ backgroundColor: c.oscuro }}
        >
          <View style={{ padding: 28, paddingTop: 60, gap: 12 }}>
            <Text style={{ color: '#fff', fontSize: 34, fontWeight: '800' }}>Cuadra</Text>
            <Text style={{ color: '#C9CED6', fontSize: 15 }}>Anotá tus entregas, mirá tus viajes y lo que llevás ganado.</Text>
          </View>
          <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 24 + insets.bottom, gap: 14 }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: c.tinta }}>Ingresar</Text>
            <Campo etiqueta="Usuario" value={usuario} onChangeText={setUsuario} autoCapitalize="none" autoCorrect={false} autoComplete="username" returnKeyType="next" />
            <Campo etiqueta="Contraseña" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" returnKeyType="go" onSubmitEditing={ingresar} />
            {error ? <Text style={{ color: c.rojo, fontSize: 14 }}>{error}</Text> : null}
            <Boton texto="Entrar" onPress={ingresar} cargando={cargando} />
            <Text style={{ color: c.gris, fontSize: 13, textAlign: 'center' }}>¿No tenés usuario? Pedíselo al admin del equipo.</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
