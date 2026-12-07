# Cuadra

Sistema para el equipo de reparto: **app Android** para los repartidores y **panel web** para el admin.

- Cada repartidor entra con su usuario, escanea la etiqueta (o sube varias fotos juntas de la galería) y la app lee el QR y la dirección.
- La app sugiere **corto o largo** según la localidad (lista editable desde el panel).
- Cada uno ve sus viajes por día, semana o mes, sus pendientes, y **cuánta plata lleva** según sus propias tarifas, colectas y adelantos.
- Funciona **sin señal**: guarda todo en el celular y lo sube cuando vuelve internet.
- El admin ve todo en el panel: filtros, liquidación semanal, cierre del día contra la lista de la logística, mapa y gráficos.

## Qué hay en cada carpeta

| Carpeta | Qué es |
|---|---|
| `supabase/` | La base de datos (SQL) y la función del servidor que crea usuarios |
| `mobile/` | La app Android (React Native + Expo) |
| `web/` | El panel del admin (React + Vite) |
| `shared/` | Cuentas y lógica que usan las dos: lectura de etiquetas, zonas, fechas, liquidación. Tiene pruebas automáticas |

---

## Puesta en marcha, paso a paso

### 1. Supabase (el servidor)

Supabase guarda los usuarios, las cargas y las fotos de las etiquetas. El plan gratis alcanza para empezar.

1. Entrá a [supabase.com](https://supabase.com) con la cuenta nueva y abrí el proyecto `cuadra`.
2. **Base de datos:** menú **SQL Editor → New query**. Pegá el contenido de `supabase/migrations/001_esquema.sql` y tocá **Run**. Después hacé lo mismo con `002_zonas.sql` y con `004_permisos.sql` (este último da permiso de entrar a las tablas a los usuarios con sesión).
3. **Función para crear usuarios:** menú **Edge Functions → Deploy a new function → Via Editor**.
   - Nombre: `admin-usuarios` (exacto).
   - Borrá el ejemplo, pegá el contenido de `supabase/functions/admin-usuarios/index.ts` y tocá **Deploy**.
   - Sirve para que el admin cree usuarios y les cambie la contraseña desde el panel. Usa una clave secreta del servidor que nunca va en la app.
4. **Tu usuario de admin:** menú **Authentication → Users → Add user → Create new user**.
   - Email: `javier@cuadra.app` (lo que va antes de la @ es tu usuario para entrar).
   - Password: la que quieras. Tildá **Auto Confirm User**.
   - Volvé al **SQL Editor** y corré `supabase/migrations/003_primer_admin.sql`. Eso te convierte en admin.
5. **Los 2 datos para conectar la app y el panel:** menú **Project Settings → API** (o **Data API**). Copiá:
   - **Project URL** (algo como `https://abcd1234.supabase.co`)
   - **anon public key** (una clave larga que empieza con `eyJ…`). Es pública: está pensada para ir en la app, y los permisos los controla la base de datos.

> Nunca copies la clave **service_role** en ningún lado: esa es secreta.

### 2. Panel web

Para probarlo en tu compu:

```bash
cd web
cp .env.example .env      # y completá los 2 datos de Supabase
npm install
npm run dev               # se abre en http://localhost:5173
```

Para publicarlo gratis en GitHub Pages (queda en `https://jg22dev.github.io/cuadra/`):

1. En el repo de GitHub: **Settings → Secrets and variables → Actions → New repository secret**. Creá dos:
   - `VITE_SUPABASE_URL` con la Project URL.
   - `VITE_SUPABASE_ANON_KEY` con la anon key.
2. **Settings → Pages → Source:** elegí **GitHub Actions**.
3. Cada vez que se sube un cambio a `main`, se publica solo. También se puede correr a mano desde la pestaña **Actions → Publicar panel web → Run workflow**.

### 3. App Android

La app usa reconocimiento de texto en el celular (para leer la dirección), así que no corre en Expo Go: hay que generar el APK con EAS, como hiciste con Rutea.

```bash
cd mobile
cp .env.example .env      # y completá los 2 datos de Supabase
npm install
npx eas-cli@latest login
npx eas-cli@latest init   # la primera vez: crea el proyecto en tu cuenta de Expo
npx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_URL --value "https://TU-PROYECTO.supabase.co" --environment preview --environment development --environment production --visibility plaintext
npx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "TU-ANON-KEY" --environment preview --environment development --environment production --visibility plaintext
npx eas-cli@latest build --platform android --profile preview
```

Cuando termina, EAS te da un link para bajar el **APK**. Lo instalás en cada celular y listo.

- Para desarrollar con recarga en vivo: `npx eas-cli@latest build --profile development --platform android`, instalás ese APK y corrés `npx expo start`.
- El identificador del paquete es `ar.vinkko.cuadra`. **No se puede cambiar** una vez subida a Play Store.

### 4. Crear a los repartidores

En el panel: **Repartidores → Nuevo repartidor**. Le pasás el usuario y la contraseña provisoria, y la app le pide cambiarla la primera vez que entra. Si alguien se olvida la suya, tocás **Nueva contraseña** y le pasás otra.

---

## Cómo se calculan las cosas

- **Semana:** de lunes a domingo. Se cobra el viernes siguiente.
- Los paquetes cuentan para la **semana en que se retiraron**, aunque se entreguen otro día.
- **Plata del repartidor:** entregados cortos × su tarifa corta + largos × su tarifa larga + paquetes retirados un sábado × tarifa de sábado + colectas − adelantos. Los particulares se pagan igual que los Flex, según corto o largo.
- **Lo que te paga la logística:** lo mismo, pero con las tarifas de la logística (se cargan en Liquidación), menos los adelantos que dio ella directamente.
- **Repetidos:** si se escanea un código que ya está cargado, la app lo frena. Si es otra etiqueta para la misma dirección el mismo día (mismo comprador, distinto paquete), pregunta antes de guardar.

## Pruebas

```bash
cd shared && npm install && npm test    # lógica: etiquetas, zonas, fechas, liquidación, cierre
cd web && npm run build                 # compila el panel
cd mobile && npx tsc --noEmit && npx expo lint
```

## Límites conocidos

- La lectura de la dirección depende de que la foto sea clara: una etiqueta por foto, de cerca y derecha. Lo que no se lee bien queda marcado **Revisar** para completarlo a mano.
- La librería de reconocimiento de texto (`@react-native-ml-kit/text-recognition`) no figura como probada con la arquitectura nueva de React Native. Si en algún celular no funciona, la app sigue andando: lee igual el QR y deja escribir la dirección a mano.
- El mapa ubica las direcciones con OpenStreetMap (gratis, de a una por segundo). Se hace una sola vez por dirección.
- Por ahora es solo Android. Para iPhone hace falta la cuenta de Apple Developer.
