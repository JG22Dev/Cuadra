// Miniatura de una foto de etiqueta: al tocarla se abre grande en una ventanita, sin salir de la página.
// Dentro de la ventanita: tocar la foto la agranda más (zoom); la X, tocar afuera o Esc la cierran.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabase';

/** Pide de una sola vez los enlaces de las fotos guardadas (valen 1 hora). */
export function useEnlacesFotos(paths: (string | null | undefined)[]): Map<string, string> {
  const [enlaces, setEnlaces] = useState<Map<string, string>>(new Map());
  const clave = [...new Set(paths.filter(Boolean) as string[])].sort().join('|');
  const pedidos = useRef(new Set<string>());
  useEffect(() => {
    const faltan = clave.split('|').filter((p) => p && !pedidos.current.has(p));
    if (!faltan.length) return;
    faltan.forEach((p) => pedidos.current.add(p));
    (async () => {
      const nuevos = new Map<string, string>();
      for (let i = 0; i < faltan.length; i += 100) {
        try {
          const { data } = await supabase.storage.from('etiquetas').createSignedUrls(faltan.slice(i, i + 100), 3600);
          for (const d of data ?? []) if (d.signedUrl && d.path) nuevos.set(d.path, d.signedUrl);
        } catch {
          // sin señal o sin permiso: esas miniaturas quedan en gris
        }
      }
      setEnlaces((m) => new Map([...m, ...nuevos]));
    })();
  }, [clave]);
  return enlaces;
}

const Contexto = createContext<(src: string, titulo?: string) => void>(() => undefined);

/** Envolver la página con esto: maneja la ventanita (una sola para toda la página). */
export function VisorFotos({ children }: { children: ReactNode }) {
  const [abierta, setAbierta] = useState<{ src: string; titulo?: string } | null>(null);
  const [zoom, setZoom] = useState(false);
  const abrir = useCallback((src: string, titulo?: string) => {
    setZoom(false);
    setAbierta({ src, titulo });
  }, []);
  useEffect(() => {
    if (!abierta) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setAbierta(null);
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [abierta]);
  return (
    <Contexto.Provider value={abrir}>
      {children}
      {abierta &&
        createPortal(
          <div className="visor-fondo" role="dialog" aria-modal="true" aria-label={abierta.titulo ?? 'Foto'} onClick={() => setAbierta(null)}>
            <div className="visor-barra" onClick={(e) => e.stopPropagation()}>
              <span>{abierta.titulo}</span>
              <span style={{ fontSize: 12, opacity: 0.8 }}>{zoom ? 'Tocá la foto para achicar' : 'Tocá la foto para agrandar'}</span>
              <button className="visor-x" aria-label="Cerrar" onClick={() => setAbierta(null)}>
                ✕
              </button>
            </div>
            <div className={zoom ? 'visor-marco con-zoom' : 'visor-marco'} onClick={(e) => e.stopPropagation()}>
              <img
                src={abierta.src}
                alt={abierta.titulo ?? 'Foto de la etiqueta'}
                className={zoom ? 'grande' : ''}
                onClick={() => setZoom((z) => !z)}
              />
            </div>
          </div>,
          document.body,
        )}
    </Contexto.Provider>
  );
}

/** Miniatura cuadrada. Si todavía no hay enlace, muestra un cuadrito gris. */
export function Miniatura({ src, titulo, tam = 44 }: { src?: string | null; titulo?: string; tam?: number }) {
  const abrir = useContext(Contexto);
  if (!src) return <span className="miniatura vacia" style={{ width: tam, height: tam }} title="Sin foto" />;
  return (
    <button type="button" className="miniatura" style={{ width: tam, height: tam }} onClick={() => abrir(src, titulo)} title="Ver la foto">
      <img src={src} alt={titulo ?? 'Foto de la etiqueta'} loading="lazy" />
    </button>
  );
}

/** Enlace local para una foto que todavía no se subió (Blob); se libera solo. */
export function useEnlaceLocal(datos?: Blob | null): string | undefined {
  const url = useMemo(() => (datos ? URL.createObjectURL(datos) : undefined), [datos]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  return url;
}
