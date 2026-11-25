"use client";

import { useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useUnidadPeso } from "@/lib/context/UnidadPesoContext";
import { kgToLb, unitSuffix } from "@/lib/units";
import { bandaRecuperacion } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface SessionSummary {
  duracionMin: number;
  volumenTotalKg: number;
  seriesCompletadas: number;
  seriesPlaneadas: number;
}

export interface PRSummaryItem {
  exerciseNombre: string;
  tipo: string;
  valor: number;
}

interface SessionCloseSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: SessionSummary;
  prs: PRSummaryItem[] | "pending";
  closed: boolean;
  onFinalizar: (recuperacionPct: number | null, nota: string) => void;
  onDone: () => void;
}

const PR_LABELS: Record<string, string> = {
  PESO_MAX: "Peso máximo",
  REPS_A_PESO: "Reps a un peso",
  E1RM: "e1RM estimado",
  VOLUMEN: "Volumen de sesión",
};

const BANDA_CLASES = {
  verde: "border-primary text-primary",
  amarillo: "border-warning text-warning",
  rojo: "border-danger text-danger",
} as const;

const BANDA_TEXTO = { verde: "Buena", amarillo: "Media", rojo: "Baja" } as const;

// Resumen automático al cerrar (spec §4.4): duración, volumen, series,
// PRs, comparación — calculado de inmediato desde IndexedDB, nunca
// esperando a la red.
export function SessionCloseSheet({
  open,
  onOpenChange,
  summary,
  prs,
  closed,
  onFinalizar,
  onDone,
}: SessionCloseSheetProps) {
  // Texto, no número: el campo tiene que poder quedar vacío (es opcional) y
  // un <input type=number> controlado con 0 no distingue "vacío" de "cero".
  const [recuperacion, setRecuperacion] = useState("");
  const [nota, setNota] = useState("");
  const { unidad } = useUnidadPeso();
  const volumenDisplay =
    unidad === "LB" ? Math.round(kgToLb(summary.volumenTotalKg)) : Math.round(summary.volumenTotalKg);

  const pct = recuperacion.trim() === "" ? null : Number(recuperacion);
  const pctValido = pct != null && Number.isInteger(pct) && pct >= 0 && pct <= 100;
  const banda = pctValido ? bandaRecuperacion(pct) : null;
  const pctInvalido = pct != null && !pctValido;

  return (
    <Sheet open={open} onOpenChange={closed ? () => {} : onOpenChange} title="Cerrar sesión">
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Duración" value={`${summary.duracionMin} min`} />
          <Stat label="Volumen" value={`${volumenDisplay} ${unitSuffix(unidad)}`} />
          <Stat label="Series" value={`${summary.seriesCompletadas} / ${summary.seriesPlaneadas}`} />
          <Stat
            label="PRs"
            value={prs === "pending" ? "…" : prs.length > 0 ? `${prs.length} 🎉` : "ninguno"}
          />
        </div>

        {prs !== "pending" && prs.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {prs.map((pr, i) => (
              <div key={i} className="rounded-xl bg-primary/10 px-3 py-2 text-sm">
                <span className="font-semibold">{pr.exerciseNombre}</span> — {PR_LABELS[pr.tipo] ?? pr.tipo}:{" "}
                {Math.round(pr.valor * 100) / 100}
              </div>
            ))}
          </div>
        )}

        {closed ? (
          <Button size="xl" onClick={onDone}>
            Volver a Hoy
          </Button>
        ) : (
          <>
            {/* Recuperación del reloj en lugar de la energía 1-5 (Bloque 4,
                §4). Opcional: cerrar sin capturarla funciona igual. */}
            <div>
              <label htmlFor="recuperacion" className="text-xs uppercase tracking-wide text-muted">
                Recuperación de hoy (%) · opcional
              </label>
              <div className="mt-1.5 flex items-center gap-3">
                <input
                  id="recuperacion"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  placeholder="—"
                  value={recuperacion}
                  onChange={(e) => setRecuperacion(e.target.value)}
                  className={cn(
                    "h-14 w-28 rounded-xl border-2 bg-surface-raised text-center text-2xl font-bold tabular-nums focus-visible:outline-none",
                    banda ? BANDA_CLASES[banda] : pctInvalido ? "border-danger" : "border-border"
                  )}
                />
                <span className={cn("text-sm", banda ? BANDA_CLASES[banda].split(" ")[1] : "text-muted")}>
                  {banda
                    ? BANDA_TEXTO[banda]
                    : pctInvalido
                      ? "Entre 0 y 100"
                      : "El score de tu reloj"}
                </span>
              </div>
            </div>

            <div>
              <span className="text-xs uppercase tracking-wide text-muted">Nota (opcional)</span>
              <textarea
                className="mt-1.5 w-full rounded-xl border border-border bg-surface-raised p-3 text-base"
                rows={2}
                value={nota}
                onChange={(e) => setNota(e.target.value)}
              />
            </div>

            <Button
              size="xl"
              disabled={pctInvalido}
              onClick={() => onFinalizar(pctValido ? pct : null, nota.trim())}
            >
              Finalizar
            </Button>
          </>
        )}
      </div>
    </Sheet>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface-raised p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="text-lg font-bold">{value}</div>
    </div>
  );
}
