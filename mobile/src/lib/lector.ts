// Lee una foto de etiqueta: achica la imagen, busca el QR y reconoce el texto (todo en el celular).
import { huellaDe } from './huella';
import { scanFromURLAsync } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { leerEtiqueta, type DatosEtiqueta, type Localidad } from '../shared';

/** Achica la foto a un tamaño razonable: se lee igual de bien y pesa mucho menos al subirla. */
export async function prepararFoto(uri: string): Promise<string> {
  try {
    const contexto = ImageManipulator.manipulate(uri);
    contexto.resize({ width: 1600 });
    const imagen = await contexto.renderAsync();
    const resultado = await imagen.saveAsync({ compress: 0.75, format: SaveFormat.JPEG });
    return resultado.uri;
  } catch {
    return uri;
  }
}

async function leerQr(uri: string): Promise<string | null> {
  try {
    const encontrados = await scanFromURLAsync(uri, ['qr']);
    return encontrados[0]?.data ?? null;
  } catch {
    return null;
  }
}

let ocrDisponible: boolean | null = null;

/** Reconoce el texto de la foto. Si el reconocimiento no está en esta versión de la app, devuelve "". */
async function leerTexto(uri: string): Promise<string> {
  if (ocrDisponible === false) return '';
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const TextRecognition = require('@react-native-ml-kit/text-recognition').default;
    const r = await TextRecognition.recognize(uri);
    ocrDisponible = true;
    return (r?.text as string) ?? '';
  } catch {
    ocrDisponible = false;
    return '';
  }
}

export interface Lectura extends DatosEtiqueta {
  fotoUri: string;
  /** huella de la foto original (para avisar si es la misma foto otra vez) */
  huella: string | null;
}

/** qrEnVivo: el QR que ya leyó la cámara antes de sacar la foto (si lo hubo). */
export async function leerFoto(uriOriginal: string, localidades: Localidad[], qrEnVivo: string | null = null): Promise<Lectura> {
  const fotoUri = await prepararFoto(uriOriginal);
  const [qr, texto, huella] = await Promise.all([
    qrEnVivo ? Promise.resolve(qrEnVivo) : leerQr(uriOriginal),
    leerTexto(fotoUri),
    huellaDe(uriOriginal),
  ]);
  return { ...leerEtiqueta(qr, texto, localidades), fotoUri, huella };
}
