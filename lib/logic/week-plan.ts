import { applyWeekOverride } from "./week-resolve";
import { ajustarPorSerie, parseRepsPorSerie, type RangoReps, type TecnicaIntensidad } from "./prescripcion";
import type { UnidadReps } from "@prisma/client";

// Cuánto descansar cuando la prescripción del coach no lo dice y el ejercicio
// tampoco está en la plantilla del bloque (es decir, lo metió el coach esta
// semana). Dos minutos es el descanso que usa el resto del plan.
const DESCANSO_POR_DEFECTO_SEG = 120;

interface ExerciseLite {
  id: string;
  nombre: string;
  grupoMuscularPrimario: string;
  incrementoMinimoKg: number;
  unilateral: boolean;
  videoUrl: string | null;
}

// Lo que comparten una fila de plantilla y una de prescripción semanal desde
// el Bloque 4. Vive aparte para que las dos interfaces no se desincronicen.
interface PrescripcionMinMax {
  rirPorSerie: number[];
  calentamientosMin: number | null;
  calentamientosMax: number | null;
  sustitutosIds: string[];
  descansoMaxSeg: number | null;
  tecnicaUltimaSerie: TecnicaIntensidad | null;
  repsPorSerie: unknown;
  agrupacion: string | null;
  esOpcional: boolean;
}

interface TemplateExerciseLite extends PrescripcionMinMax {
  id: string;
  exerciseId: string;
  orden: number;
  seriesObjetivo: number;
  repsMin: number;
  repsMax: number | null;
  unidadReps: UnidadReps;
  rirObjetivo: number | null;
  descansoSeg: number;
  notas: string | null;
  condicion: string | null;
  exercise: ExerciseLite;
}

interface PrescriptionLite extends PrescripcionMinMax {
  exerciseId: string;
  orden: number;
  seriesObjetivo: number;
  repsMin: number;
  repsMax: number | null;
  unidadReps: UnidadReps | null;
  rirObjetivo: number | null;
  pesoObjetivoKg: number | null;
  descansoSeg: number | null;
  nota: string | null;
  exercise: ExerciseLite;
}

interface OverrideLite {
  numeroSemana: number;
  deltaSeries: number;
  rirObjetivo: number | null;
  nota: string | null;
}

export interface PlanItem {
  // De dónde salió esta línea. La app lo usa para etiquetar el objetivo como
  // del coach en vez de presentarlo como un cálculo suyo.
  origen: "coach" | "plantilla";
  templateExerciseId: string | null;
  exerciseId: string;
  orden: number;
  seriesObjetivo: number;
  repsMin: number;
  repsMax: number | null;
  unidadReps: UnidadReps;
  rirObjetivo: number | null;
  // [] = todas las series usan rirObjetivo.
  rirPorSerie: number[];
  // [] = todas las series usan repsMin/repsMax.
  repsPorSerie: RangoReps[];
  descansoSeg: number;
  descansoMaxSeg: number | null;
  calentamientosMin: number | null;
  calentamientosMax: number | null;
  sustitutosIds: string[];
  tecnicaUltimaSerie: TecnicaIntensidad | null;
  agrupacion: string | null;
  // Sólo lo llena el coach. null = que la app calcule por doble progresión.
  pesoObjetivoKg: number | null;
  notas: string | null;
  esOpcional: boolean;
  condicion: string | null;
  exercise: ExerciseLite;
}

// Un tope de descanso sólo significa algo si queda por encima del mínimo.
function topeDescanso(descansoSeg: number, descansoMaxSeg: number | null): number | null {
  return descansoMaxSeg != null && descansoMaxSeg > descansoSeg ? descansoMaxSeg : null;
}

// Qué ejercicios toca hacer en esta sesión, esta semana.
//
// Si el coach prescribió esta (semana, plantilla), sus filas son la lista
// COMPLETA — no un parche sobre la plantilla. Es lo que le permite meter y
// sacar ejercicios sin tocar el bloque, y lo que hace que "la del coach manda"
// sea cierto y no una mezcla ambigua de dos fuentes.
//
// El WeekOverride del bloque no se aplica encima de una prescripción: el coach
// ya dijo series y RIR explícitamente, sumarle un deltaSeries encima daría un
// número que nadie pidió.
export function resolveWeekPlan(
  templateExercises: TemplateExerciseLite[],
  prescriptions: PrescriptionLite[],
  override: OverrideLite | null
): PlanItem[] {
  if (prescriptions.length > 0) {
    const porEjercicio = new Map(templateExercises.map((te) => [te.exerciseId, te]));
    return [...prescriptions]
      .sort((a, b) => a.orden - b.orden)
      .map((p) => {
        const te = porEjercicio.get(p.exerciseId);
        const descansoSeg = p.descansoSeg ?? te?.descansoSeg ?? DESCANSO_POR_DEFECTO_SEG;
        return {
          origen: "coach" as const,
          templateExerciseId: te?.id ?? null,
          exerciseId: p.exerciseId,
          orden: p.orden,
          seriesObjetivo: p.seriesObjetivo,
          repsMin: p.repsMin,
          repsMax: p.repsMax,
          // null = hereda la de la plantilla; así las prescripciones escritas
          // antes de que existiera la columna siguen mostrando las planchas en
          // segundos.
          unidadReps: p.unidadReps ?? te?.unidadReps ?? ("REPS" as UnidadReps),
          rirObjetivo: p.rirObjetivo,
          rirPorSerie: ajustarPorSerie(p.rirPorSerie, p.seriesObjetivo),
          repsPorSerie: ajustarPorSerie(parseRepsPorSerie(p.repsPorSerie), p.seriesObjetivo),
          descansoSeg,
          descansoMaxSeg: topeDescanso(descansoSeg, p.descansoMaxSeg),
          // Calentamientos, sustitutos, técnica, agrupación y opcional son
          // parte de la lista completa del coach: lo que no mandó, no aplica.
          // Heredarlos de la plantilla reviviría justo lo que quitó.
          calentamientosMin: p.calentamientosMin,
          calentamientosMax: p.calentamientosMax,
          sustitutosIds: p.sustitutosIds,
          tecnicaUltimaSerie: p.tecnicaUltimaSerie,
          agrupacion: p.agrupacion,
          pesoObjetivoKg: p.pesoObjetivoKg,
          // La nota del coach reemplaza la de la plantilla, nunca se suman:
          // dos prescripciones de semanas distintas juntas en pantalla es
          // peor que una sola, aunque esté incompleta.
          notas: p.nota,
          esOpcional: p.esOpcional,
          condicion: te?.condicion ?? null,
          exercise: p.exercise,
        };
      });
  }

  return [...templateExercises]
    .sort((a, b) => a.orden - b.orden)
    .map((te) => {
      const { seriesObjetivo, rirObjetivo } = applyWeekOverride(te.seriesObjetivo, te.rirObjetivo, override);
      // deltaSeries sobre una prescripción por serie: la serie agregada hereda
      // el último valor y la que se quita sale del final (§5.4).
      const rirPorSerie = ajustarPorSerie(te.rirPorSerie, seriesObjetivo);
      return {
        origen: "plantilla" as const,
        templateExerciseId: te.id,
        exerciseId: te.exerciseId,
        orden: te.orden,
        seriesObjetivo,
        repsMin: te.repsMin,
        repsMax: te.repsMax,
        unidadReps: te.unidadReps,
        // Con RIR por serie el del bloque es explícito serie a serie, y el RIR
        // semanal del WeekOverride (un solo número) no puede reemplazarlo sin
        // aplanarlo. rirObjetivo sigue siendo "el de la última serie".
        rirObjetivo: rirPorSerie.length > 0 ? rirPorSerie[rirPorSerie.length - 1] : rirObjetivo,
        rirPorSerie,
        repsPorSerie: ajustarPorSerie(parseRepsPorSerie(te.repsPorSerie), seriesObjetivo),
        descansoSeg: te.descansoSeg,
        descansoMaxSeg: topeDescanso(te.descansoSeg, te.descansoMaxSeg),
        calentamientosMin: te.calentamientosMin,
        calentamientosMax: te.calentamientosMax,
        sustitutosIds: te.sustitutosIds,
        tecnicaUltimaSerie: te.tecnicaUltimaSerie,
        agrupacion: te.agrupacion,
        pesoObjetivoKg: null,
        notas: te.notas,
        esOpcional: te.esOpcional,
        condicion: te.condicion,
        exercise: te.exercise,
      };
    });
}
