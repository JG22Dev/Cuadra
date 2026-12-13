// Lee cualquier archivo que exporta Cardinal: el CSV de selección, el Excel de ruta o la hoja de ruta en PDF.
import readXlsxFile from "read-excel-file/browser";
import {
  leerListado,
  textoPorColumnas,
  type FilaLogistica,
  type FormatoListado,
  type TextoPdf,
} from "../shared";

export const TIPOS_ACEPTADOS = ".csv,.xlsx,.txt,.pdf";

export const NOMBRE_FORMATO: Record<FormatoListado, string> = {
  seleccion: "listado de selección",
  "ruta-excel": "Excel de ruta",
  "ruta-pdf": "hoja de ruta (PDF, sin estado)",
};

async function textoDePdf(f: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).href;
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(await f.arrayBuffer()),
  }).promise;
  const items: TextoPdf[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const contenido = await (await doc.getPage(p)).getTextContent();
    for (const it of contenido.items)
      if ("str" in it)
        items.push({
          str: it.str,
          x: it.transform[4],
          y: it.transform[5],
          pagina: p,
        });
  }
  return textoPorColumnas(items);
}

export interface ArchivoLeido {
  formato: FormatoListado | null;
  filas: FilaLogistica[];
  /** el texto, por si no es un listado (Cierre busca códigos sueltos) */
  texto: string;
}

export async function leerArchivo(f: File): Promise<ArchivoLeido> {
  if (/\.xlsx$/i.test(f.name)) {
    const hojas = (await readXlsxFile(f)) as unknown as { data: unknown[][] }[];
    for (const h of hojas) {
      const r = leerListado({ tabla: h.data });
      if (r) return { ...r, texto: "" };
    }
    return {
      formato: null,
      filas: [],
      texto: hojas
        .flatMap((h) => h.data)
        .map((fila) => fila.join(" "))
        .join("\n"),
    };
  }
  const texto = /\.pdf$/i.test(f.name) ? await textoDePdf(f) : await f.text();
  const r = leerListado({ texto });
  return r ? { ...r, texto } : { formato: null, filas: [], texto };
}

export const ERROR_FORMATO =
  "No reconozco ese archivo. Sirven los que exporta Cardinal: el listado de selección (CSV), el Excel de ruta (.xlsx) o la hoja de ruta (PDF).";
