import { roundToIncrement } from "./round";

interface SetPerformance {
  pesoKg: number;
  reps: number;
  rir: number | null;
}

interface ObjetivoHoyParams {
  ultimaSesionSetsTrabajo: SetPerformance[];
  repsMin: number;
  repsMax: number | null;
  rirObjetivo: number | null;
  incrementoMinimoKg: number;
  // Con rangos distintos por serie (Fase 2: 1 × 4-6 y luego 1 × 20) las series
  // no comparten ni carga ni tope, así que sólo la PRIMERA es comparable entre
  // sesiones: es la de referencia. repsMin/repsMax ya traen su rango.
  soloPrimeraSerie?: boolean;
  // RIR prescrito serie a serie (ej. [1, 0]). Cada serie se mide contra el
  // suyo: con un solo número (el de la última, 0) la primera serie a RIR 1
  // nunca "alcanzaba el objetivo" y la carga no subía aunque todo se cumpliera.
  rirPorSerie?: number[];
}

export interface ObjetivoHoy {
  pesoSugerido: number | null;
  repsSugeridas: number | null;
  texto: string;
}

// Doble progresión, §6.1. Evaluates the last logged session's work sets for
// this exercise against the target reps/RIR to decide whether to push
// weight or reps next.
export function calcObjetivoHoy(params: ObjetivoHoyParams): ObjetivoHoy {
  const { repsMin, repsMax, rirObjetivo, incrementoMinimoKg } = params;
  const ultimaSesionSetsTrabajo = params.soloPrimeraSerie
    ? params.ultimaSesionSetsTrabajo.slice(0, 1)
    : params.ultimaSesionSetsTrabajo;

  if (ultimaSesionSetsTrabajo.length === 0) {
    return {
      pesoSugerido: null,
      repsSugeridas: null,
      // Sin historial no hay peso que sugerir — y en la semana de
      // calibración eso es intencional (el plan delega la elección al
      // atleta), no un dato faltante. Decirlo explícito evita que se lea
      // como un vacío/bug.
      texto:
        rirObjetivo != null
          ? `Sin peso asignado — empieza ligero y anota lo que uses (RIR objetivo ${rirObjetivo})`
          : "Sin peso asignado — empieza ligero y anota lo que uses",
    };
  }

  const objetivoReps = repsMax ?? repsMin;
  // Redondeado por si el valor guardado trae ruido de punto flotante (p.ej.
  // una conversión desde lb) — nunca debe mostrarse un peso sin limpiar.
  const ultimoPeso = Math.round(ultimaSesionSetsTrabajo[ultimaSesionSetsTrabajo.length - 1].pesoKg * 100) / 100;

  const rirDe = (i: number): number | null => {
    const lista = params.rirPorSerie;
    if (lista && lista.length > 0) return lista[Math.min(i, lista.length - 1)];
    return rirObjetivo;
  };
  const todasAlcanzaronObjetivo = ultimaSesionSetsTrabajo.every((s, i) => {
    const rir = rirDe(i);
    return s.reps >= objetivoReps && (rir == null || (s.rir ?? 99) <= rir);
  });

  if (todasAlcanzaronObjetivo) {
    const pesoSugerido = roundToIncrement(ultimoPeso * 1.05, incrementoMinimoKg);
    return {
      pesoSugerido,
      repsSugeridas: repsMin,
      texto: `Sube a ${pesoSugerido} kg × ${repsMin}`,
    };
  }

  const mejorRepsPrevia = Math.max(...ultimaSesionSetsTrabajo.map((s) => s.reps));
  const repsSugeridas = mejorRepsPrevia + 1;
  return {
    pesoSugerido: ultimoPeso,
    repsSugeridas,
    texto: `${ultimoPeso} kg × ${repsSugeridas} (una más que la vez pasada)`,
  };
}
