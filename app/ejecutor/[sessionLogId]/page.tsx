"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { ExecutorHeader } from "@/components/ejecutor/ExecutorHeader";
import { AccordionExerciseItem, type SetPatch } from "@/components/ejecutor/AccordionExerciseItem";
import { RestTimer } from "@/components/ejecutor/RestTimer";
import { MolestiaSheet } from "@/components/ejecutor/MolestiaSheet";
import { ExerciseActionsSheet, type OrigenSustitucion } from "@/components/ejecutor/ExerciseActionsSheet";
import { MotivoSustitucionSheet } from "@/components/ejecutor/MotivoSustitucionSheet";
import type { EleccionEquivalencia } from "@/components/shared/EquivalenciaChat";
import { guardarEquivalencia, type MotivoEquivalencia } from "@/lib/db/equivalencias";
import { ajustarPorSerie, DROP_SET_MAX_BAJADAS } from "@/lib/logic/prescripcion";
import { esSerieDeTrabajo } from "@/lib/logic/volumen";
import { SessionCloseSheet, type PRSummaryItem } from "@/components/ejecutor/SessionCloseSheet";
import { DiscardSessionSheet } from "@/components/ejecutor/DiscardSessionSheet";
import { Button } from "@/components/ui/button";
import { getSessionLog, saveSessionLog, discardSession, toWire as sessionToWire } from "@/lib/db/sessionLogs";
import { listSetLogsForSession, saveSetLog, deleteSetLog } from "@/lib/db/setLogs";
import { getSessionContext, saveSessionContext } from "@/lib/db/sessionContext";
import { getRestTimer, startRestTimer } from "@/lib/db/restTimer";
import { totalPausedMs, startPause, endActivePause, getActivePauseStartedAt } from "@/lib/db/pauses";
import { requestNotificationPermission } from "@/lib/notify";
import { unlockAudio } from "@/lib/audio";
import { triggerFlush } from "@/lib/sync/flush";
import { useWakeLock } from "@/lib/hooks/useWakeLock";
import type {
  SessionLogRecord,
  SetLogRecord,
  SessionContextRecord,
  RestTimerRecord,
  ExerciseContext,
  EjercicioOpcion,
  TipoSet,
} from "@/lib/db/types";

interface PageProps {
  params: Promise<{ sessionLogId: string }>;
}

function esCalentamiento(exercise: ExerciseContext): boolean {
  return exercise.notas?.toLowerCase().startsWith("calentamiento") ?? false;
}

// Una sustitución hecha en el ejecutor que todavía no tiene motivo: es lo que
// alimenta la pregunta "¿Por qué?" y, si se contesta, la equivalencia.
interface MotivoPendiente {
  origenId: string;
  origenNombre: string;
  sustitutoId: string | null;
  sustitutoNombre: string | null;
  via: OrigenSustitucion["via"];
  preguntaUsuario?: string;
  respuestaIa?: string;
  propuestaFueraCatalogo?: string | null;
}

// Ejercicios consecutivos con la misma `agrupacion` forman una superserie
// (Bloque 4, §12): se muestran juntos y el descanso corre sólo tras el último.
function agruparSuperseries(exercises: ExerciseContext[]): { agrupacion: string | null; items: ExerciseContext[] }[] {
  const grupos: { agrupacion: string | null; items: ExerciseContext[] }[] = [];
  for (const ex of exercises) {
    const ultimo = grupos[grupos.length - 1];
    if (ex.agrupacion && ultimo && ultimo.agrupacion === ex.agrupacion) ultimo.items.push(ex);
    else grupos.push({ agrupacion: ex.agrupacion ?? null, items: [ex] });
  }
  return grupos;
}

export default function EjecutorPage({ params }: PageProps) {
  const { sessionLogId } = use(params);
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [sessionLog, setSessionLog] = useState<SessionLogRecord | null>(null);
  const [context, setContext] = useState<SessionContextRecord | null>(null);
  const [setLogs, setSetLogs] = useState<SetLogRecord[]>([]);
  const [restTimer, setRestTimer] = useState<RestTimerRecord | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingSetId, setEditingSetId] = useState<string | null>(null);
  const [pausedMs, setPausedMs] = useState(0);
  const [pauseStartedAtMs, setPauseStartedAtMs] = useState<number | null>(null);
  const [molestiaTargetId, setMolestiaTargetId] = useState<string | null>(null);
  const [actionsTargetId, setActionsTargetId] = useState<string | null>(null);
  const [actionsMode, setActionsMode] = useState<"menu" | "agregar">("menu");
  const [closeOpen, setCloseOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [closed, setClosed] = useState(false);
  const [prs, setPrs] = useState<PRSummaryItem[] | "pending">([]);
  const [motivoPendiente, setMotivoPendiente] = useState<MotivoPendiente | null>(null);

  useWakeLock(!loading && !closed);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [sl, ctx, sets, timer, pm, pauseStart] = await Promise.all([
        getSessionLog(sessionLogId),
        getSessionContext(sessionLogId),
        listSetLogsForSession(sessionLogId),
        getRestTimer(sessionLogId),
        totalPausedMs(sessionLogId),
        getActivePauseStartedAt(sessionLogId),
      ]);
      if (cancelled) return;
      if (!sl || !ctx) {
        router.replace("/hoy");
        return;
      }
      setSessionLog(sl);
      setContext(ctx);
      setSetLogs(sets);
      setRestTimer(timer ?? null);
      setPausedMs(pm);
      setPauseStartedAtMs(pauseStart);
      setLoading(false);
      void requestNotificationPermission();

      // Abre de una vez el primer ejercicio de rutina sin completar —
      // nada que tocar para empezar a registrar.
      const rutina = ctx.exercises.filter((e) => !esCalentamiento(e));
      // Sólo cuentan las series de trabajo (un calentamiento registrado no
      // "empieza" el ejercicio) y un opcional no es lo primero que se abre.
      const primeraIncompleta = rutina.find(
        (e) =>
          !e.esOpcional &&
          sets.filter((s) => s.exerciseId === e.exerciseId && esSerieDeTrabajo(s.tipo)).length < e.seriesObjetivo
      );
      setExpandedId((primeraIncompleta ?? rutina[0])?.exerciseId ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionLogId, router]);

  const { calentamiento, rutina, gruposRutina } = useMemo(() => {
    const exercises = context?.exercises ?? [];
    const rutina = exercises.filter((e) => !esCalentamiento(e));
    return {
      calentamiento: exercises.filter(esCalentamiento),
      rutina,
      gruposRutina: agruparSuperseries(rutina),
    };
  }, [context]);

  const setsByExercise = useMemo(() => {
    const map = new Map<string, SetLogRecord[]>();
    for (const s of setLogs) {
      const arr = map.get(s.exerciseId) ?? [];
      arr.push(s);
      map.set(s.exerciseId, arr);
    }
    return map;
  }, [setLogs]);

  // Lo último que se sabe de las series, legible desde un callback sin
  // esperar al siguiente render, y el candado de "se está guardando una".
  // Sin esto dos toques seguidos en Confirmar calculaban los dos sobre la
  // misma lista: dos series con el mismo número, o una tercera bajada.
  const setLogsRef = useRef<SetLogRecord[]>([]);
  useEffect(() => {
    setLogsRef.current = setLogs;
  }, [setLogs]);
  const guardandoSerie = useRef(false);

  // Lo que sigue a una serie terminada (con su técnica, si la trae): pasar al
  // siguiente ejercicio de la superserie, o descansar si era el último.
  const avanzarODescansar = useCallback(
    async (exercise: ExerciseContext, series: SetLogRecord[]) => {
      if (!sessionLog) return;
      const grupo = exercise.agrupacion
        ? (gruposRutina.find((g) => g.items.some((e) => e.exerciseId === exercise.exerciseId))?.items ?? [])
        : [];
      const pendiente = (e: ExerciseContext) =>
        series.filter((s) => s.exerciseId === e.exerciseId && esSerieDeTrabajo(s.tipo)).length < e.seriesObjetivo;
      const posicion = grupo.findIndex((e) => e.exerciseId === exercise.exerciseId);
      const siguienteDelGrupo = grupo.slice(posicion + 1).find(pendiente);

      // Superserie: mientras quede otro ejercicio del grupo en esta vuelta no
      // hay descanso — se pasa directo a él.
      if (grupo.length > 1 && siguienteDelGrupo) {
        setExpandedId(siguienteDelGrupo.exerciseId);
        return;
      }

      const timer: RestTimerRecord = {
        sessionLogId: sessionLog.id,
        exerciseId: exercise.exerciseId,
        templateExerciseId: exercise.templateExerciseId,
        startedAt: Date.now(),
        durationSec: exercise.descansoSeg,
        maxSec: exercise.descansoMaxSeg ?? null,
        status: "running",
      };
      await startRestTimer(timer);
      setRestTimer(timer);
      // Fin de la vuelta: la siguiente arranca en el primero del grupo que
      // todavía tenga series.
      const primeroPendiente = grupo.find(pendiente);
      if (grupo.length > 1 && primeroPendiente) setExpandedId(primeroPendiente.exerciseId);
    },
    [sessionLog, gruposRutina]
  );

  const handleConfirm = useCallback(
    async (
      exercise: ExerciseContext,
      input: { pesoKg: number; reps: number; rir: number | null },
      tipoPedido?: TipoSet
    ) => {
      if (!sessionLog || guardandoSerie.current) return;
      guardandoSerie.current = true;
      try {
      unlockAudio();

      const setLogs = setLogsRef.current;
      const now = new Date();
      const id = crypto.randomUUID();
      const confirmedForExercise = setLogs.filter((s) => s.exerciseId === exercise.exerciseId);
      // Los ejercicios de la sección "Calentamiento" sólo registran
      // calentamiento. En la rutina el tipo lo decide quién llama: serie de
      // trabajo (por defecto), calentamiento prescrito o bajada de drop set.
      const isCalentamiento = esCalentamiento(exercise);
      const tipo: TipoSet = isCalentamiento ? "CALENTAMIENTO" : (tipoPedido ?? "TRABAJO");
      // Cada clase se numera por separado: la "serie 1" del historial es la
      // primera de trabajo aunque haya habido tres calentamientos antes.
      const deLaClase = confirmedForExercise.filter((s) =>
        tipo === "TRABAJO" ? esSerieDeTrabajo(s.tipo) : s.tipo === tipo
      );
      if (tipo === "DROPSET" && deLaClase.length >= DROP_SET_MAX_BAJADAS) return;
      // Máximo + 1 y no "cuántas hay + 1": tras borrar una serie intermedia,
      // contar reutilizaba un número que seguía ocupado.
      const numeroSerie = deLaClase.reduce((max, s) => Math.max(max, s.numeroSerie), 0) + 1;
      const record: SetLogRecord = {
        id,
        sessionLogId: sessionLog.id,
        exerciseId: exercise.exerciseId,
        numeroSerie,
        pesoKg: input.pesoKg,
        reps: input.reps,
        rir: input.rir,
        tipo,
        completadaEn: now,
        descansoRealSeg: null,
        notas: null,
        molestiaFlag: false,
        molestiaZona: null,
        molestiaNivel1a10: null,
        version: 1,
      };

      const lastOverall = [...setLogs].sort((a, b) => b.completadaEn.getTime() - a.completadaEn.getTime())[0];

      await saveSetLog(record);
      let nextSetLogs = [...setLogs, record];

      if (lastOverall) {
        const descansoRealSeg = Math.round((now.getTime() - lastOverall.completadaEn.getTime()) / 1000);
        const updatedLast = { ...lastOverall, descansoRealSeg };
        await saveSetLog(updatedLast);
        nextSetLogs = nextSetLogs.map((s) => (s.id === updatedLast.id ? updatedLast : s));
      }
      setSetLogs(nextSetLogs);

      setLogsRef.current = nextSetLogs;

      // El descanso (o el paso al siguiente ejercicio de la superserie) viene
      // después de TERMINAR la serie, y una serie con técnica de intensidad no
      // termina al confirmarla: faltan las bajadas, las reps extra o la pausa.
      // En ese caso espera al "Listo" de la técnica (handleTecnicaTerminada) o
      // a la última bajada del drop set.
      if (tipo === "TRABAJO") {
        const hechas = nextSetLogs.filter(
          (s) => s.exerciseId === exercise.exerciseId && esSerieDeTrabajo(s.tipo)
        ).length;
        const tecnicaPendiente = exercise.tecnicaUltimaSerie != null && hechas === exercise.seriesObjetivo;
        if (!tecnicaPendiente) await avanzarODescansar(exercise, nextSetLogs);
      } else if (tipo === "DROPSET" && deLaClase.length + 1 >= DROP_SET_MAX_BAJADAS) {
        await avanzarODescansar(exercise, nextSetLogs);
      }

      void triggerFlush();
      } finally {
        guardandoSerie.current = false;
      }
    },
    [sessionLog, avanzarODescansar]
  );

  // "Listo" en la técnica de intensidad: ahora sí terminó la serie.
  const handleTecnicaTerminada = useCallback(
    (exercise: ExerciseContext) => void avanzarODescansar(exercise, setLogsRef.current),
    [avanzarODescansar]
  );

  // Corrige una serie ya confirmada. Lo usan el formulario de edición y la
  // técnica de intensidad (reps extra, segundos de pausa), que escribe sobre
  // la última serie sin abrir ese formulario.
  const handlePatchSet = useCallback(
    async (id: string, patch: SetPatch) => {
      const target = setLogs.find((s) => s.id === id);
      if (!target) return;
      const updated: SetLogRecord = { ...target, ...patch, version: target.version + 1 };
      await saveSetLog(updated);
      setLogsRef.current = setLogsRef.current.map((s) => (s.id === id ? updated : s));
      setSetLogs((prev) => prev.map((s) => (s.id === id ? updated : s)));
      void triggerFlush();
    },
    [setLogs]
  );

  const handleSaveEdit = useCallback(
    async (id: string, patch: SetPatch) => {
      await handlePatchSet(id, patch);
      setEditingSetId(null);
    },
    [handlePatchSet]
  );

  const handleDeleteSet = useCallback(
    async (id: string) => {
      if (!sessionLog) return;
      await deleteSetLog(id, sessionLog.id, true);
      setSetLogs((prev) => prev.filter((s) => s.id !== id));
      setEditingSetId(null);
      void triggerFlush();
    },
    [sessionLog]
  );

  async function handleTogglePause() {
    if (!sessionLog) return;
    if (pauseStartedAtMs !== null) {
      await endActivePause(sessionLog.id);
      setPausedMs(await totalPausedMs(sessionLog.id));
      setPauseStartedAtMs(null);
    } else {
      await startPause(sessionLog.id);
      setPauseStartedAtMs(Date.now());
    }
  }

  async function patchExercise(exerciseId: string, patch: Partial<ExerciseContext>) {
    if (!context) return;
    const updatedExercises = context.exercises.map((e) => (e.exerciseId === exerciseId ? { ...e, ...patch } : e));
    const updatedContext = { ...context, exercises: updatedExercises };
    setContext(updatedContext);
    await saveSessionContext(updatedContext);
  }

  async function handleMolestiaSubmit(zona: string, nivel: number, nota: string) {
    if (!sessionLog) return;
    const exercise = context?.exercises.find((e) => e.exerciseId === molestiaTargetId);
    const setsForExercise = molestiaTargetId ? setsByExercise.get(molestiaTargetId) ?? [] : [];

    if (exercise && setsForExercise.length > 0) {
      const last = setsForExercise[setsForExercise.length - 1];
      const updated: SetLogRecord = {
        ...last,
        molestiaFlag: true,
        molestiaZona: zona,
        molestiaNivel1a10: nivel,
        notas: nota || last.notas,
      };
      await saveSetLog(updated);
      setSetLogs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    } else {
      const notaTexto = `Molestia${exercise ? ` (${exercise.nombre})` : ""}: ${zona}, nivel ${nivel}${nota ? " — " + nota : ""}`;
      const updated: SessionLogRecord = {
        ...sessionLog,
        notas: [sessionLog.notas, notaTexto].filter(Boolean).join("\n"),
      };
      await saveSessionLog(updated);
      setSessionLog(updated);
    }
    void triggerFlush();
  }

  function handleSustituir(newExercise: EjercicioOpcion, origen: OrigenSustitucion) {
    const target = context?.exercises.find((e) => e.exerciseId === actionsTargetId);
    if (!target || !actionsTargetId) return;
    // El ejecutor identifica cada renglón por ejercicio: sustituir por uno
    // que ya está en la sesión mezclaría las series de los dos.
    if (context?.exercises.some((e) => e.exerciseId === newExercise.id)) return;

    // El "origen" de la equivalencia es el ejercicio PRESCRITO, aunque este
    // renglón ya se haya sustituido una vez (opción 1 ocupada → opción 2).
    const prescrito = target.sustituidoDe ?? { id: target.exerciseId, nombre: target.nombre };
    const regresaAlPrescrito = newExercise.id === prescrito.id;

    const delSustituto: Partial<ExerciseContext> = {
      exerciseId: newExercise.id,
      nombre: newExercise.nombre,
      grupoMuscularPrimario: newExercise.grupoMuscularPrimario,
      incrementoMinimoKg: newExercise.incrementoMinimoKg,
      videoUrl: newExercise.videoUrl ?? null,
      unilateral: newExercise.unilateral ?? false,
      objetivoHoy: { pesoSugerido: null, repsSugeridas: null, texto: "Ejercicio sustituido — sesión de calibración" },
      desempenoAnterior: [],
      sustituidoDe: regresaAlPrescrito ? null : prescrito,
      sustitutos: (target.sustitutos ?? []).filter((s) => s.id !== newExercise.id),
      calentamientosSaltados: 0,
    };

    const hechas = setLogs.filter((s) => s.exerciseId === target.exerciseId && esSerieDeTrabajo(s.tipo)).length;
    if (hechas > 0 && context) {
      // Ya hay series de trabajo en este ejercicio (la máquina se ocupó a
      // media vuelta). Esas series son de ESE ejercicio: su renglón se queda,
      // cerrado en lo que se hizo, y el sustituto entra debajo con las series
      // que faltan. Reemplazar el renglón las dejaba huérfanas: desaparecían
      // de la pantalla y el volumen perdía su "por lado".
      const restantes = Math.max(1, target.seriesObjetivo - hechas);
      const cerrado: ExerciseContext = {
        ...target,
        seriesObjetivo: hechas,
        rirPorSerie: target.rirPorSerie?.slice(0, hechas),
        repsPorSerie: target.repsPorSerie?.slice(0, hechas),
        tecnicaUltimaSerie: null,
        sustitutos: [],
      };
      const nuevo: ExerciseContext = {
        ...target,
        ...delSustituto,
        seriesObjetivo: restantes,
        rirPorSerie: target.rirPorSerie?.slice(hechas),
        repsPorSerie: target.repsPorSerie?.slice(hechas),
        // Ya se calentó con el ejercicio anterior.
        calentamientosMin: null,
        calentamientosMax: null,
      };
      const updatedContext = {
        ...context,
        exercises: context.exercises.flatMap((e) => (e.exerciseId === target.exerciseId ? [cerrado, nuevo] : [e])),
      };
      setContext(updatedContext);
      void saveSessionContext(updatedContext);
      setExpandedId(newExercise.id);
    } else {
      void patchExercise(actionsTargetId, delSustituto);
      if (expandedId === actionsTargetId) setExpandedId(newExercise.id);
    }

    if (!regresaAlPrescrito) {
      setMotivoPendiente({
        origenId: prescrito.id,
        origenNombre: prescrito.nombre,
        sustitutoId: newExercise.id,
        sustitutoNombre: newExercise.nombre,
        via: origen.via,
        preguntaUsuario: origen.preguntaUsuario,
        respuestaIa: origen.respuestaIa,
      });
    }
  }

  // La IA propuso algo que no está en el catálogo: no hay con qué sustituir en
  // la sesión, pero la decisión se le anota al coach (con su motivo).
  function handleFueraDeCatalogo(eleccion: EleccionEquivalencia) {
    const target = context?.exercises.find((e) => e.exerciseId === actionsTargetId);
    if (!target) return;
    const prescrito = target.sustituidoDe ?? { id: target.exerciseId, nombre: target.nombre };
    setMotivoPendiente({
      origenId: prescrito.id,
      origenNombre: prescrito.nombre,
      sustitutoId: null,
      sustitutoNombre: null,
      via: "CHAT_IA",
      preguntaUsuario: eleccion.preguntaUsuario,
      respuestaIa: eleccion.respuestaIa,
      propuestaFueraCatalogo: eleccion.propuestaFueraCatalogo,
    });
  }

  async function handleMotivo(motivo: MotivoEquivalencia) {
    const pendiente = motivoPendiente;
    setMotivoPendiente(null);
    if (!pendiente || !sessionLog) return;
    await guardarEquivalencia({
      exerciseOrigenId: pendiente.origenId,
      exerciseSustitutoId: pendiente.sustitutoId,
      motivo,
      origen: pendiente.via === "CHAT_IA" ? "CHAT_IA" : "SUSTITUCION_MANUAL",
      preguntaUsuario: pendiente.preguntaUsuario ?? null,
      respuestaIa: pendiente.respuestaIa ?? null,
      propuestaFueraCatalogo: pendiente.propuestaFueraCatalogo ?? null,
      sessionLogId: sessionLog.id,
    });
    void triggerFlush();
  }

  async function handleAgregarEjercicio(newExercise: EjercicioOpcion) {
    if (!context) return;
    if (context.exercises.some((e) => e.exerciseId === newExercise.id)) return;
    const added: ExerciseContext = {
      templateExerciseId: null,
      exerciseId: newExercise.id,
      nombre: newExercise.nombre,
      grupoMuscularPrimario: newExercise.grupoMuscularPrimario,
      notas: null,
      seriesObjetivo: 3,
      repsMin: 8,
      repsMax: 12,
      unidadReps: "REPS",
      rirObjetivo: null,
      descansoSeg: 90,
      incrementoMinimoKg: newExercise.incrementoMinimoKg,
      condicion: null,
      esOpcional: true,
      videoUrl: newExercise.videoUrl ?? null,
      unilateral: newExercise.unilateral ?? false,
      objetivoHoy: { pesoSugerido: null, repsSugeridas: null, texto: "Ejercicio agregado — sesión de calibración" },
      desempenoAnterior: [],
    };
    const updatedContext = { ...context, exercises: [...context.exercises, added] };
    setContext(updatedContext);
    await saveSessionContext(updatedContext);
    setExpandedId(added.exerciseId);
  }

  function handleAgregarSerie() {
    const exercise = context?.exercises.find((e) => e.exerciseId === actionsTargetId);
    if (!exercise) return;
    void patchExercise(exercise.exerciseId, cambioDeSeries(exercise, exercise.seriesObjetivo + 1));
  }

  function handleQuitarSerie() {
    const exercise = context?.exercises.find((e) => e.exerciseId === actionsTargetId);
    if (!exercise) return;
    void patchExercise(exercise.exerciseId, cambioDeSeries(exercise, Math.max(0, exercise.seriesObjetivo - 1)));
  }

  // Mover el número de series arrastra la prescripción por serie: la serie
  // agregada hereda el último RIR/rango y la que se quita sale del final.
  function cambioDeSeries(exercise: ExerciseContext, series: number): Partial<ExerciseContext> {
    return {
      seriesObjetivo: series,
      ...(exercise.rirPorSerie ? { rirPorSerie: ajustarPorSerie(exercise.rirPorSerie, series) } : {}),
      ...(exercise.repsPorSerie ? { repsPorSerie: ajustarPorSerie(exercise.repsPorSerie, series) } : {}),
    };
  }

  const summary = useMemo(() => {
    const nonWarmup = setLogs.filter((s) => s.tipo !== "CALENTAMIENTO");
    const porId = new Map((context?.exercises ?? []).map((e) => [e.exerciseId, e]));
    // Unilateral: se registró un lado, el trabajo real es el doble (§8.3).
    const volumenTotalKg = nonWarmup.reduce(
      (sum, s) => sum + s.pesoKg * s.reps * (porId.get(s.exerciseId)?.unilateral ? 2 : 1),
      0
    );
    // Series de trabajo: las bajadas de un drop set suman volumen pero no son
    // una serie más del plan.
    const trabajo = setLogs.filter((s) => esSerieDeTrabajo(s.tipo));
    // Lo planeado es la rutina (la sección de calentamiento nunca registra
    // series de trabajo) y un opcional sin tocar no deja la sesión incompleta.
    const seriesPlaneadas = rutina
      .filter((e) => !e.esOpcional || trabajo.some((s) => s.exerciseId === e.exerciseId))
      .reduce((sum, e) => sum + e.seriesObjetivo, 0);
    const startMs = sessionLog?.iniciadaEn.getTime() ?? Date.now();
    const duracionMin = Math.max(0, Math.round((Date.now() - startMs - pausedMs) / 60000));
    return {
      duracionMin,
      volumenTotalKg,
      seriesCompletadas: trabajo.length,
      seriesPlaneadas,
    };
  }, [setLogs, context, rutina, sessionLog, pausedMs]);

  async function handleFinalizar(recuperacionPct: number | null, nota: string) {
    if (!sessionLog) return;
    const finalizadaEn = new Date();
    const duracionActivaSeg = Math.max(
      0,
      Math.round((finalizadaEn.getTime() - sessionLog.iniciadaEn.getTime() - pausedMs) / 1000)
    );
    const updated: SessionLogRecord = {
      ...sessionLog,
      estado: "COMPLETADA",
      finalizadaEn,
      duracionActivaSeg,
      recuperacionPct,
      notas: nota ? [sessionLog.notas, nota].filter(Boolean).join("\n") : sessionLog.notas,
    };
    await saveSessionLog(updated);
    setSessionLog(updated);
    setClosed(true);
    setPrs("pending");

    if (typeof navigator !== "undefined" && navigator.onLine) {
      try {
        const res = await fetch(`/api/sessions/${updated.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(sessionToWire(updated)),
        });
        if (res.ok) {
          const data = await res.json();
          const items: PRSummaryItem[] = (data.prs ?? []).map(
            (p: { exerciseId: string; tipo: string; valor: number }) => ({
              exerciseNombre:
                context?.exercises.find((e) => e.exerciseId === p.exerciseId)?.nombre ?? "Ejercicio",
              tipo: p.tipo,
              valor: p.valor,
            })
          );
          setPrs(items);
        } else {
          setPrs([]);
        }
      } catch {
        setPrs([]);
      }
    } else {
      setPrs([]);
    }

    void triggerFlush();
  }

  async function handleDescartar() {
    if (!sessionLog) return;
    await discardSession(sessionLog.id);
    void triggerFlush();
    // `replace`, no `push`: la sesión ya no existe, así que volver atrás al
    // ejecutor sólo encontraría un contexto vacío y rebotaría a Hoy igual.
    router.replace("/hoy");
  }

  function openActionsFor(exerciseId: string) {
    setActionsTargetId(exerciseId);
    setActionsMode("menu");
  }

  function openAgregarEjercicio() {
    setActionsTargetId(null);
    setActionsMode("agregar");
  }

  if (loading || !context || !sessionLog) {
    return <div className="min-h-screen bg-background" />;
  }

  const totalExercises = context.exercises.length;

  if (totalExercises === 0) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center">
        <p className="text-lg font-semibold">Sesión libre</p>
        <p className="text-sm text-muted">Agrega tu primer ejercicio para empezar a registrar series.</p>
        <Button size="lg" onClick={openAgregarEjercicio}>
          Agregar ejercicio
        </Button>
        <button onClick={() => setDiscardOpen(true)} className="text-sm text-muted underline">
          Descartar entrenamiento
        </button>
        <DiscardSessionSheet
          open={discardOpen}
          onOpenChange={setDiscardOpen}
          seriesRegistradas={setLogs.length}
          onDescartar={handleDescartar}
        />
        <ExerciseActionsSheet
          open={actionsMode === "agregar"}
          onOpenChange={(open) => !open && setActionsMode("menu")}
          initialMode="agregar"
          idsEnSesion={[]}
          onSustituir={handleSustituir}
          onAgregarEjercicio={handleAgregarEjercicio}
          onAgregarSerie={handleAgregarSerie}
          onQuitarSerie={handleQuitarSerie}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-32">
      <div className="sticky top-0 z-20">
        <ExecutorHeader
          nombreSesion={context.nombreSesion}
          iniciadaEnMs={sessionLog.iniciadaEn.getTime()}
          pausedMs={pausedMs}
          pauseStartedAtMs={pauseStartedAtMs}
          seriesCompletadas={summary.seriesCompletadas}
          seriesPlaneadas={summary.seriesPlaneadas}
          onTogglePause={handleTogglePause}
        />
        {restTimer && restTimer.status === "running" && (
          <div className="border-b border-border bg-background p-3">
            <RestTimer sessionLogId={sessionLog.id} timer={restTimer} onChange={setRestTimer} />
          </div>
        )}
      </div>

      <div className="mx-auto flex max-w-lg flex-col gap-5 p-4">
        {calentamiento.length > 0 && (
          <div className="flex flex-col gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Calentamiento</h2>
            {calentamiento.map((ex) => (
              <AccordionExerciseItem
                key={ex.exerciseId}
                exercise={ex}
                confirmedSets={setsByExercise.get(ex.exerciseId) ?? []}
                isCalentamiento
                expanded={expandedId === ex.exerciseId}
                onToggleExpand={() => setExpandedId((cur) => (cur === ex.exerciseId ? null : ex.exerciseId))}
                editingSetId={editingSetId}
                onStartEditSet={setEditingSetId}
                onCancelEditSet={() => setEditingSetId(null)}
                onSaveEditSet={handleSaveEdit}
                onPatchSet={handlePatchSet}
                onDeleteSet={handleDeleteSet}
                onConfirmSet={(input, tipo) => handleConfirm(ex, input, tipo)}
                onSaltarCalentamientos={() => {}}
                onMolestia={() => setMolestiaTargetId(ex.exerciseId)}
                onAbrirAcciones={() => openActionsFor(ex.exerciseId)}
              />
            ))}
          </div>
        )}

        <div className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Rutina</h2>
          {gruposRutina.map((grupo) => {
            const items = grupo.items.map((ex) => (
              <AccordionExerciseItem
                key={ex.exerciseId}
                exercise={ex}
                confirmedSets={setsByExercise.get(ex.exerciseId) ?? []}
                isCalentamiento={false}
                expanded={expandedId === ex.exerciseId}
                onToggleExpand={() => setExpandedId((cur) => (cur === ex.exerciseId ? null : ex.exerciseId))}
                editingSetId={editingSetId}
                onStartEditSet={setEditingSetId}
                onCancelEditSet={() => setEditingSetId(null)}
                onSaveEditSet={handleSaveEdit}
                onPatchSet={handlePatchSet}
                onDeleteSet={handleDeleteSet}
                onConfirmSet={(input, tipo) => handleConfirm(ex, input, tipo)}
                onSaltarCalentamientos={(saltados) =>
                  void patchExercise(ex.exerciseId, { calentamientosSaltados: saltados })
                }
                onTecnicaTerminada={() => handleTecnicaTerminada(ex)}
                onMolestia={() => setMolestiaTargetId(ex.exerciseId)}
                onAbrirAcciones={() => openActionsFor(ex.exerciseId)}
              />
            ));
            // Un solo ejercicio con etiqueta no es superserie: se pinta normal.
            if (!grupo.agrupacion || grupo.items.length < 2) return items;
            return (
              <div
                key={`grupo-${grupo.items[0].exerciseId}`}
                className="flex flex-col gap-2 rounded-3xl border border-primary/30 bg-primary/5 p-2"
              >
                <p className="px-2 pt-1 text-xs font-semibold uppercase tracking-wide text-primary">
                  Superserie {grupo.agrupacion}
                  <span className="ml-1 font-normal normal-case tracking-normal text-muted">
                    · sin descanso entre ejercicios; descansa al terminar el último
                  </span>
                </p>
                {items}
              </div>
            );
          })}

          <button
            onClick={openAgregarEjercicio}
            className="flex h-11 items-center justify-center gap-2 rounded-xl border border-dashed border-border text-sm font-medium text-muted"
          >
            <Plus className="size-4" />
            Agregar ejercicio
          </button>
        </div>

        <Button size="lg" variant="outline" onClick={() => setCloseOpen(true)}>
          Finalizar sesión
        </Button>

        <button
          onClick={() => setDiscardOpen(true)}
          className="mx-auto py-2 text-sm text-muted underline"
        >
          Descartar entrenamiento
        </button>
      </div>

      <MolestiaSheet
        open={molestiaTargetId !== null}
        onOpenChange={(open) => !open && setMolestiaTargetId(null)}
        onSubmit={handleMolestiaSubmit}
      />

      <ExerciseActionsSheet
        open={actionsTargetId !== null || actionsMode === "agregar"}
        onOpenChange={(open) => {
          if (!open) {
            setActionsTargetId(null);
            setActionsMode("menu");
          }
        }}
        initialMode={actionsMode}
        exercise={context.exercises.find((e) => e.exerciseId === actionsTargetId) ?? null}
        sessionTemplateId={context.sessionTemplateId}
        idsEnSesion={context.exercises.map((e) => e.exerciseId)}
        onSustituir={handleSustituir}
        onFueraDeCatalogo={handleFueraDeCatalogo}
        onAgregarEjercicio={handleAgregarEjercicio}
        onAgregarSerie={handleAgregarSerie}
        onQuitarSerie={handleQuitarSerie}
      />

      <MotivoSustitucionSheet
        open={motivoPendiente !== null}
        origenNombre={motivoPendiente?.origenNombre ?? ""}
        sustitutoNombre={motivoPendiente?.sustitutoNombre ?? null}
        onElegir={handleMotivo}
        onOmitir={() => setMotivoPendiente(null)}
      />

      <DiscardSessionSheet
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        seriesRegistradas={setLogs.length}
        onDescartar={handleDescartar}
      />

      <SessionCloseSheet
        open={closeOpen}
        onOpenChange={setCloseOpen}
        summary={summary}
        prs={prs}
        closed={closed}
        onFinalizar={handleFinalizar}
        onDone={() => router.replace("/hoy")}
      />
    </div>
  );
}
