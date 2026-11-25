"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, Sparkles } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VideoLink } from "@/components/shared/VideoLink";
import { EquivalenciaChat, type EleccionEquivalencia } from "@/components/shared/EquivalenciaChat";
import type { EjercicioOpcion, ExerciseContext } from "@/lib/db/types";

interface ResultadoBusqueda extends EjercicioOpcion {
  disponible?: boolean;
}

// De dónde salió una sustitución. Decide el `origen` de la equivalencia que
// se registra y si viene con la pregunta y la respuesta del chat.
export interface OrigenSustitucion {
  via: "PRESCRITO" | "BUSQUEDA" | "CHAT_IA";
  preguntaUsuario?: string;
  respuestaIa?: string;
}

interface ExerciseActionsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // El ejercicio sobre el que se abrió el menú. null en "+ agregar ejercicio".
  exercise?: ExerciseContext | null;
  sessionTemplateId?: string | null;
  // Ejercicios que ya están en la sesión: el ejecutor identifica cada renglón
  // por ejercicio, así que no puede haber dos iguales.
  idsEnSesion?: string[];
  onSustituir: (exercise: EjercicioOpcion, origen: OrigenSustitucion) => void;
  // La IA propuso algo que no está en el catálogo: no hay con qué sustituir,
  // pero la decisión se anota igual para el coach.
  onFueraDeCatalogo?: (eleccion: EleccionEquivalencia) => void;
  onAgregarEjercicio: (exercise: EjercicioOpcion) => void;
  onAgregarSerie: () => void;
  onQuitarSerie: () => void;
  // El botón "+ agregar ejercicio" de nivel de sesión abre este sheet
  // directo en modo búsqueda, sin pasar por el menú de un ejercicio
  // específico (sustituir/series no aplican ahí).
  initialMode?: Mode;
}

type Mode = "menu" | "sustituir" | "agregar" | "ia";

const TITULOS: Record<Mode, string> = {
  menu: "Ejercicio",
  sustituir: "Buscar ejercicio",
  agregar: "Buscar ejercicio",
  ia: "Buscar un equivalente",
};

// Sustituir/saltar/agregar sobre la marcha (spec §4.4) — el gym está lleno,
// la máquina está ocupada, pasa siempre.
export function ExerciseActionsSheet({
  open,
  onOpenChange,
  exercise,
  sessionTemplateId,
  idsEnSesion = [],
  onSustituir,
  onFueraDeCatalogo,
  onAgregarEjercicio,
  onAgregarSerie,
  onQuitarSerie,
  initialMode = "menu",
}: ExerciseActionsSheetProps) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ResultadoBusqueda[]>([]);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (mode !== "sustituir" && mode !== "agregar") return;
    const id = setTimeout(() => {
      fetch(`/api/exercises?q=${encodeURIComponent(query)}`)
        .then((r) => r.json())
        .then((d) => setResults(d.exercises ?? []))
        .catch(() => setResults([]));
    }, 200);
    return () => clearTimeout(id);
  }, [query, mode]);

  function cerrar() {
    setQuery("");
    onOpenChange(false);
  }

  function pick(elegido: ResultadoBusqueda) {
    if (mode === "sustituir") onSustituir(elegido, { via: "BUSQUEDA" });
    if (mode === "agregar") onAgregarEjercicio(elegido);
    cerrar();
  }

  function elegirDelChat(eleccion: EleccionEquivalencia) {
    if (eleccion.exercise) {
      onSustituir(eleccion.exercise, {
        via: "CHAT_IA",
        preguntaUsuario: eleccion.preguntaUsuario,
        respuestaIa: eleccion.respuestaIa,
      });
    } else {
      onFueraDeCatalogo?.(eleccion);
    }
    cerrar();
  }

  // Sustitutos prescritos por el programa, sin los que ya están en la sesión.
  const sustitutos = (exercise?.sustitutos ?? []).filter((s) => !idsEnSesion.includes(s.id));
  const volverAlMenu = exercise && mode !== "menu";

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={TITULOS[mode]}>
      {volverAlMenu && (
        <button
          type="button"
          onClick={() => setMode("menu")}
          className="-mt-3 mb-2 flex h-11 items-center gap-1 text-sm text-muted"
        >
          <ChevronLeft className="size-4" />
          Volver
        </button>
      )}

      {mode === "menu" && (
        <div className="flex flex-col gap-2">
          {sustitutos.length > 0 && (
            <>
              <span className="text-xs uppercase tracking-wide text-muted">Sustitutos del programa</span>
              {sustitutos.map((s, i) => (
                <div key={s.id} className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="lg"
                    className="h-auto min-h-14 flex-1 justify-start whitespace-normal py-2 text-left"
                    onClick={() => {
                      onSustituir(s, { via: "PRESCRITO" });
                      cerrar();
                    }}
                  >
                    <span>
                      <span className="text-muted">Opción {i + 1}:</span> {s.nombre}
                    </span>
                  </Button>
                  <VideoLink url={s.videoUrl} variante="icono" />
                </div>
              ))}
            </>
          )}

          {exercise && (
            <Button
              variant="secondary"
              size="lg"
              className="h-auto min-h-14 justify-start whitespace-normal py-2 text-left"
              onClick={() => setMode("ia")}
            >
              <Sparkles className="text-primary" />
              Preguntar a la IA por un equivalente
            </Button>
          )}

          <Button variant="secondary" size="lg" className="justify-start" onClick={() => setMode("sustituir")}>
            Sustituir ejercicio
          </Button>
          <Button variant="secondary" size="lg" className="justify-start" onClick={() => setMode("agregar")}>
            Agregar ejercicio
          </Button>
          <Button
            variant="secondary"
            size="lg"
            className="justify-start"
            onClick={() => {
              onAgregarSerie();
              onOpenChange(false);
            }}
          >
            Agregar serie extra
          </Button>
          <Button
            variant="secondary"
            size="lg"
            className="justify-start"
            onClick={() => {
              onQuitarSerie();
              onOpenChange(false);
            }}
          >
            Quitar una serie planeada
          </Button>
        </div>
      )}

      {mode === "ia" && exercise && (
        <EquivalenciaChat
          exerciseId={exercise.sustituidoDe?.id ?? exercise.exerciseId}
          exerciseNombre={exercise.sustituidoDe?.nombre ?? exercise.nombre}
          sessionTemplateId={sessionTemplateId}
          excluirIds={idsEnSesion}
          onElegir={elegirDelChat}
        />
      )}

      {(mode === "sustituir" || mode === "agregar") && (
        <div className="flex flex-col gap-3">
          <Input autoFocus placeholder="Buscar..." value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="flex flex-col gap-1.5 max-h-80 overflow-y-auto">
            {results.map((ex) => {
              const yaEnSesion = idsEnSesion.includes(ex.id);
              return (
                <div key={ex.id} className="flex items-center gap-2">
                  <button
                    onClick={() => pick(ex)}
                    disabled={yaEnSesion}
                    className="flex-1 rounded-xl bg-surface-raised px-3 py-3 text-left text-base disabled:opacity-50"
                  >
                    {ex.nombre}
                    {yaEnSesion && <span className="block text-xs text-muted">Ya está en esta sesión</span>}
                    {ex.disponible === false && !yaEnSesion && (
                      <span className="block text-xs text-warning">Marcado como no disponible en tu gym</span>
                    )}
                  </button>
                  <VideoLink url={ex.videoUrl} variante="icono" />
                </div>
              );
            })}
            {results.length === 0 && <p className="text-sm text-muted">Sin resultados.</p>}
          </div>
        </div>
      )}
    </Sheet>
  );
}
