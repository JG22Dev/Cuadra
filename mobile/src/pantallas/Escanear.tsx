import { useFocusEffect } from '@react-navigation/native';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { traerLocalidades } from '../lib/datos';
import { leerFoto } from '../lib/lector';
import type { PropsDe } from '../navegacion';
import { Boton, c } from '../ui/componentes';

export function Escanear({ navigation }: PropsDe<'Escanear'>) {
  const [permiso, pedirPermiso] = useCameraPermissions();
  const insets = useSafeAreaInsets();
  const camara = useRef<CameraView>(null);
  const [lista, setLista] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [activa, setActiva] = useState(true);

  // Al volver del formulario, la cámara queda lista para la próxima etiqueta.
  useFocusEffect(
    useCallback(() => {
      setQr(null);
      setActiva(true);
      return () => setActiva(false);
    }, []),
  );

  const alLeerQr = useCallback((r: BarcodeScanningResult) => {
    setQr((anterior) => anterior ?? r.data);
  }, []);

  async function sacarFoto() {
    if (!camara.current || leyendo) return;
    setLeyendo(true);
    try {
      const foto = await camara.current.takePictureAsync({ quality: 0.8, shutterSound: false });
      const zonas = await traerLocalidades();
      const lectura = await leerFoto(foto.uri, zonas, qr);
      navigation.navigate('Formulario', { lectura });
    } finally {
      setLeyendo(false);
    }
  }

  if (!permiso) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!permiso.granted) {
    return (
      <View style={{ flex: 1, padding: 24, justifyContent: 'center', gap: 16, backgroundColor: c.fondo }}>
        <Text style={{ fontSize: 18, fontWeight: '700' }}>La app necesita la cámara</Text>
        <Text style={{ color: c.gris }}>Se usa solo para sacarle foto a la etiqueta y leer el QR y la dirección.</Text>
        <Boton texto="Dar permiso" onPress={pedirPermiso} />
        <Boton texto="Cargar a mano" tipo="secundario" onPress={() => navigation.replace('Formulario', {})} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {activa && (
        <CameraView
          ref={camara}
          style={{ flex: 1 }}
          facing="back"
          onCameraReady={() => setLista(true)}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={qr ? undefined : alLeerQr}
        />
      )}
      <View style={{ position: 'absolute', top: 16, left: 16, right: 16, backgroundColor: 'rgba(18,22,28,0.8)', borderRadius: 12, padding: 12 }}>
        <Text style={{ color: '#fff', fontSize: 14, textAlign: 'center' }}>
          {qr ? 'QR leído ✓ Ahora sacale foto a la etiqueta entera' : 'Apuntá a la etiqueta: de cerca, derecha y con buena luz'}
        </Text>
      </View>
      <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: 20, paddingBottom: 20 + insets.bottom, gap: 12, backgroundColor: 'rgba(18,22,28,0.85)' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sacar foto"
          disabled={!lista || leyendo}
          onPress={sacarFoto}
          style={{ alignSelf: 'center', width: 76, height: 76, borderRadius: 38, borderWidth: 5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center', opacity: lista ? 1 : 0.5 }}
        >
          {leyendo ? <ActivityIndicator color="#fff" /> : <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: '#fff' }} />}
        </Pressable>
        <Pressable onPress={() => navigation.navigate('Formulario', {})} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ color: '#fff', textAlign: 'center', textDecorationLine: 'underline' }}>Cargar a mano, sin foto</Text>
        </Pressable>
      </View>
    </View>
  );
}
