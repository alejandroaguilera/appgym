// Piezas de la prescripción por serie (Bloque 4, §5, §11 y §12) que comparten
// el servidor (week-plan, MCP) y el ejecutor. Sin dependencias de Prisma para
// poder importarse desde componentes cliente.

export interface RangoReps {
  min: number;
  max: number;
}

export type TecnicaIntensidad = "PARCIALES_ESTIRAMIENTO" | "DROP_SET" | "MYO_REPS" | "PAUSA_ESTATICA";

export const TECNICAS_INTENSIDAD = ["PARCIALES_ESTIRAMIENTO", "DROP_SET", "MYO_REPS", "PAUSA_ESTATICA"] as const;

// Frase fija por técnica: es instrucción de ejecución, no dato. Se muestra
// igual en todos los ejercicios para que no dependa de la nota del coach.
export const TECNICA_INFO: Record<TecnicaIntensidad, { nombre: string; corto: string; frase: string }> = {
  PARCIALES_ESTIRAMIENTO: {
    nombre: "Parciales en estiramiento",
    corto: "parciales",
    frase: "Al llegar al fallo, sigue con medias repeticiones en la parte estirada hasta no poder más.",
  },
  DROP_SET: {
    nombre: "Drop set",
    corto: "drop set",
    frase: "Al llegar al fallo, baja 25 % la carga y sigue sin descansar. Dos bajadas.",
  },
  MYO_REPS: {
    nombre: "Myo-reps",
    corto: "myo-reps",
    frase: "Al llegar al fallo, descansa 5 s y haz 2 reps. Repite hasta no completar las 2.",
  },
  PAUSA_ESTATICA: {
    nombre: "Pausa estática",
    corto: "pausa 30 s",
    frase: "Al llegar al fallo, sostén 30 s en la posición de abajo (estirado).",
  },
};

export const DROP_SET_FACTOR = 0.75;
export const DROP_SET_MAX_BAJADAS = 2;
export const PAUSA_ESTATICA_SEG = 30;

// Estira o recorta una lista "por serie" cuando cambia el número de series:
// la serie agregada hereda el último valor, la que se quita sale del final.
// Una lista vacía significa "no hay prescripción por serie" y se queda vacía.
export function ajustarPorSerie<T>(lista: T[], series: number): T[] {
  if (lista.length === 0 || series <= 0) return lista.length === 0 ? lista : [];
  if (lista.length === series) return lista;
  if (lista.length > series) return lista.slice(0, series);
  return [...lista, ...Array<T>(series - lista.length).fill(lista[lista.length - 1])];
}

// Json? de Prisma → lista tipada. Tolera basura (fila editada a mano, versión
// vieja) devolviendo [] en vez de reventar el render de la sesión.
export function parseRepsPorSerie(valor: unknown): RangoReps[] {
  if (!Array.isArray(valor)) return [];
  const out: RangoReps[] = [];
  for (const v of valor) {
    if (!v || typeof v !== "object") return [];
    const { min, max } = v as { min?: unknown; max?: unknown };
    if (typeof min !== "number" || typeof max !== "number" || !Number.isInteger(min) || !Number.isInteger(max)) {
      return [];
    }
    out.push({ min, max });
  }
  return out;
}

// El RIR que toca en la serie N (base 0). Con lista por serie manda la lista
// (y pasado su final, su último valor); sin ella, el RIR objetivo de siempre.
export function rirDeSerie(
  rirPorSerie: number[] | null | undefined,
  rirObjetivo: number | null,
  indice: number
): number | null {
  if (rirPorSerie && rirPorSerie.length > 0) {
    return rirPorSerie[Math.min(indice, rirPorSerie.length - 1)];
  }
  return rirObjetivo;
}

export function rangoDeSerie(
  repsPorSerie: RangoReps[] | null | undefined,
  repsMin: number,
  repsMax: number | null,
  indice: number
): RangoReps {
  if (repsPorSerie && repsPorSerie.length > 0) {
    return repsPorSerie[Math.min(indice, repsPorSerie.length - 1)];
  }
  return { min: repsMin, max: repsMax ?? repsMin };
}
