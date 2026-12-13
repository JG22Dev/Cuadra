// Leer fotos de etiquetas desde la compu: fotos sueltas, o un ZIP / RAR con fotos adentro.
// Hace lo mismo que la app del celular: achica la foto, busca el QR y lee el texto (dirección, localidad).
import SparkMD5 from 'spark-md5';
import { leerEtiqueta, type DatosEtiqueta, type Localidad } from '../shared';

const ES_IMAGEN = /\.(jpe?g|png|webp|bmp|gif)$/i;
const ES_HEIC = /\.(heic|heif)$/i;

export interface ArchivoFoto {
  nombre: string;
  datos: Blob;
  /** fecha del archivo (AAAA-MM-DD), si se sabe: sirve si la foto no trae la fecha adentro */
  fechaArchivo?: string;
}

const aDia = (d: Date) => (Number.isNaN(d.getTime()) ? undefined : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10));

/** Abre los ZIP y RAR y devuelve todas las fotos que encuentre (también las que estén en carpetas). */
export async function expandirArchivos(archivos: File[]): Promise<{ fotos: ArchivoFoto[]; avisos: string[] }> {
  const fotos: ArchivoFoto[] = [];
  const avisos: string[] = [];
  const agregar = (nombre: string, datos: Blob, fecha?: Date) => {
    const corto = nombre.split('/').pop() ?? nombre;
    if (nombre.includes('__MACOSX') || corto.startsWith('.')) return;
    if (ES_IMAGEN.test(corto)) fotos.push({ nombre: corto, datos, fechaArchivo: fecha ? aDia(fecha) : undefined });
    else if (ES_HEIC.test(corto)) avisos.push(`${corto}: es formato HEIC (iPhone). Pasala a JPG o mandala desde la app.`);
  };
  for (const a of archivos) {
    try {
      if (/\.zip$/i.test(a.name)) {
        const { unzip } = await import('fflate');
        const bytes = new Uint8Array(await a.arrayBuffer());
        const contenido = await new Promise<Record<string, Uint8Array>>((ok, mal) => unzip(bytes, (e, r) => (e ? mal(e) : ok(r))));
        const antes = fotos.length;
        for (const [nombre, bytes] of Object.entries(contenido)) agregar(nombre, new Blob([bytes as BlobPart]));
        if (fotos.length === antes) avisos.push(`${a.name}: no tiene fotos adentro.`);
      } else if (/\.rar$/i.test(a.name)) {
        const { createExtractorFromData } = await import('node-unrar-js');
        const wasmUrl = (await import('node-unrar-js/esm/js/unrar.wasm?url')).default;
        const wasmBinary = await (await fetch(wasmUrl)).arrayBuffer();
        const extractor = await createExtractorFromData({
          wasmBinary,
          data: await a.arrayBuffer(),
        });
        const antes = fotos.length;
        for (const f of extractor.extract().files) {
          if (!f.fileHeader.flags.directory && f.extraction)
            agregar(f.fileHeader.name, new Blob([f.extraction as BlobPart]), new Date(f.fileHeader.time));
        }
        if (fotos.length === antes) avisos.push(`${a.name}: no tiene fotos adentro.`);
      } else {
        agregar(a.name, a, new Date(a.lastModified));
        if (!ES_IMAGEN.test(a.name) && !ES_HEIC.test(a.name)) avisos.push(`${a.name}: no es una foto, un ZIP ni un RAR.`);
      }
    } catch (e) {
      const t = String((e as Error)?.message ?? e);
      avisos.push(`${a.name}: no lo pude abrir${/password|encrypt/i.test(t) ? ' (tiene contraseña)' : ''}.`);
    }
  }
  return { fotos, avisos };
}

/** Lector de QR (se carga una sola vez, desde el mismo panel). */
let qrListo: Promise<typeof import('zxing-wasm/reader')> | null = null;
function lectorQr() {
  qrListo ??= (async () => {
    const zx = await import('zxing-wasm/reader');
    const wasm = (await import('zxing-wasm/reader/zxing_reader.wasm?url')).default;
    zx.prepareZXingModule({
      overrides: {
        locateFile: (p: string) => (p.endsWith('.wasm') ? wasm : p),
      },
    });
    return zx;
  })();
  return qrListo;
}

/** Lector de texto en español (tarda unos segundos la primera vez: baja el idioma). */
let ocrListo: Promise<import('tesseract.js').Worker> | null = null;
function lectorTexto() {
  ocrListo ??= import('tesseract.js').then((t) => t.createWorker('spa'));
  return ocrListo;
}

function lienzo(img: ImageBitmap, anchoMax: number) {
  const k = Math.min(1, anchoMax / img.width);
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  const ctx = c.getContext('2d', {
    willReadFrequently: true,
  }) as CanvasRenderingContext2D;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return { c, ctx };
}

async function buscarQr(img: ImageBitmap): Promise<string | null> {
  const zx = await lectorQr();
  for (const ancho of [1200, 2400]) {
    const { c, ctx } = lienzo(img, ancho);
    const r = await zx.readBarcodes(ctx.getImageData(0, 0, c.width, c.height), {
      formats: ['QRCode'],
      tryHarder: true,
      maxNumberOfSymbols: 1,
    });
    if (r[0]?.text) return r[0].text;
    if (img.width <= 1200) break;
  }
  return null;
}

export interface FotoLeida extends DatosEtiqueta {
  /** el día en que se sacó la foto (si la foto lo trae), si no el del archivo */
  fechaFoto?: string;
  /** la foto achicada (JPEG) que se sube */
  jpeg: Blob;
  /** md5 del archivo original: igual que en la app, para detectar la misma foto dos veces */
  huella: string;
}

export async function leerFotoCompu(f: ArchivoFoto, localidades: Localidad[]): Promise<FotoLeida> {
  const bytes = await f.datos.arrayBuffer();
  const huella = SparkMD5.ArrayBuffer.hash(bytes);
  let fechaFoto = f.fechaArchivo;
  try {
    const exif = await (await import('exifr')).parse(f.datos, { pick: ['DateTimeOriginal', 'CreateDate'] });
    const d = exif?.DateTimeOriginal ?? exif?.CreateDate;
    if (d instanceof Date) fechaFoto = aDia(d) ?? fechaFoto;
  } catch {
    // sin datos de la cámara: queda la fecha del archivo
  }
  let img: ImageBitmap;
  try {
    img = await createImageBitmap(f.datos);
  } catch {
    throw new Error('No se puede abrir la imagen (¿está dañada o es HEIC?)');
  }
  const { c } = lienzo(img, 1600);
  const jpeg = await new Promise<Blob>((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo achicar la foto'))), 'image/jpeg', 0.75));
  const [qr, texto] = await Promise.all([
    buscarQr(img).catch(() => null),
    lectorTexto()
      .then((w) => w.recognize(c))
      .then((r) => r.data.text)
      .catch(() => ''),
  ]);
  img.close();
  return { ...leerEtiqueta(qr, texto, localidades), jpeg, huella, fechaFoto };
}
