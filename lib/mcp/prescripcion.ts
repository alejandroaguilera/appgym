import type { Exercise, Prisma } from "@prisma/client";
import { TECNICAS_INTENSIDAD, parseRepsPorSerie, type RangoReps, type TecnicaIntensidad } from "@/lib/logic/prescripcion";
import { CALENTAMIENTOS_TOPE } from "@/lib/logic/calentamientos";

// Los campos de prescripción del programa Min-Max (Bloque 4) que comparten
// `ajustar_semana` y `crear_bloque`. Viven aquí, una sola vez: validados por
// separado en cada herramienta ya se habrían desincronizado, y el coach
// recibiría un error en una y un guardado silencioso en la otra.

export class ErrorAccionable extends Error {}

export interface CamposMinMax {
  ejercicio_id: string;
  series: number;
  reps_min: number;
  reps_max?: number | null;
  rir_objetivo?: number | null;
  descanso_seg?: number | null;
  unidad_reps?: "REPS" | "SEGUNDOS" | null;
  rir_por_serie?: number[] | null;
  reps_por_serie?: RangoReps[] | null;
  calentamientos_min?: number | null;
  calentamientos_max?: number | null;
  sustitutos?: string[] | null;
  descanso_max_seg?: number | null;
  es_opcional?: boolean | null;
  tecnica_ultima_serie?: TecnicaIntensidad | null;
  agrupacion?: string | null;
}

export interface ContextoValidacion {
  // Para el mensaje: "Press inclinado (sesión A)".
  donde: string;
  porId: Map<string, Exercise>;
  // Ejercicios con equivalencia permanente vigente → no se pueden prescribir.
  noDisponibles: Set<string>;
  sustitutosRegistrados: Map<
    string,
    { sustitutoId: string | null; sustitutoNombre: string | null; fueraCatalogo: string | null }
  >;
  // User.repsMinimasRestriccion. null = sin restricción, no se advierte nada.
  repsMinimas: number | null;
  advertencias: string[];
}

export interface DatosMinMax {
  repsMin: number;
  repsMax: number | null;
  rirObjetivo: number | null;
  rirPorSerie: number[];
  repsPorSerie: Prisma.InputJsonValue | undefined;
  calentamientosMin: number | null;
  calentamientosMax: number | null;
  sustitutosIds: string[];
  descansoMaxSeg: number | null;
  esOpcional: boolean;
  tecnicaUltimaSerie: TecnicaIntensidad | null;
  agrupacion: string | null;
}

function rechazoNoDisponible(ejercicio: Exercise, ctx: ContextoValidacion, rol: string): ErrorAccionable {
  const reg = ctx.sustitutosRegistrados.get(ejercicio.id);
  const sugerencia = reg?.sustitutoNombre
    ? ` El sustituto registrado es "${reg.sustitutoNombre}" (id ${reg.sustitutoId}).`
    : reg?.fueraCatalogo
      ? ` Lo que se propuso en su lugar no está en el catálogo: "${reg.fueraCatalogo}".`
      : "";
  return new ErrorAccionable(
    `${ctx.donde}: "${ejercicio.nombre}" está marcado como NO DISPONIBLE en el gym de Alejandro y no se puede prescribir${rol}.${sugerencia} Si ya lo tiene, revoca la equivalencia con ajustar_equivalencia (accion: "revocar").`
  );
}

// Valida y traduce los campos Min-Max de un ejercicio prescrito a columnas.
// Todo error es accionable: dice qué mandar distinto, no qué línea falló.
export function validarMinMax(e: CamposMinMax, ctx: ContextoValidacion): DatosMinMax {
  const ejercicio = ctx.porId.get(e.ejercicio_id)!;
  const donde = `${ejercicio.nombre} (${ctx.donde})`;

  if (ctx.noDisponibles.has(ejercicio.id)) throw rechazoNoDisponible(ejercicio, ctx, "");

  if (e.reps_max != null && e.reps_max < e.reps_min) {
    throw new ErrorAccionable(`${donde}: reps_max (${e.reps_max}) es menor que reps_min (${e.reps_min}).`);
  }

  // ── RIR por serie ──
  const rirPorSerie = e.rir_por_serie ?? [];
  if (rirPorSerie.length > 0 && rirPorSerie.length !== e.series) {
    throw new ErrorAccionable(
      `${donde}: rir_por_serie trae ${rirPorSerie.length} valor(es) y series es ${e.series}. Manda exactamente un RIR por serie (ej. series: 2, rir_por_serie: [1, 0]) u omite rir_por_serie para usar rir_objetivo en todas.`
    );
  }
  // rirObjetivo se sigue llenando con el de la última serie: es lo que leen
  // la doble progresión y cualquier cliente que no conozca la lista.
  const rirObjetivo = rirPorSerie.length > 0 ? rirPorSerie[rirPorSerie.length - 1] : (e.rir_objetivo ?? null);
  if (rirPorSerie.length > 0 && e.rir_objetivo != null && e.rir_objetivo !== rirObjetivo) {
    ctx.advertencias.push(
      `${donde}: rir_objetivo=${e.rir_objetivo} no coincide con el último valor de rir_por_serie (${rirObjetivo}). Manda rir_por_serie; se guardó ${rirObjetivo}.`
    );
  }

  // ── Rangos distintos por serie (Fase 2) ──
  let repsMin = e.reps_min;
  let repsMax = e.reps_max ?? null;
  let repsPorSerie: Prisma.InputJsonValue | undefined;
  const rangos = e.reps_por_serie ?? [];
  if (rangos.length > 0) {
    if (rangos.length !== e.series) {
      throw new ErrorAccionable(
        `${donde}: reps_por_serie trae ${rangos.length} rango(s) y series es ${e.series}. Manda un { min, max } por serie (ej. series: 2, reps_por_serie: [{min:4,max:6},{min:20,max:20}]).`
      );
    }
    const malo = rangos.findIndex((r) => r.max < r.min);
    if (malo >= 0) {
      throw new ErrorAccionable(`${donde}: en reps_por_serie la serie ${malo + 1} tiene max (${rangos[malo].max}) menor que min (${rangos[malo].min}).`);
    }
    // repsMin/repsMax guardan el rango de la PRIMERA serie: es la de
    // referencia para la doble progresión (§12.3).
    const primero = rangos[0];
    if (e.reps_min !== primero.min || (e.reps_max ?? e.reps_min) !== primero.max) {
      ctx.advertencias.push(
        `${donde}: reps_min/reps_max (${e.reps_min}-${e.reps_max ?? e.reps_min}) no coinciden con la primera serie de reps_por_serie (${primero.min}-${primero.max}). Se guardó el rango de la primera serie, que es el de referencia para subir carga.`
      );
    }
    repsMin = primero.min;
    repsMax = primero.max;
    repsPorSerie = rangos.map((r) => ({ min: r.min, max: r.max }));
  }

  // ── Calentamientos ──
  let calMin = e.calentamientos_min ?? null;
  let calMax = e.calentamientos_max ?? null;
  if (calMin != null && calMax == null) calMax = calMin;
  if (calMax != null && calMin == null) calMin = calMax;
  if (calMin != null && calMax != null) {
    if (calMin > calMax) {
      throw new ErrorAccionable(`${donde}: calentamientos_min (${calMin}) es mayor que calentamientos_max (${calMax}).`);
    }
    if (calMax > CALENTAMIENTOS_TOPE) {
      throw new ErrorAccionable(`${donde}: calentamientos_max es ${calMax}; el protocolo del programa llega a ${CALENTAMIENTOS_TOPE}.`);
    }
    if (calMax === 0) calMin = calMax = null; // "0" es no prescribir calentamiento
  }

  // ── Sustitutos ──
  const sustitutosIds = [...new Set(e.sustitutos ?? [])];
  if (sustitutosIds.length > 3) {
    throw new ErrorAccionable(`${donde}: sustitutos admite máximo 3 ejercicios y llegaron ${sustitutosIds.length}.`);
  }
  for (const id of sustitutosIds) {
    const s = ctx.porId.get(id);
    if (!s) {
      throw new ErrorAccionable(`${donde}: el sustituto ${id} no existe. Usa catalogo_ejercicios para resolver el nombre a un id real.`);
    }
    if (id === ejercicio.id) {
      throw new ErrorAccionable(`${donde}: un ejercicio no puede ser sustituto de sí mismo.`);
    }
    if (ctx.noDisponibles.has(id)) throw rechazoNoDisponible(s, { ...ctx, donde }, " como sustituto");
  }

  // ── Descanso en rango ──
  const descansoMaxSeg = e.descanso_max_seg ?? null;
  if (descansoMaxSeg != null) {
    if (e.descanso_seg == null) {
      throw new ErrorAccionable(`${donde}: descanso_max_seg necesita descanso_seg (el mínimo del rango, que es cuando avisa el temporizador).`);
    }
    if (descansoMaxSeg < e.descanso_seg) {
      throw new ErrorAccionable(`${donde}: descanso_max_seg (${descansoMaxSeg}) es menor que descanso_seg (${e.descanso_seg}). descanso_seg es el mínimo y descanso_max_seg el tope.`);
    }
  }

  // ── Técnica y agrupación ──
  const tecnica = e.tecnica_ultima_serie ?? null;
  if (tecnica != null && !TECNICAS_INTENSIDAD.includes(tecnica)) {
    throw new ErrorAccionable(`${donde}: tecnica_ultima_serie "${tecnica}" no existe. Opciones: ${TECNICAS_INTENSIDAD.join(", ")}.`);
  }
  const agrupacion = e.agrupacion?.trim() ? e.agrupacion.trim().toUpperCase() : null;

  // ── Restricción de reps (configurable, §10) ──
  const enSegundos = e.unidad_reps === "SEGUNDOS";
  if (ctx.repsMinimas != null && !enSegundos && ejercicio.equipo !== "PESO_CORPORAL") {
    const minimoPrescrito = rangos.length > 0 ? Math.min(...rangos.map((r) => r.min)) : repsMin;
    if (minimoPrescrito < ctx.repsMinimas) {
      ctx.advertencias.push(
        `${donde} tiene reps_min=${minimoPrescrito}, por debajo de la restricción activa de ${ctx.repsMinimas} reps mínimas (Perfil → Restricción de reps).`
      );
    }
  }

  return {
    repsMin,
    repsMax,
    rirObjetivo,
    rirPorSerie,
    repsPorSerie,
    calentamientosMin: calMin,
    calentamientosMax: calMax,
    sustitutosIds,
    descansoMaxSeg,
    esOpcional: e.es_opcional ?? false,
    tecnicaUltimaSerie: tecnica,
    agrupacion,
  };
}

// Todos los ids que una lista de ejercicios prescritos menciona, principales
// y sustitutos, para resolverlos en una sola consulta.
export function idsMencionados(ejercicios: CamposMinMax[]): string[] {
  return [...new Set(ejercicios.flatMap((e) => [e.ejercicio_id, ...(e.sustitutos ?? [])]))];
}

// Una superserie de un solo ejercicio es casi siempre una etiqueta mal
// escrita ("S1" y "S 1"): se avisa, no se rechaza.
export function advertirAgrupacionesSueltas(
  ejercicios: { agrupacion: string | null }[],
  donde: string,
  advertencias: string[]
): void {
  const cuenta = new Map<string, number>();
  for (const e of ejercicios) if (e.agrupacion) cuenta.set(e.agrupacion, (cuenta.get(e.agrupacion) ?? 0) + 1);
  for (const [g, n] of cuenta) {
    if (n < 2) advertencias.push(`${donde}: la agrupación "${g}" tiene un solo ejercicio; una superserie necesita al menos dos con la misma etiqueta.`);
  }
}

interface FilaMinMax {
  rirPorSerie: number[];
  repsPorSerie: unknown;
  calentamientosMin: number | null;
  calentamientosMax: number | null;
  sustitutosIds: string[];
  descansoMaxSeg: number | null;
  tecnicaUltimaSerie: string | null;
  agrupacion: string | null;
  esOpcional: boolean;
}

// Cómo salen estos campos hacia el coach, igual en las cuatro herramientas.
export function salidaMinMax(fila: FilaMinMax, nombres: Map<string, string>) {
  const rangos = parseRepsPorSerie(fila.repsPorSerie);
  return {
    rir_por_serie: fila.rirPorSerie,
    // Se reconstruye { min, max }: un JSONB devuelve las llaves en su propio orden.
    reps_por_serie: rangos.length > 0 ? rangos.map((r) => ({ min: r.min, max: r.max })) : null,
    calentamientos_min: fila.calentamientosMin,
    calentamientos_max: fila.calentamientosMax,
    sustitutos: fila.sustitutosIds.map((id) => ({ id, nombre: nombres.get(id) ?? null })),
    descanso_max_seg: fila.descansoMaxSeg,
    es_opcional: fila.esOpcional,
    tecnica_ultima_serie: fila.tecnicaUltimaSerie,
    agrupacion: fila.agrupacion,
  };
}
