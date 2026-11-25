"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { VideoLink } from "@/components/shared/VideoLink";
import type { EjercicioOpcion } from "@/lib/db/types";

interface Opcion {
  exercise: EjercicioOpcion;
  razon: string;
}

interface Turno {
  rol: "usuario" | "ia";
  texto: string;
  opciones?: Opcion[];
  fueraDeCatalogo?: { nombre: string; razon: string } | null;
}

export interface EleccionEquivalencia {
  // null = se eligió la propuesta que no está en el catálogo.
  exercise: EjercicioOpcion | null;
  propuestaFueraCatalogo: string | null;
  // Sólo la pregunta inicial y la respuesta final: es lo que se guarda en la
  // equivalencia. El hilo completo no se persiste (§9.3).
  preguntaUsuario: string;
  respuestaIa: string;
}

interface EquivalenciaChatProps {
  exerciseId: string;
  exerciseNombre: string;
  // Para que la IA vea la prescripción de ESTA sesión y no la de otra.
  sessionTemplateId?: string | null;
  // Ejercicios que ya están en la sesión: no se pueden elegir como sustituto.
  excluirIds?: string[];
  onElegir: (eleccion: EleccionEquivalencia) => void;
}

const SUGERENCIAS = ["No hay este aparato en mi gym", "Está ocupado", "Me molesta al hacerlo"];

// Chat corto con la IA para decidir qué hacer en lugar de un ejercicio
// (Bloque 4, §9). Cada respuesta trae opciones tocables del catálogo. Si la IA
// falla, se dice y el flujo manual ("Sustituir ejercicio") sigue intacto.
export function EquivalenciaChat({
  exerciseId,
  exerciseNombre,
  sessionTemplateId,
  excluirIds = [],
  onElegir,
}: EquivalenciaChatProps) {
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [texto, setTexto] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const finRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    finRef.current?.scrollIntoView({ block: "nearest" });
  }, [turnos, cargando]);

  async function enviar(mensaje: string) {
    const limpio = mensaje.trim();
    if (!limpio || cargando) return;
    const historial: Turno[] = [...turnos, { rol: "usuario", texto: limpio }];
    setTurnos(historial);
    setTexto("");
    setError(null);
    setCargando(true);
    try {
      const res = await fetch("/api/ai/equivalencia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exerciseId,
          sessionTemplateId: sessionTemplateId ?? null,
          mensajes: historial.map((t) => ({ rol: t.rol, texto: t.texto })),
        }),
      });
      if (!res.ok) throw new Error("sin respuesta");
      const data = await res.json();
      setTurnos([
        ...historial,
        {
          rol: "ia",
          texto: data.texto,
          opciones: (data.opciones ?? []).filter((o: Opcion) => !excluirIds.includes(o.exercise.id)),
          fueraDeCatalogo: data.fuera_de_catalogo ?? null,
        },
      ]);
    } catch {
      setError("La IA no respondió; usa Sustituir ejercicio.");
    } finally {
      setCargando(false);
    }
  }

  function elegir(turno: Turno, exercise: EjercicioOpcion | null, fuera: string | null) {
    onElegir({
      exercise,
      propuestaFueraCatalogo: fuera,
      preguntaUsuario: turnos.find((t) => t.rol === "usuario")?.texto ?? "",
      respuestaIa: turno.texto,
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-center gap-1.5 text-sm text-muted">
        <Sparkles className="size-4 shrink-0 text-primary" />
        <span>
          ¿Qué pasa con <span className="text-foreground">{exerciseNombre}</span>?
        </span>
      </p>

      {turnos.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {SUGERENCIAS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => enviar(s)}
              className="h-11 rounded-full border border-border bg-surface-raised px-3.5 text-sm"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="flex max-h-[45vh] flex-col gap-2.5 overflow-y-auto">
        {turnos.map((t, i) =>
          t.rol === "usuario" ? (
            <p key={i} className="self-end rounded-2xl rounded-br-md bg-primary/15 px-3 py-2 text-sm">
              {t.texto}
            </p>
          ) : (
            <div key={i} className="flex flex-col gap-2">
              <p className="self-start rounded-2xl rounded-bl-md bg-surface-raised px-3 py-2 text-sm">{t.texto}</p>
              {t.opciones?.map((o) => (
                <div key={o.exercise.id} className="flex items-stretch gap-2">
                  <button
                    type="button"
                    onClick={() => elegir(t, o.exercise, null)}
                    className="flex min-h-11 flex-1 flex-col rounded-xl border border-primary/40 bg-primary/5 px-3 py-2 text-left active:bg-primary/15"
                  >
                    <span className="font-semibold">{o.exercise.nombre}</span>
                    <span className="text-xs text-muted">{o.razon}</span>
                  </button>
                  <VideoLink url={o.exercise.videoUrl} variante="icono" className="self-center" />
                </div>
              ))}
              {t.fueraDeCatalogo && (
                <button
                  type="button"
                  onClick={() => elegir(t, null, t.fueraDeCatalogo!.nombre)}
                  className="flex min-h-11 flex-col rounded-xl border border-dashed border-border px-3 py-2 text-left"
                >
                  <span className="text-sm font-medium">
                    Fuera del catálogo: {t.fueraDeCatalogo.nombre}
                  </span>
                  <span className="text-xs text-muted">
                    {t.fueraDeCatalogo.razon} Tócalo para anotárselo al coach.
                  </span>
                </button>
              )}
            </div>
          )
        )}
        {cargando && <p className="self-start text-sm text-muted">Pensando…</p>}
        {error && <p className="rounded-xl bg-warning/15 px-3 py-2 text-sm text-warning">{error}</p>}
        <div ref={finRef} />
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void enviar(texto);
        }}
      >
        <Input
          placeholder="Escribe qué pasa…"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={300}
        />
        <Button type="submit" size="icon" disabled={cargando || !texto.trim()} aria-label="Enviar">
          <Send className="size-5" />
        </Button>
      </form>
    </div>
  );
}
