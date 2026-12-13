import { randomUUID } from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Image, Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ConTeclado } from '../ui/Teclado';
import { fotosYaCargadas, recordarFotos } from '../lib/huella';
import { ParaQuien, datosDeDestino, destinoInicial, nombreCorto, useEquipo } from '../ui/ParaQuien';
import { aplicarCotejo, cargasPorCodigos, diferenciasCon, type DecisionCotejo } from '../lib/cotejo';
import { agregarACola, guardarFotoLocal, leerCola } from '../lib/cola';
import { actualizarCarga, cargasParaComparar, traerLocalidades } from '../lib/datos';
import { leerFoto, type Lectura } from '../lib/lector';
import { useSesion } from '../lib/sesion';
import { mensajeError, supabase } from '../lib/supabase';
import type { PropsDe } from '../navegacion';
import { claveDireccion, ETIQUETA_TIPO, fechaCorta, hoy, type Carga, type Localidad } from '../shared';
import { CamposCarga, type ValoresCarga } from '../ui/CamposCarga';
import { Boton, Pildora, Tarjeta, c, s } from '../ui/componentes';

type EstadoFila = 'ok' | 'revisar' | 'repetida' | 'asignada' | 'cotejar';

interface Fila {
  key: string;
  lectura: Lectura;
  v: ValoresCarga;
  estado: EstadoFila;
  motivo: string;
  asignada?: Carga; // envío que te asignaron: se actualiza ese en vez de crear otro
  existente?: Carga; // (admin) ya lo cargó un repartidor: se compara, no se crea otro
  decision?: DecisionCotejo;
}

function valoresDe(l: Lectura): ValoresCarga {
  return {
    direccion: l.direccion,
    localidad: l.localidad,
    partido: l.partido,
    tipo: l.tipo,
    distancia: l.distancia,
    distancia_cambiada: false,
    estado: 'entregado',
    nota: '',
  };
}

export function Lote({ navigation }: PropsDe<'Lote'>) {
  const { perfil } = useSesion();
  const esAdmin = perfil?.rol === 'admin';
  const equipo = useEquipo();
  const nombreDeId = (id: string) => {
    const p = equipo.find((x) => x.id === id);
    return p ? nombreCorto(p) : 'otro';
  };
  const [zonas, setZonas] = useState<Localidad[]>([]);
  const [filas, setFilas] = useState<Fila[]>([]);
  // Admin: para quién son estas fotos (por defecto, para él mismo).
  const [destino, setDestino] = useState(() => (perfil ? destinoInicial(perfil.id) : ''));
  const { paraOtro, sinAsignar, repartidor_id: idDestino } = datosDeDestino(destino, perfil?.id ?? '');
  const [progreso, setProgreso] = useState<{ hechas: number; total: number } | null>(null);
  const [editando, setEditando] = useState<Fila | null>(null);
  const [filtro, setFiltro] = useState<'todas' | 'revisar'>('todas');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    traerLocalidades().then(setZonas);
  }, []);

  async function elegirFotos() {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 60, quality: 1 });
    if (r.canceled || !perfil) return;
    const fotos = r.assets;
    setProgreso({ hechas: 0, total: fotos.length });
    const leidas: Lectura[] = [];
    for (const foto of fotos) {
      leidas.push(await leerFoto(foto.uri, zonas));
      setProgreso({ hechas: leidas.length, total: fotos.length });
    }
    await marcarRepetidas(leidas);
    setProgreso(null);
  }

  /** Marca repetidas dentro de las fotos elegidas y contra lo que ya está cargado. */
  async function marcarRepetidas(leidas: Lectura[]) {
    if (!perfil) return;
    const fecha = hoy();
    const codigos = leidas.map((l) => l.codigo).filter((x): x is string => Boolean(x));
    let yaCargadas: { codigo: string | null; direccion: string }[] = [];
    let asignadas = new Map<string, Carga>();
    let deOtros = new Map<string, Carga>();
    try {
      if (perfil.rol === 'admin') {
        deOtros = await cargasPorCodigos(codigos);
        for (const [k, c] of deOtros) if (c.repartidor_id === perfil.id) deOtros.delete(k);
      }
      const [delDia, porCodigo] = await Promise.all([
        cargasParaComparar(perfil.id, null, fecha),
        codigos.length ? supabase.from('cargas').select('codigo, direccion').in('codigo', codigos) : Promise.resolve({ data: [] }),
      ]);
      asignadas = new Map(
        delDia.filter((c) => c.codigo && c.repartidor_id === perfil.id && c.estado !== 'entregado').map((c) => [c.codigo as string, c]),
      );
      yaCargadas = [...delDia, ...((porCodigo.data as { codigo: string; direccion: string }[]) ?? [])].filter(
        (c) => !(c.codigo && asignadas.has(c.codigo)),
      );
    } catch {
      // sin señal
    }
    const cola = await leerCola();
    yaCargadas = [...yaCargadas, ...cola];
    // Fotos repetidas: misma foto (misma huella) ya cargada antes o elegida dos veces ahora.
    const huellas = leidas.map((l) => l.huella).filter((x): x is string => Boolean(x));
    const fotosViejas = await fotosYaCargadas(perfil.id, huellas);
    for (const c of cola) if (c.foto_hash) fotosViejas.set(c.foto_hash, { fecha: c.creado_en, direccion: c.direccion });
    const huellasEnLista = new Set(filas.map((f) => f.lectura.huella).filter(Boolean));
    const codigosVistos = new Set(yaCargadas.map((c) => c.codigo).filter(Boolean));

    const nuevas: Fila[] = leidas.map((l) => {
      let estado: EstadoFila = l.revisar ? 'revisar' : 'ok';
      let motivo = l.motivo;
      const asignada = l.codigo ? asignadas.get(l.codigo) : undefined;
      const fotoVieja = l.huella ? fotosViejas.get(l.huella) : undefined;
      if (l.huella && huellasEnLista.has(l.huella)) {
        estado = 'repetida';
        motivo = 'Elegiste esta misma foto dos veces';
      } else if (fotoVieja) {
        estado = 'repetida';
        motivo = `Esta foto ya la cargaste el ${fechaCorta(fotoVieja.fecha.slice(0, 10))}${fotoVieja.direccion ? ` (${fotoVieja.direccion})` : ''}`;
      } else if (l.codigo && deOtros.has(l.codigo) && !huellasEnLista.has(`cod:${l.codigo}`)) {
        estado = 'cotejar';
        motivo = `Ya lo cargó ${nombreDeId((deOtros.get(l.codigo) as Carga).repartidor_id)}`;
        huellasEnLista.add(`cod:${l.codigo}`);
      } else if (asignada && !codigosVistos.has(l.codigo as string)) {
        estado = 'asignada';
        motivo = 'Envío asignado: se marca como entregado';
      } else if (l.codigo && codigosVistos.has(l.codigo)) {
        estado = 'repetida';
        motivo = 'Mismo código que otra ya cargada';
      } else if (l.codigo && !l.direccion.trim()) {
        estado = 'revisar';
        motivo = 'Solo se leyó el QR: fijate si es corto o largo';
      } else if (!l.codigo) {
        const clave = claveDireccion(l.direccion);
        if (clave && yaCargadas.some((y) => !y.codigo && claveDireccion(y.direccion) === clave)) {
          estado = 'revisar';
          motivo = 'Ya hay uno sin código en esta dirección';
        }
      }
      if (l.codigo) codigosVistos.add(l.codigo);
      if (l.huella) huellasEnLista.add(l.huella);
      // Si es un envío asignado, la dirección y la zona salen del listado aunque la foto sea solo del QR.
      const v = valoresDe(l);
      if (estado === 'asignada' && asignada) {
        Object.assign(v, {
          direccion: asignada.direccion || v.direccion,
          localidad: asignada.localidad || v.localidad,
          partido: asignada.partido || v.partido,
          distancia: asignada.distancia,
        });
      }
      if (estado === 'cotejar') {
        const existente = deOtros.get(l.codigo as string) as Carga;
        // Lo que no se leyó de la foto (solo QR) lo completa con lo que ya estaba cargado.
        if (!v.direccion.trim()) Object.assign(v, { direccion: existente.direccion, localidad: existente.localidad, partido: existente.partido, distancia: existente.distancia });
        const sinDiferencias = diferenciasCon(existente, v).length === 0;
        return { key: randomUUID(), lectura: l, v, estado, motivo, existente, decision: sinDiferencias ? ('aprobar' as const) : ('despues' as const) };
      }
      return { key: randomUUID(), lectura: l, v, estado, motivo, asignada: estado === 'asignada' ? asignada : undefined };
    });
    setFilas((a) => [...a, ...nuevas]);
  }

  const resumen = useMemo(() => {
    const r = { ok: 0, revisar: 0, repetida: 0, asignada: 0, cotejar: 0, distintas: 0, flex: 0, particular: 0 };
    for (const f of filas) {
      r[f.estado]++;
      if (f.estado === 'cotejar' && f.existente && diferenciasCon(f.existente, f.v).length > 0) r.distintas++;
      if (f.estado !== 'repetida' && f.estado !== 'cotejar') {
        if (f.v.tipo === 'particular') r.particular++;
        else r.flex++;
      }
    }
    return r;
  }, [filas]);
  const aGuardar = filas.filter((f) => f.estado !== 'repetida' && f.estado !== 'cotejar');
  const cotejos = filas.filter((f) => f.estado === 'cotejar' && f.decision !== 'despues');
  const visiblesRevisar = filas.filter((f) => f.estado === 'revisar' || f.estado === 'repetida' || (f.estado === 'cotejar' && f.decision === 'despues')).length;
  const visibles = filtro === 'todas' ? filas : filas.filter((f) => f.estado === 'revisar' || f.estado === 'repetida' || (f.estado === 'cotejar' && f.decision === 'despues'));

  async function guardarTodas() {
    if (!perfil || aGuardar.length + cotejos.length === 0) return;
    // Sin dirección se puede guardar si tiene el código del QR (la dirección la completa el admin con el listado).
    const faltan = aGuardar.filter((f) => !f.v.direccion.trim() && !f.lectura.codigo && !f.asignada).length;
    if (faltan > 0) {
      Alert.alert('Faltan datos', `${faltan} ${faltan === 1 ? 'foto no tiene' : 'fotos no tienen'} ni dirección ni código. Tocalas para completarlas.`);
      return;
    }
    setGuardando(true);
    try {
      const fecha = hoy();
      const ahora = Date.now();
      const items = [];
      const fallaron: string[] = [];
      for (const f of aGuardar.filter((x) => x.asignada)) {
        const a = f.asignada as Carga;
        try {
          await actualizarCarga(a.id, {
            estado: f.v.estado,
            fecha_entrega: f.v.estado === 'entregado' ? fecha : null,
            intentos: a.estado === 'pendiente' ? a.intentos : a.intentos + 1,
          });
        } catch (e) {
          fallaron.push(`${a.direccion}: ${mensajeError(e)}`);
        }
      }
      // (admin) lo que ya cargó un repartidor: se aprueba o se corrige, nunca se duplica.
      for (const f of cotejos) {
        try {
          await aplicarCotejo(f.existente as Carga, f.v, f.decision as DecisionCotejo, perfil.id);
        } catch (e) {
          fallaron.push(`${f.v.direccion || f.lectura.codigo}: ${mensajeError(e)}`);
        }
      }
      for (const [i, f] of aGuardar.filter((x) => !x.asignada).entries()) {
        const client_id = randomUUID();
        items.push({
          client_id,
          repartidor_id: idDestino,
          ...(sinAsignar ? { por_asignar: true } : {}),
          codigo: f.lectura.codigo,
          ...f.v,
          // Si el admin se las asigna a otro, quedan pendientes para ese repartidor.
          estado: paraOtro ? ('pendiente' as const) : f.v.estado,
          fecha_retiro: fecha,
          fecha_entrega: !paraOtro && f.v.estado === 'entregado' ? fecha : null,
          foto_local: await guardarFotoLocal(f.lectura.fotoUri, client_id),
          foto_hash: f.lectura.huella,
          creado_en: new Date(ahora + i).toISOString(),
        });
      }
      if (items.length) await agregarACola(items);
      await recordarFotos(aGuardar.map((f) => ({ hash: f.lectura.huella, direccion: f.v.direccion || f.asignada?.direccion || '' })));
      if (fallaron.length) {
        Alert.alert('Algunos envíos no se actualizaron', `${fallaron.join('\n')}\n\nProbá de nuevo cuando tengas señal.`);
      }
      navigation.goBack();
    } finally {
      setGuardando(false);
    }
  }

  function quitar(key: string) {
    setFilas((a) => a.filter((f) => f.key !== key));
  }

  if (filas.length === 0 && !progreso) {
    return (
      <SafeAreaView style={[s.pantalla, { padding: 20, gap: 14 }]} edges={['bottom']}>
        <Text style={{ fontSize: 15, color: c.grisOscuro }}>
          Elegí de la galería las fotos de las etiquetas que entregaste. La app lee cada una y te muestra la lista para revisar antes de guardar.
        </Text>
        <Text style={{ fontSize: 13, color: c.gris }}>Para que se lean bien: una etiqueta por foto, de cerca, derecha y con luz.</Text>
        <Boton texto="Elegir fotos" onPress={elegirFotos} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.pantalla} edges={['bottom']}>
      <FlatList
        data={visibles}
        keyExtractor={(f) => f.key}
        contentContainerStyle={{ padding: 20, gap: 12, paddingBottom: 24 }}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 4 }}>
            <ParaQuien valor={destino} onChange={setDestino} />
            <View style={{ backgroundColor: c.oscuro, borderRadius: 14, padding: 14, gap: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>
                  {progreso ? `Leyendo ${progreso.hechas} de ${progreso.total}…` : `${filas.length} fotos leídas`}
                </Text>
                <Text style={{ color: '#C9CED6', fontSize: 13 }}>
                  {resumen.flex} Flex · {resumen.particular} part.
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[
                  ['Bien leídas', resumen.ok, '#8FE0B0'],
                  ['Revisar', resumen.revisar, '#FFD58A'],
                  ['Repetidas', resumen.repetida, '#FFB3AB'],
                  ...(resumen.asignada ? [['Asignados', resumen.asignada, '#9FC2FF']] : []),
                  ...(resumen.cotejar ? [['Ya cargados', resumen.cotejar, '#C7B8FF']] : []),
                ].map(([t, n, col]) => (
                  <View key={String(t)} style={{ flex: 1, backgroundColor: c.oscuro2, borderRadius: 8, padding: 8 }}>
                    <Text style={{ color: String(col), fontSize: 12 }}>{t}</Text>
                    <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700' }}>{n}</Text>
                  </View>
                ))}
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['todas', 'revisar'] as const).map((f) => (
                <Pressable
                  key={f}
                  onPress={() => setFiltro(f)}
                  style={{ minHeight: 36, paddingHorizontal: 12, borderRadius: 18, justifyContent: 'center', backgroundColor: filtro === f ? c.oscuro : '#fff', borderWidth: filtro === f ? 0 : 1, borderColor: '#D5DAE1' }}
                >
                  <Text style={{ color: filtro === f ? '#fff' : c.ambar, fontSize: 13 }}>
                    {f === 'todas' ? `Todas ${filas.length}` : `Para revisar ${visiblesRevisar}`}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        }
        renderItem={({ item: f }) => (
          <Pressable onPress={() => setEditando(f)}>
            <Tarjeta estilo={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 }}>
              <Image source={{ uri: f.lectura.fotoUri }} style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#DDE2E9' }} />
              <View style={{ flex: 1 }}>
                <Text style={s.filaTitulo} numberOfLines={1}>
                  {f.v.direccion || (f.lectura.codigo ? `Solo QR · ${f.lectura.codigo}` : 'No se leyó la dirección')}
                  {f.v.localidad ? `, ${f.v.localidad}` : ''}
                </Text>
                <Text style={s.filaSub} numberOfLines={1}>
                  {f.estado === 'ok'
                    ? `${ETIQUETA_TIPO[f.v.tipo]} · ${f.v.partido || '—'}`
                    : f.estado === 'cotejar' && f.existente
                      ? `${f.motivo} · ${textoCotejo(f)}`
                      : f.motivo}
                </Text>
              </View>
              {f.estado === 'ok' ? (
                f.v.distancia === 'corto' ? <Pildora texto="Corto" color={c.azul} fondo={c.azulSuave} /> : <Pildora texto="Largo" color={c.naranja} fondo={c.naranjaSuave} />
              ) : f.estado === 'cotejar' ? (
                <PildoraCotejo f={f} />
              ) : f.estado === 'asignada' ? (
                <Pildora texto="Asignado" color={c.verde} fondo={c.verdeSuave} />
              ) : f.estado === 'revisar' ? (
                <Pildora texto="Revisar" color={c.ambar} fondo={c.ambarSuave} />
              ) : (
                <Pildora texto="Repetida" color={c.rojo} fondo={c.rojoSuave} />
              )}
            </Tarjeta>
          </Pressable>
        )}
        ListFooterComponent={
          progreso ? undefined : (
            <Pressable onPress={elegirFotos} style={{ minHeight: 44, justifyContent: 'center', marginTop: 4 }}>
              <Text style={{ color: c.azul, textAlign: 'center', fontWeight: '600' }}>+ Agregar más fotos</Text>
            </Pressable>
          )
        }
      />
      <View style={{ padding: 16, paddingBottom: 20, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: c.borde, gap: 6 }}>
        <Boton
          texto={
            cotejos.length && !aGuardar.length
              ? `Guardar ${cotejos.length} ${cotejos.length === 1 ? 'revisión' : 'revisiones'}`
              : `Guardar ${aGuardar.length} ${aGuardar.length === 1 ? 'entrega' : 'entregas'}${cotejos.length ? ` y ${cotejos.length} revisiones` : ''}`
          }
          onPress={guardarTodas}
          cargando={guardando}
          deshabilitado={Boolean(progreso) || aGuardar.length + cotejos.length === 0}
        />
        <Text style={{ fontSize: 11, color: c.gris, textAlign: 'center' }}>
          {esAdmin && resumen.cotejar
            ? 'Las ya cargadas no se duplican: se aprueban o se corrigen. Tocá una para decidir.'
            : 'Las repetidas no se guardan. Tocá una fila para corregirla.'}
        </Text>
      </View>

      <Modal visible={Boolean(editando)} animationType="slide" onRequestClose={() => setEditando(null)} navigationBarTranslucent statusBarTranslucent>
        {editando && (
          <EditarFila
            fila={editando}
            zonas={zonas}
            nombreDe={nombreDeId}
            onCerrar={() => setEditando(null)}
            onGuardar={(f) => {
              setFilas((a) => a.map((x) => (x.key === f.key ? f : x)));
              setEditando(null);
            }}
            onQuitar={() => {
              quitar(editando.key);
              setEditando(null);
            }}
          />
        )}
      </Modal>
    </SafeAreaView>
  );
}

function EditarFila({
  fila,
  zonas,
  onCerrar,
  onGuardar,
  onQuitar,
  nombreDe,
}: {
  fila: Fila;
  zonas: Localidad[];
  nombreDe: (id: string) => string;
  onCerrar: () => void;
  onGuardar: (f: Fila) => void;
  onQuitar: () => void;
}) {
  const [v, setV] = useState(fila.v);
  return (
    <SafeAreaView style={s.pantalla}>
      <ConTeclado>
        <Image source={{ uri: fila.lectura.fotoUri }} style={{ width: '100%', height: 260, borderRadius: 12, backgroundColor: '#DDE2E9' }} resizeMode="contain" />
        {fila.estado === 'cotejar' && fila.existente && (
          <Cotejo fila={{ ...fila, v }} nombre={nombreDe(fila.existente.repartidor_id)} onDecidir={(decision) => onGuardar({ ...fila, v, decision })} />
        )}
        {fila.estado === 'repetida' && <Text style={{ color: c.rojo }}>{fila.motivo}. Si igual es otro paquete, guardala y deja de estar marcada.</Text>}
        <CamposCarga v={v} set={(cambios) => setV((a) => ({ ...a, ...cambios }))} zonas={zonas} />
        <Boton
          texto="Listo"
          onPress={() =>
            onGuardar(
              fila.estado === 'cotejar'
                ? { ...fila, v }
                : { ...fila, v, estado: v.direccion.trim() && v.localidad.trim() ? 'ok' : 'revisar', motivo: v.direccion.trim() ? '' : 'Falta la dirección' },
            )
          }
        />
        <Boton texto="Quitar esta foto" tipo="peligro" onPress={onQuitar} />
        <Boton texto="Cancelar" tipo="secundario" onPress={onCerrar} />
      </ConTeclado>
    </SafeAreaView>
  );
}

function textoCotejo(f: Fila): string {
  const d = diferenciasCon(f.existente as Carga, f.v);
  if (f.decision === 'corregir') return 'se corrige con tu foto';
  if (d.length === 0) return 'coincide ✓';
  if (f.decision === 'aprobar') return 'se deja como lo cargó';
  return `${d.length} ${d.length === 1 ? 'diferencia' : 'diferencias'}: tocá para decidir`;
}

function PildoraCotejo({ f }: { f: Fila }) {
  const distinta = diferenciasCon(f.existente as Carga, f.v).length > 0;
  if (f.decision === 'corregir') return <Pildora texto="Corregir" color={c.azul} fondo={c.azulSuave} />;
  if (!distinta) return <Pildora texto="Coincide" color={c.verde} fondo={c.verdeSuave} />;
  if (f.decision === 'aprobar') return <Pildora texto="Aprobado" color={c.verde} fondo={c.verdeSuave} />;
  return <Pildora texto="Distinto" color={c.ambar} fondo={c.ambarSuave} />;
}

/** (Admin) Lado a lado: lo que cargó el repartidor y lo que dice tu foto. */
function Cotejo({ fila, nombre, onDecidir }: { fila: Fila; nombre: string; onDecidir: (d: DecisionCotejo) => void }) {
  const e = fila.existente as Carga;
  const d = diferenciasCon(e, fila.v);
  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 12, padding: 12, gap: 8, borderWidth: 1, borderColor: d.length ? '#F2DDB0' : '#BFE3CC' }}>
      <Text style={{ fontWeight: '700', color: c.grisOscuro }}>
        Ya lo cargó {nombre} el {fechaCorta(e.fecha_retiro)}
      </Text>
      {d.length === 0 ? (
        <Text style={{ color: c.verde }}>Coincide con tu foto ✓ No se crea otro envío.</Text>
      ) : (
        <>
          <Text style={{ fontSize: 13, color: c.gris }}>Lo que cargó {nombre} → lo que dice tu foto:</Text>
          {d.map((x) => (
            <Text key={x.campo} style={{ fontSize: 14 }}>
              <Text style={{ fontWeight: '700' }}>{x.etiqueta}: </Text>
              <Text style={{ color: c.rojo, textDecorationLine: 'line-through' }}>{x.cargado}</Text>
              <Text> → </Text>
              <Text style={{ color: c.verde, fontWeight: '700' }}>{x.correcto}</Text>
            </Text>
          ))}
          <Text style={{ fontSize: 12, color: c.gris }}>Si tu foto se leyó mal, corregí los datos de abajo antes de decidir.</Text>
          <Boton texto="Corregir con mi foto" onPress={() => onDecidir('corregir')} />
        </>
      )}
      <Boton texto={d.length ? `Lo de ${nombre} está bien` : 'Aprobar'} tipo="secundario" onPress={() => onDecidir('aprobar')} />
      {d.length > 0 && <Boton texto="Decidir después" tipo="secundario" onPress={() => onDecidir('despues')} />}
    </View>
  );
}
