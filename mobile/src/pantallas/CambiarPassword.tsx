import { useState } from 'react';
import { Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSesion } from '../lib/sesion';
import { mensajeError, supabase } from '../lib/supabase';
import { Boton, Campo, Titulo, c, s } from '../ui/componentes';
import { ConTeclado } from '../ui/Teclado';

/** Se muestra la primera vez que entra (o cuando el admin le puso una contraseña nueva). */
export function CambiarPassword() {
  const { perfil, recargarPerfil, salir } = useSesion();
  const [nueva, setNueva] = useState('');
  const [repetir, setRepetir] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  async function guardar() {
    if (nueva.length < 6) return setError('La contraseña debe tener al menos 6 caracteres');
    if (nueva !== repetir) return setError('Las dos contraseñas no coinciden');
    setError('');
    setCargando(true);
    try {
      const { error: e1 } = await supabase.auth.updateUser({ password: nueva });
      if (e1) throw e1;
      const { error: e2 } = await supabase.rpc('marcar_password_cambiada');
      if (e2) throw e2;
      await recargarPerfil();
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setCargando(false);
    }
  }

  return (
    <SafeAreaView style={s.pantalla} edges={['top', 'left', 'right']}>
      <ConTeclado estilo={{ paddingTop: 40 }}>
        <Titulo>Elegí tu contraseña</Titulo>
        <Text style={{ color: c.gris, fontSize: 15 }}>
          Hola{perfil?.nombre ? `, ${perfil.nombre}` : ''}. La contraseña que te dio el admin es provisoria: poné una nueva que solo sepas vos.
        </Text>
        <Campo etiqueta="Contraseña nueva" value={nueva} onChangeText={setNueva} secureTextEntry autoComplete="new-password" />
        <Campo etiqueta="Repetila" value={repetir} onChangeText={setRepetir} secureTextEntry autoComplete="new-password" />
        {error ? <Text style={{ color: c.rojo }}>{error}</Text> : null}
        <Boton texto="Guardar contraseña" onPress={guardar} cargando={cargando} />
        <Boton texto="Salir" tipo="secundario" onPress={salir} />
      </ConTeclado>
    </SafeAreaView>
  );
}
