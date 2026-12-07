import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Carga } from './shared';
import type { Lectura } from './lib/lector';

export type Rutas = {
  Pestanas: undefined;
  Escanear: undefined;
  Formulario: { lectura?: Lectura };
  Lote: undefined;
  EditarCarga: { carga: Carga };
  Pendientes: undefined;
  PorSubir: undefined;
  Tutorial: { usuarioId?: string } | undefined;
};

export type PropsDe<R extends keyof Rutas> = NativeStackScreenProps<Rutas, R>;
