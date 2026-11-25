import { roundToIncrement } from "./round";

export interface PasoCalentamiento {
  // Fracción del peso objetivo de la primera serie de trabajo.
  pct: number;
  repsMin: number;
  repsMax: number;
}

// Protocolo de calentamiento del programa Min-Max, por número de series. Se
// elige por el MÁXIMO prescrito ("2-4" usa la fila de 4): quien hace menos
// simplemente salta las que sobran, y las primeras siguen siendo las ligeras.
const PROTOCOLO: Record<number, PasoCalentamiento[]> = {
  1: [{ pct: 0.6, repsMin: 6, repsMax: 10 }],
  2: [
    { pct: 0.5, repsMin: 6, repsMax: 10 },
    { pct: 0.7, repsMin: 4, repsMax: 6 },
  ],
  3: [
    { pct: 0.45, repsMin: 6, repsMax: 10 },
    { pct: 0.65, repsMin: 4, repsMax: 6 },
    { pct: 0.85, repsMin: 3, repsMax: 4 },
  ],
  4: [
    { pct: 0.45, repsMin: 6, repsMax: 10 },
    { pct: 0.6, repsMin: 4, repsMax: 6 },
    { pct: 0.75, repsMin: 3, repsMax: 5 },
    { pct: 0.85, repsMin: 2, repsMax: 4 },
  ],
};

export const CALENTAMIENTOS_TOPE = 4;

export function protocoloCalentamiento(calentamientosMax: number | null | undefined): PasoCalentamiento[] {
  if (!calentamientosMax || calentamientosMax < 1) return [];
  return PROTOCOLO[Math.min(calentamientosMax, CALENTAMIENTOS_TOPE)];
}

export interface CalentamientoSugerido extends PasoCalentamiento {
  numero: number;
  // null cuando no hay peso objetivo: se muestran los porcentajes sin carga.
  pesoKg: number | null;
}

// La carga de cada calentamiento sobre el peso objetivo de la primera serie,
// redondeada al incremento real del ejercicio: 45 % de 80 lb en mancuernas
// (incremento 10 lb) son 36 lb, que no existe en el rack; se muestra 40.
export function calentamientosSugeridos(
  calentamientosMax: number | null | undefined,
  pesoObjetivoKg: number | null | undefined,
  incrementoMinimoKg: number
): CalentamientoSugerido[] {
  return protocoloCalentamiento(calentamientosMax).map((paso, i) => ({
    ...paso,
    numero: i + 1,
    pesoKg:
      pesoObjetivoKg != null && pesoObjetivoKg > 0
        ? Math.round(roundToIncrement(pesoObjetivoKg * paso.pct, incrementoMinimoKg) * 100) / 100
        : null,
  }));
}

export function formatCalentamientos(min: number | null | undefined, max: number | null | undefined): string | null {
  const hi = max ?? min;
  if (hi == null) return null;
  const lo = min ?? hi;
  return lo === hi ? `Calent. ${hi}` : `Calent. ${lo}-${hi}`;
}
