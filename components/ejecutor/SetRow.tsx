"use client";

import { useState } from "react";
import { Check, Pencil, Trash2, X } from "lucide-react";
import { Stepper } from "@/components/ui/stepper";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { useUnidadPeso } from "@/lib/context/UnidadPesoContext";
import { displayWeight, displayStep, toKg, unitSuffix } from "@/lib/units";
import { formatRirValor, unidadRepsCorta } from "@/lib/format";
import type { TipoSet } from "@/lib/db/types";

// En un ejercicio unilateral se registra el peso de UN lado (Bloque 4, §8.3).
// Rotularlo evita la duda de "¿pongo 20 o 40?" a media serie.
function etiquetaPeso(sufijo: string, unilateral?: boolean): string {
  return unilateral ? `${sufijo} por lado` : sufijo;
}

// El RIR 0 se llama "al fallo", que es como lo escribe el programa.
function RirChips({ value, onChange }: { value: number | null; onChange: (v: number) => void }) {
  return (
    <div className="mt-1 flex gap-2">
      {[0, 1, 2, 3, 4].map((n) => (
        <Chip key={n} selected={value === n} onClick={() => onChange(n)} className={n === 0 ? "px-3" : undefined}>
          {n === 0 ? "Fallo" : n}
        </Chip>
      ))}
    </div>
  );
}

interface ConfirmedSetRowProps {
  // Lo que va en el círculo: "1", "C1" (calentamiento) o "↓1" (bajada).
  etiqueta: string;
  pesoKg: number;
  reps: number;
  rir: number | null;
  tipo: TipoSet;
  esPr: boolean;
  unidadReps?: "REPS" | "SEGUNDOS";
  repsExtra?: number | null;
  segundosExtra?: number | null;
  onEdit: () => void;
}

// Tocar una serie confirmada la abre para editar — reemplaza el patrón de
// "deshacer con 10s de ventana": ahora se puede corregir cualquier serie
// en cualquier momento, no solo justo después de confirmarla.
export function ConfirmedSetRow({
  etiqueta,
  pesoKg,
  reps,
  rir,
  tipo,
  esPr,
  unidadReps = "REPS",
  repsExtra,
  segundosExtra,
  onEdit,
}: ConfirmedSetRowProps) {
  const { unidad } = useUnidadPeso();
  const secundaria = tipo === "CALENTAMIENTO" || tipo === "DROPSET";
  return (
    <button
      type="button"
      onClick={onEdit}
      className="flex items-center gap-3 rounded-xl bg-surface-raised px-3 py-2.5 text-left active:bg-border"
    >
      <span
        className={
          secundaria
            ? "flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-border text-[11px] font-bold text-muted"
            : "flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/20 text-xs font-bold text-primary"
        }
      >
        {etiqueta}
      </span>
      <span className={secundaria ? "flex-1 text-base font-medium tabular-nums text-muted" : "flex-1 text-lg font-semibold tabular-nums"}>
        {displayWeight(pesoKg, unidad)}
        {unitSuffix(unidad)} × {reps}
        {unidadReps === "SEGUNDOS" ? " seg" : ""}
        {repsExtra ? <span className="ml-1 text-sm font-normal text-primary">+{repsExtra}</span> : null}
        {segundosExtra ? <span className="ml-1 text-sm font-normal text-primary">+{segundosExtra} s</span> : null}
        {rir != null && <span className="ml-2 text-sm font-normal text-muted">{formatRirValor(rir)}</span>}
      </span>
      {tipo === "CALENTAMIENTO" && <span className="text-xs text-muted">calentamiento</span>}
      {tipo === "DROPSET" && <span className="text-xs text-muted">bajada</span>}
      {esPr && (
        <span title="PR" className="text-warning">
          ★
        </span>
      )}
      <Pencil className="size-4 shrink-0 text-muted" />
    </button>
  );
}

interface EditableSetFormProps {
  pesoKg: number;
  reps: number;
  rir: number | null;
  incrementoMinimoKg: number;
  unilateral?: boolean;
  unidadReps?: "REPS" | "SEGUNDOS";
  onSave: (patch: { pesoKg: number; reps: number; rir: number | null }) => void;
  onDelete: () => void;
  onCancel: () => void;
}

export function EditableSetForm({
  pesoKg,
  reps,
  rir,
  incrementoMinimoKg,
  unilateral,
  unidadReps = "REPS",
  onSave,
  onDelete,
  onCancel,
}: EditableSetFormProps) {
  const { unidad } = useUnidadPeso();
  // Local state stays in kg (the storage unit) — only the Stepper's shown
  // value/step are converted, at the boundary, per spec §7.1.
  const [localPesoKg, setLocalPesoKg] = useState(pesoKg);
  const [localReps, setLocalReps] = useState(reps);
  const [localRir, setLocalRir] = useState(rir);

  return (
    <div className="rounded-2xl border-2 border-primary bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <Stepper
          label={etiquetaPeso(unitSuffix(unidad), unilateral)}
          value={displayWeight(localPesoKg, unidad)}
          step={displayStep(incrementoMinimoKg, unidad)}
          onChange={(v) => setLocalPesoKg(toKg(v, unidad))}
        />
        <Stepper label={unidadRepsCorta(unidadReps)} value={localReps} step={1} onChange={setLocalReps} />
      </div>

      <div className="mt-4">
        <span className="text-xs uppercase tracking-wide text-muted">RIR</span>
        <RirChips value={localRir} onChange={setLocalRir} />
      </div>

      <div className="mt-4 flex items-center gap-2">
        <button
          onClick={onDelete}
          aria-label="Eliminar serie"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-danger/40 bg-danger/10 text-danger"
        >
          <Trash2 className="size-5" />
        </button>
        <button
          onClick={onCancel}
          aria-label="Cancelar"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-raised"
        >
          <X className="size-5" />
        </button>
        <Button
          size="lg"
          className="flex-1"
          onClick={() => onSave({ pesoKg: localPesoKg, reps: localReps, rir: localRir })}
        >
          <Check className="size-5" />
          Guardar
        </Button>
      </div>
    </div>
  );
}

interface SetInputRowProps {
  pesoKg: number;
  reps: number;
  rir: number | null;
  incrementoMinimoKg: number;
  unilateral?: boolean;
  unidadReps?: "REPS" | "SEGUNDOS";
  // Qué se está registrando: "Serie 2 de 2 · 20 reps · al fallo", o
  // "Bajada 1 de 2 · −25 %". Es donde se ve el rango y el RIR de ESTA serie
  // cuando cambian de una a otra.
  encabezado?: string | null;
  onPesoChange: (v: number) => void;
  onRepsChange: (v: number) => void;
  onRirChange: (v: number) => void;
  onConfirm: () => void;
  confirmarTexto?: string;
}

export function SetInputRow({
  pesoKg,
  reps,
  rir,
  incrementoMinimoKg,
  unilateral,
  unidadReps = "REPS",
  encabezado,
  onPesoChange,
  onRepsChange,
  onRirChange,
  onConfirm,
  confirmarTexto = "Confirmar",
}: SetInputRowProps) {
  const { unidad } = useUnidadPeso();

  return (
    <div className="rounded-2xl border border-border bg-surface p-3">
      {encabezado && <p className="mb-3 text-sm font-medium text-foreground">{encabezado}</p>}
      <div className="flex items-center justify-between gap-2">
        <Stepper
          label={etiquetaPeso(unitSuffix(unidad), unilateral)}
          value={displayWeight(pesoKg, unidad)}
          step={displayStep(incrementoMinimoKg, unidad)}
          onChange={(v) => onPesoChange(toKg(v, unidad))}
        />
        <Stepper label={unidadRepsCorta(unidadReps)} value={reps} step={1} onChange={onRepsChange} />
      </div>

      <div className="mt-4">
        <span className="text-xs uppercase tracking-wide text-muted">RIR</span>
        <RirChips value={rir} onChange={onRirChange} />
      </div>

      <div className="mt-4">
        <Button size="xl" className="!h-14 !text-xl" onClick={onConfirm}>
          <Check className="size-6" />
          {confirmarTexto}
        </Button>
      </div>
    </div>
  );
}
