"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, Plus, SlidersHorizontal } from "lucide-react";
import { DesempenoAnterior } from "./DesempenoAnterior";
import { ConfirmedSetRow, EditableSetForm, SetInputRow } from "./SetRow";
import { CalentamientosPrescritos } from "./CalentamientosPrescritos";
import { TecnicaUltimaSerie } from "./TecnicaUltimaSerie";
import { Linkify } from "@/components/shared/Linkify";
import { VideoLink } from "@/components/shared/VideoLink";
import { useUnidadPeso } from "@/lib/context/UnidadPesoContext";
import { displayWeight, unitSuffix } from "@/lib/units";
import { formatRepsRange, formatDescanso, formatRir, formatRirValor, unidadRepsCorta } from "@/lib/format";
import { calentamientosSugeridos, formatCalentamientos, type CalentamientoSugerido } from "@/lib/logic/calentamientos";
import { DROP_SET_FACTOR, DROP_SET_MAX_BAJADAS, TECNICA_INFO, rangoDeSerie, rirDeSerie } from "@/lib/logic/prescripcion";
import { roundToIncrement } from "@/lib/logic/round";
import { esSerieDeTrabajo } from "@/lib/logic/volumen";
import { cn } from "@/lib/utils";
import type { ExerciseContext, SetLogRecord, TipoSet } from "@/lib/db/types";

interface InputState {
  pesoKg: number;
  reps: number;
  rir: number | null;
}

export type SetPatch = Partial<Pick<SetLogRecord, "pesoKg" | "reps" | "rir" | "repsExtra" | "segundosExtra">>;

interface AccordionExerciseItemProps {
  exercise: ExerciseContext;
  confirmedSets: SetLogRecord[];
  // true = el ejercicio vive en la sección "Calentamiento" de la sesión
  // (movilidad, rotaciones): todas sus series son de calentamiento.
  isCalentamiento: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  editingSetId: string | null;
  onStartEditSet: (id: string) => void;
  onCancelEditSet: () => void;
  onSaveEditSet: (id: string, patch: SetPatch) => void;
  // Corrige una serie ya confirmada sin abrir el formulario de edición (reps
  // extra, segundos de pausa).
  onPatchSet: (id: string, patch: SetPatch) => void;
  onDeleteSet: (id: string) => void;
  onConfirmSet: (input: InputState, tipo?: TipoSet) => void;
  onSaltarCalentamientos: (saltados: number) => void;
  // La técnica de intensidad de la última serie quedó hecha (o se omitió):
  // es cuando de verdad termina la serie y toca descansar o pasar al
  // siguiente ejercicio de la superserie.
  onTecnicaTerminada?: () => void;
  onMolestia: () => void;
  onAbrirAcciones: () => void;
}

function redondearKg(kg: number, incrementoMinimoKg: number): number {
  return Math.round(roundToIncrement(kg, incrementoMinimoKg) * 100) / 100;
}

// Con qué se prellena la serie de trabajo que sigue (la número `trabajo.length
// + 1`). Tres fuentes, en orden: la prescripción por serie (RIR y rango de
// ESTA serie), lo que se acaba de hacer en la serie anterior, y el objetivo
// de hoy para la primera.
function computeInitialInput(exercise: ExerciseContext, trabajo: SetLogRecord[]): InputState {
  const n = trabajo.length;
  const last = trabajo[n - 1];
  const rangosPorSerie = (exercise.repsPorSerie?.length ?? 0) > 0;
  const rirPorSerie = (exercise.rirPorSerie?.length ?? 0) > 0;
  const rango = rangoDeSerie(exercise.repsPorSerie, exercise.repsMin, exercise.repsMax, n);

  if (!last) {
    return {
      pesoKg: exercise.objetivoHoy.pesoSugerido ?? 0,
      reps: rangosPorSerie ? rango.min : (exercise.objetivoHoy.repsSugeridas ?? exercise.repsMin),
      rir: rirDeSerie(exercise.rirPorSerie, exercise.rirObjetivo, 0),
    };
  }

  // Sin lista por serie se arrastra el RIR de la serie anterior, como siempre.
  const rir = rirPorSerie ? rirDeSerie(exercise.rirPorSerie, exercise.rirObjetivo, n) : last.rir;

  if (rangosPorSerie) {
    const anterior = rangoDeSerie(exercise.repsPorSerie, exercise.repsMin, exercise.repsMax, n - 1);
    const mismoRango = anterior.min === rango.min && anterior.max === rango.max;
    // Cuando el rango cambia (4-6 y luego 20) la carga de la serie anterior no
    // sirve: se usa la de la misma serie en la sesión pasada, si existe.
    const pesoKg = mismoRango ? last.pesoKg : (exercise.desempenoAnterior[n]?.pesoKg ?? last.pesoKg);
    return { pesoKg, reps: mismoRango ? last.reps : rango.min, rir };
  }

  return { pesoKg: last.pesoKg, reps: last.reps, rir };
}

// Fila colapsada = prescripción del plan (lo que hay que hacer). Expandida
// = el registro real. "grid-template-rows" anima a un alto automático sin
// medir con JS y es una transición CSS interrumpible, no un keyframe.
export function AccordionExerciseItem({
  exercise,
  confirmedSets,
  isCalentamiento,
  expanded,
  onToggleExpand,
  editingSetId,
  onStartEditSet,
  onCancelEditSet,
  onSaveEditSet,
  onPatchSet,
  onDeleteSet,
  onConfirmSet,
  onSaltarCalentamientos,
  onTecnicaTerminada,
  onMolestia,
  onAbrirAcciones,
}: AccordionExerciseItemProps) {
  const { unidad } = useUnidadPeso();

  // Tres clases de serie dentro del mismo ejercicio. Sólo las de trabajo
  // cuentan para "2/2"; los calentamientos prescritos y las bajadas de un
  // drop set se registran pero no son series del plan.
  const { trabajo, calentamientos, bajadas, ordenadas } = useMemo(() => {
    const ordenadas = [...confirmedSets].sort((a, b) => a.completadaEn.getTime() - b.completadaEn.getTime());
    if (isCalentamiento) return { trabajo: ordenadas, calentamientos: [], bajadas: [], ordenadas };
    return {
      trabajo: ordenadas.filter((s) => esSerieDeTrabajo(s.tipo)),
      calentamientos: ordenadas.filter((s) => s.tipo === "CALENTAMIENTO"),
      bajadas: ordenadas.filter((s) => s.tipo === "DROPSET"),
      ordenadas,
    };
  }, [confirmedSets, isCalentamiento]);

  const [input, setInput] = useState<InputState>(() => computeInitialInput(exercise, trabajo));
  // Registrar una bajada del drop set usa el mismo formulario, en otro modo.
  const [modoBajada, setModoBajada] = useState(false);
  // Con las series planeadas hechas el formulario se guarda: lo siguiente
  // natural es la técnica o el siguiente ejercicio, no una serie de más.
  const [serieExtra, setSerieExtra] = useState(false);
  // "Listo" de la técnica ya tocado para esta última serie.
  const [tecnicaCerrada, setTecnicaCerrada] = useState(false);

  const seriesCompletadas = trabajo.length;
  const completo = seriesCompletadas >= exercise.seriesObjetivo;

  // Recalcula el prellenado cuando cambia el número de series de TRABAJO
  // (justo se registró una) o al cambiar de ejercicio. No depende de los
  // calentamientos: registrar uno no debe borrar el peso que ya se ajustó.
  useEffect(() => {
    setInput(computeInitialInput(exercise, trabajo));
    setModoBajada(false);
    setSerieExtra(false);
    setTecnicaCerrada(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise.exerciseId, trabajo.length]);

  // "sugerido" es lo que calcula la app por doble progresión; "coach" es una
  // carga prescrita para esta semana. Distinguirlos importa: son dos cosas con
  // autoridad distinta, y presentarlas igual invita a ignorar la del coach.
  const esDelCoach = exercise.origen === "coach";
  const sugeridoTexto =
    exercise.objetivoHoy.pesoSugerido != null
      ? `${esDelCoach ? "coach" : "sugerido"}: ${displayWeight(exercise.objetivoHoy.pesoSugerido, unidad)}${unitSuffix(unidad)}×${exercise.objetivoHoy.repsSugeridas ?? exercise.repsMin}`
      : null;

  const rirTexto = formatRir(exercise);
  const calentTexto = isCalentamiento ? null : formatCalentamientos(exercise.calentamientosMin, exercise.calentamientosMax);
  const tecnica = isCalentamiento ? null : (exercise.tecnicaUltimaSerie ?? null);

  // Lo que se lee sin expandir: la prescripción completa en una línea.
  const resumen = [
    formatRepsRange(exercise),
    rirTexto,
    `descanso ${formatDescanso(exercise.descansoSeg, exercise.descansoMaxSeg)}`,
    calentTexto,
    tecnica ? `+ ${TECNICA_INFO[tecnica].corto}` : null,
  ].filter(Boolean);

  // ── Calentamientos prescritos ──
  // La carga se calcula sobre el peso objetivo de la primera serie; si no hay
  // (ejercicio nuevo, sin historial) sobre el peso que el atleta ya puso en el
  // formulario. Dejan de ofrecerse en cuanto hay una serie de trabajo.
  const pesoBaseKg = exercise.objetivoHoy.pesoSugerido ?? (input.pesoKg > 0 ? input.pesoKg : null);
  const [extras, setExtras] = useState(0);
  const maximo = exercise.calentamientosMax ?? exercise.calentamientosMin ?? 0;
  const elegidos = Math.min(maximo, (exercise.calentamientosMin ?? maximo) + extras);
  const calentamientosPendientes: CalentamientoSugerido[] =
    isCalentamiento || trabajo.length > 0
      ? []
      : calentamientosSugeridos(elegidos, pesoBaseKg, exercise.incrementoMinimoKg).slice(
          calentamientos.length + (exercise.calentamientosSaltados ?? 0)
        );

  // ── Técnica de intensidad ──
  const ultimaDeTrabajo = trabajo[trabajo.length - 1];
  const baseBajada = bajadas[bajadas.length - 1] ?? ultimaDeTrabajo;
  const siguienteBajadaKg =
    baseBajada && bajadas.length < DROP_SET_MAX_BAJADAS
      ? redondearKg(baseBajada.pesoKg * DROP_SET_FACTOR, exercise.incrementoMinimoKg)
      : null;

  function abrirBajada() {
    if (!baseBajada || siguienteBajadaKg == null) return;
    setInput({ pesoKg: siguienteBajadaKg, reps: baseBajada.reps, rir: 0 });
    setModoBajada(true);
  }

  // ── Encabezado del formulario: qué serie es y qué pide ──
  const indiceSiguiente = trabajo.length;
  const rangoSiguiente = rangoDeSerie(exercise.repsPorSerie, exercise.repsMin, exercise.repsMax, indiceSiguiente);
  const rirSiguiente = rirDeSerie(exercise.rirPorSerie, exercise.rirObjetivo, indiceSiguiente);
  const prescripcionPorSerie = (exercise.repsPorSerie?.length ?? 0) > 0 || (exercise.rirPorSerie?.length ?? 0) > 0;
  let encabezado: string | null = null;
  if (modoBajada) {
    encabezado = `Bajada ${bajadas.length + 1} de ${DROP_SET_MAX_BAJADAS} · −25 % de carga, sin descansar`;
  } else if (!isCalentamiento && prescripcionPorSerie && !completo) {
    encabezado = [
      `Serie ${indiceSiguiente + 1} de ${exercise.seriesObjetivo}`,
      `${rangoSiguiente.min === rangoSiguiente.max ? rangoSiguiente.min : `${rangoSiguiente.min}-${rangoSiguiente.max}`} ${unidadRepsCorta(exercise.unidadReps)}`,
      rirSiguiente != null ? formatRirValor(rirSiguiente) : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }

  const mostrarFormulario = !completo || modoBajada || serieExtra || isCalentamiento;

  // Etiqueta de cada serie confirmada: las de trabajo se numeran entre sí,
  // para que "serie 1" sea siempre la primera de trabajo aunque haya
  // calentamientos antes.
  const contadores = { trabajo: 0, calentamiento: 0, bajada: 0 };
  function etiquetaDe(s: SetLogRecord): string {
    if (isCalentamiento) return String((contadores.trabajo += 1));
    if (s.tipo === "CALENTAMIENTO") return `C${(contadores.calentamiento += 1)}`;
    if (s.tipo === "DROPSET") return `↓${(contadores.bajada += 1)}`;
    return String((contadores.trabajo += 1));
  }

  return (
    <div className={cn("overflow-hidden rounded-2xl border bg-surface", completo ? "border-primary/40" : "border-border")}>
      {/* La cabecera no es un solo <button>: el enlace al video no puede vivir
          dentro de un botón (HTML inválido, y en iOS el toque lo capturaría el
          botón). Son tres zonas hermanas: expandir, video, expandir. */}
      <div className="flex items-center">
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center gap-3 p-4 pr-2 text-left"
        >
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold",
              completo ? "bg-primary/20 text-primary" : "bg-surface-raised text-muted"
            )}
          >
            {seriesCompletadas}/{exercise.seriesObjetivo}
          </div>
          <div className="min-w-0 flex-1">
            {/* El nombre toma todo el ancho y envuelve; las etiquetas van en su
                propio renglón debajo. Junto al nombre le robaban el ancho —
                ahora que la fila también lleva el botón de video, un nombre
                largo quedaba en cuatro líneas de una palabra. */}
            <div className="flex items-start gap-1.5">
              <span className="min-w-0 flex-1 font-semibold leading-tight">{exercise.nombre}</span>
              {exercise.condicion && <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />}
            </div>
            {(exercise.grupoMuscularPrimario || exercise.esOpcional) && (
              <div className="mt-1 flex flex-wrap gap-1">
                {exercise.grupoMuscularPrimario && (
                  <span className="rounded-full bg-surface-raised px-2 py-0.5 text-[10px] capitalize text-muted">
                    {exercise.grupoMuscularPrimario}
                  </span>
                )}
                {exercise.esOpcional && (
                  <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted">opcional</span>
                )}
              </div>
            )}
            <div className="mt-0.5 whitespace-normal break-words text-xs text-muted">
              {resumen.join(" · ")}
              {sugeridoTexto ? " · " : ""}
              {sugeridoTexto && (
                <span className={esDelCoach ? "font-medium text-primary" : undefined}>{sugeridoTexto}</span>
              )}
            </div>
          </div>
        </button>
        <VideoLink url={exercise.videoUrl} variante="icono" />
        <button
          type="button"
          onClick={onToggleExpand}
          aria-label={expanded ? "Contraer ejercicio" : "Expandir ejercicio"}
          className="flex h-11 w-11 shrink-0 items-center justify-center"
        >
          <ChevronDown
            className={cn("size-5 text-muted transition-transform duration-200 ease-[var(--ease-out)]", expanded && "rotate-180")}
          />
        </button>
      </div>

      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-250 ease-[var(--ease-out)]",
          expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex flex-col gap-3 border-t border-border p-4 pt-3">
            {exercise.sustituidoDe && (
              <p className="text-xs text-muted">En lugar de: {exercise.sustituidoDe.nombre}</p>
            )}

            {exercise.notas && (
              <p className="whitespace-pre-line text-sm text-muted">
                <Linkify text={exercise.notas} />
              </p>
            )}

            {exercise.videoUrl && <VideoLink url={exercise.videoUrl} className="self-start" />}

            {exercise.condicion && (
              <div className="rounded-xl bg-warning/15 border border-warning/40 px-3 py-2 text-sm text-warning">
                Condición: {exercise.condicion}
              </div>
            )}

            <DesempenoAnterior sets={exercise.desempenoAnterior} />

            {!isCalentamiento && !trabajo.length && !exercise.calentamientosSaltados && elegidos < maximo && (
              <button type="button" className="min-h-11 text-sm text-warning" onClick={() => setExtras(n => n + 1)}>
                + calentamiento
              </button>
            )}
            <CalentamientosPrescritos
              pendientes={calentamientosPendientes}
              rangoTexto={calentTexto}
              onRegistrar={(c) =>
                onConfirmSet({ pesoKg: c.pesoKg ?? 0, reps: c.repsMin, rir: null }, "CALENTAMIENTO")
              }
              onSaltar={() =>
                // Saltar deja resueltos todos los que faltan: quien hizo 2 de
                // "2-4" no tiene por qué ver los otros dos toda la serie.
                onSaltarCalentamientos((exercise.calentamientosMax ?? 0) - calentamientos.length)
              }
            />

            {ordenadas.length > 0 && (
              <div className="flex flex-col gap-2">
                {ordenadas.map((s) => {
                  const etiqueta = etiquetaDe(s);
                  return editingSetId === s.id ? (
                    <EditableSetForm
                      key={s.id}
                      pesoKg={s.pesoKg}
                      reps={s.reps}
                      rir={s.rir}
                      incrementoMinimoKg={exercise.incrementoMinimoKg}
                      unidadReps={exercise.unidadReps}
                      onSave={(patch) => onSaveEditSet(s.id, patch)}
                      onDelete={() => onDeleteSet(s.id)}
                      onCancel={onCancelEditSet}
                    />
                  ) : (
                    <ConfirmedSetRow
                      key={s.id}
                      etiqueta={etiqueta}
                      pesoKg={s.pesoKg}
                      reps={s.reps}
                      rir={s.rir}
                      tipo={s.tipo}
                      esPr={false}
                      unidadReps={exercise.unidadReps}
                      repsExtra={s.repsExtra}
                      segundosExtra={s.segundosExtra}
                      onEdit={() => onStartEditSet(s.id)}
                    />
                  );
                })}
              </div>
            )}

            {tecnica && (
              <TecnicaUltimaSerie
                tecnica={tecnica}
                activa={completo && ultimaDeTrabajo != null}
                esLaSiguiente={indiceSiguiente === exercise.seriesObjetivo - 1}
                repsExtra={ultimaDeTrabajo?.repsExtra ?? null}
                segundosExtra={ultimaDeTrabajo?.segundosExtra ?? null}
                bajadasHechas={bajadas.length}
                siguienteBajadaKg={siguienteBajadaKg}
                onRepsExtra={(v) => ultimaDeTrabajo && onPatchSet(ultimaDeTrabajo.id, { repsExtra: v })}
                onSegundosExtra={(v) => ultimaDeTrabajo && onPatchSet(ultimaDeTrabajo.id, { segundosExtra: v })}
                onAgregarBajada={abrirBajada}
                // El drop set completo (2 bajadas) ya dispara el descanso solo.
                terminada={tecnicaCerrada || (tecnica === "DROP_SET" && bajadas.length >= DROP_SET_MAX_BAJADAS)}
                onTerminar={() => {
                  setTecnicaCerrada(true);
                  setModoBajada(false);
                  onTecnicaTerminada?.();
                }}
              />
            )}

            {mostrarFormulario ? (
              <SetInputRow
                pesoKg={input.pesoKg}
                reps={input.reps}
                rir={input.rir}
                incrementoMinimoKg={exercise.incrementoMinimoKg}
                unidadReps={exercise.unidadReps}
                encabezado={encabezado}
                onPesoChange={(v) => setInput((prev) => ({ ...prev, pesoKg: v }))}
                onRepsChange={(v) => setInput((prev) => ({ ...prev, reps: v }))}
                onRirChange={(v) => setInput((prev) => ({ ...prev, rir: v }))}
                onConfirm={() => {
                  if (modoBajada) {
                    onConfirmSet(input, "DROPSET");
                    setModoBajada(false);
                  } else {
                    onConfirmSet(input);
                  }
                }}
                confirmarTexto={modoBajada ? "Confirmar bajada" : "Confirmar"}
              />
            ) : (
              <button
                type="button"
                onClick={() => setSerieExtra(true)}
                className="flex h-11 items-center justify-center gap-2 rounded-xl border border-dashed border-border text-sm font-medium text-muted"
              >
                <Plus className="size-4" />
                Registrar otra serie
              </button>
            )}

            <div className="flex gap-2">
              <button
                onClick={onAbrirAcciones}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-surface-raised text-sm font-medium"
              >
                <SlidersHorizontal className="size-4" />
                Acciones
              </button>
              <button
                onClick={onMolestia}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-danger/40 bg-danger/10 text-danger text-sm font-medium"
              >
                <AlertTriangle className="size-4" />
                Molestia
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
