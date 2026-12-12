import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ProveedorSesion, useSesion } from './lib/sesion';
import { configurado } from './lib/supabase';
import type { Rutas } from './navegacion';
import { CambiarPassword } from './pantallas/CambiarPassword';
import { Cargar } from './pantallas/Cargar';
import { EditarCarga } from './pantallas/EditarCarga';
import { Equipo } from './pantallas/Equipo';
import { Escanear } from './pantallas/Escanear';
import { Formulario } from './pantallas/Formulario';
import { Hoy } from './pantallas/Hoy';
import { Login } from './pantallas/Login';
import { Lote } from './pantallas/Lote';
import { Pendientes } from './pantallas/Pendientes';
import { Plata } from './pantallas/Plata';
import { PorSubir } from './pantallas/PorSubir';
import { Tutorial } from './pantallas/Tutorial';
import { Viajes } from './pantallas/Viajes';
import { Cargando, c } from './ui/componentes';
import { Icono, type NombreIcono } from './ui/Icono';

const Pila = createNativeStackNavigator<Rutas>();
const Tabs = createBottomTabNavigator();

const iconos: Record<string, NombreIcono> = { Hoy: 'inicio', Cargar: 'escanear', Viajes: 'lista', Plata: 'plata', Equipo: 'camion' };

function Pestanas() {
  const { perfil } = useSesion();
  return (
    <Tabs.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: c.azul,
        tabBarInactiveTintColor: c.gris,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        tabBarStyle: { height: 64, paddingTop: 6 },
        tabBarIcon: ({ color }) => <Icono nombre={iconos[route.name]} color={color} />,
      })}
    >
      <Tabs.Screen name="Hoy" component={Hoy} />
      <Tabs.Screen name="Cargar" component={Cargar} options={{ title: 'Anotar' }} />
      <Tabs.Screen name="Viajes" component={Viajes} />
      <Tabs.Screen name="Plata" component={Plata} />
      {perfil?.rol === 'admin' && <Tabs.Screen name="Equipo" component={Equipo} />}
    </Tabs.Navigator>
  );
}

function Raiz() {
  const { cargando, sesion, perfil } = useSesion();
  if (!configurado) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: c.fondo }}>
        <Text style={{ fontSize: 18, fontWeight: '700', marginBottom: 8 }}>Falta configurar Supabase</Text>
        <Text style={{ color: c.gris }}>Completá el archivo .env con EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_ANON_KEY y volvé a abrir la app.</Text>
      </View>
    );
  }
  if (cargando) return <Cargando />;
  if (!sesion) return <Login />;
  if (!perfil) return <Cargando />;
  if (perfil.debe_cambiar_password) return <CambiarPassword />;

  return (
    <Pila.Navigator screenOptions={{ headerTintColor: c.tinta, headerTitleStyle: { fontWeight: '700' }, contentStyle: { backgroundColor: c.fondo } }}>
      <Pila.Screen name="Pestanas" component={Pestanas} options={{ headerShown: false }} />
      <Pila.Screen name="Escanear" component={Escanear} options={{ title: 'Escanear etiqueta' }} />
      <Pila.Screen name="Formulario" component={Formulario} options={{ title: 'Anotar paquete' }} />
      <Pila.Screen name="Lote" component={Lote} options={{ title: 'Revisá antes de guardar' }} />
      <Pila.Screen name="EditarCarga" component={EditarCarga} options={{ title: 'Editar carga' }} />
      <Pila.Screen name="Pendientes" component={Pendientes} options={{ title: 'Me faltan entregar' }} />
      <Pila.Screen name="PorSubir" component={PorSubir} options={{ title: 'Por subir' }} />
      <Pila.Screen name="Tutorial" component={Tutorial} options={{ headerShown: false, presentation: 'fullScreenModal' }} />
    </Pila.Navigator>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ProveedorSesion>
        <NavigationContainer>
          <StatusBar style="dark" />
          <Raiz />
        </NavigationContainer>
      </ProveedorSesion>
    </SafeAreaProvider>
  );
}
