import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type NombreIcono = 'inicio' | 'mas' | 'lista' | 'plata' | 'escanear' | 'galeria' | 'volver' | 'sinSenal' | 'reloj' | 'lapiz' | 'ayuda' | 'camion' | 'check';

export function Icono({ nombre, color = '#12161C', tamano = 22 }: { nombre: NombreIcono; color?: string; tamano?: number }) {
  const p = { stroke: color, strokeWidth: 2, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={tamano} height={tamano} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      {nombre === 'inicio' && <Path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" {...p} />}
      {nombre === 'mas' && <Path d="M12 5v14M5 12h14" {...p} />}
      {nombre === 'lista' && <Path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" {...p} />}
      {nombre === 'plata' && (
        <>
          <Rect x={3} y={6} width={18} height={12} rx={2} {...p} />
          <Circle cx={12} cy={12} r={2.5} {...p} />
        </>
      )}
      {nombre === 'escanear' && <Path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16" {...p} />}
      {nombre === 'galeria' && (
        <>
          <Rect x={7} y={7} width={13} height={13} rx={2} {...p} />
          <Path d="M4 16V5a1 1 0 0 1 1-1h11M10 17l3-3 2 2 2-2" {...p} />
        </>
      )}
      {nombre === 'volver' && <Path d="M15 18l-6-6 6-6" {...p} />}
      {nombre === 'sinSenal' && <Path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0M12 19h.01M3 3l18 18" {...p} />}
      {nombre === 'reloj' && (
        <>
          <Circle cx={12} cy={12} r={9} {...p} />
          <Path d="M12 7v5l3 2" {...p} />
        </>
      )}
      {nombre === 'lapiz' && <Path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" {...p} />}
      {nombre === 'ayuda' && (
        <>
          <Circle cx={12} cy={12} r={9.5} {...p} />
          <Path d="M9.3 9.2a2.8 2.8 0 0 1 5.4 1c0 1.9-2.7 2.5-2.7 4M12 17.5h.01" {...p} />
        </>
      )}
      {nombre === 'camion' && <Path d="M2 6h11v10H2zM13 10h4l4 4v2h-8M6 19a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0-.01" {...p} />}
      {nombre === 'check' && <Path d="M5 12.5l4.5 4.5L19 7.5" {...p} />}
    </Svg>
  );
}
