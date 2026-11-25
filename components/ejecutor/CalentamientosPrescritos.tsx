"use client";

import { Check, Flame } from "lucide-react";
import { useUnidadPeso } from "@/lib/context/UnidadPesoContext";
import { displayWeight, unitSuffix } from "@/lib/units";
import type { CalentamientoSugerido } from "@/lib/logic/calentamientos";

interface CalentamientosPrescritosProps {
  // Los que faltan por hacer, ya con su carga calculada.
  pendientes: CalentamientoSugerido[];
  rangoTexto: string | null;
  unilateral?: boolean;
  onRegistrar: (c: CalentamientoSugerido) => void;
  onSaltar: () => void;
}

// Calentamientos del programa dentro del ejercicio (Bloque 4, §6): cuántos
// tocan y con qué carga, sin que Alejandro tenga que sacar porcentajes a media
// sesión. Se registran con un toque como series de CALENTAMIENTO —que no
// cuentan para volumen, adherencia ni PRs— o se saltan con otro.
export function CalentamientosPrescritos({
  pendientes,
  rangoTexto,
  unilateral,
  onRegistrar,
  onSaltar,
}: CalentamientosPrescritosProps) {
  const { unidad } = useUnidadPeso();
  if (pendientes.length === 0) return null;

  return (
    <div className="rounded-2xl border border-warning/30 bg-warning/5 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-warning">
          <Flame className="size-3.5" />
          {rangoTexto ?? "Calentamiento"}
        </span>
        <button type="button" onClick={onSaltar} className="-my-2 h-11 px-2 text-sm text-muted underline">
          Saltar
        </button>
      </div>

      <div className="mt-1 flex flex-col gap-1.5">
        {pendientes.map((c, i) => (
          <div key={c.numero} className="flex items-center gap-3 rounded-xl bg-surface-raised px-3 py-1.5">
            <span className="w-9 shrink-0 text-xs font-semibold text-muted">{Math.round(c.pct * 100)} %</span>
            <span className="flex-1 text-base font-semibold tabular-nums">
              {c.pesoKg != null ? (
                <>
                  {displayWeight(c.pesoKg, unidad)}
                  {unitSuffix(unidad)}
                  {unilateral ? <span className="text-xs font-normal text-muted"> por lado</span> : null}
                </>
              ) : (
                <span className="text-sm font-normal text-muted">del peso de trabajo</span>
              )}
              <span className="ml-2 text-sm font-normal text-muted">
                × {c.repsMin === c.repsMax ? c.repsMin : `${c.repsMin}-${c.repsMax}`}
              </span>
            </span>
            {/* Sólo el siguiente es accionable: se hacen en orden, del más
                ligero al más pesado. */}
            {i === 0 ? (
              <button
                type="button"
                onClick={() => onRegistrar(c)}
                aria-label={`Registrar calentamiento ${c.numero}`}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-warning/20 text-warning active:bg-warning/30"
              >
                <Check className="size-5" />
              </button>
            ) : (
              <span className="h-11 w-11 shrink-0" />
            )}
          </div>
        ))}
      </div>
      {pendientes[0].pesoKg == null && (
        <p className="mt-1.5 text-xs text-muted">
          Pon abajo el peso de tu primera serie y aquí aparecen las cargas.
        </p>
      )}
    </div>
  );
}
