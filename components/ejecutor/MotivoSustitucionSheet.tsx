"use client";

import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import type { MotivoEquivalencia } from "@/lib/db/equivalencias";

interface MotivoSustitucionSheetProps {
  open: boolean;
  origenNombre: string;
  sustitutoNombre: string | null;
  onElegir: (motivo: MotivoEquivalencia) => void;
  onOmitir: () => void;
}

const MOTIVOS: { motivo: MotivoEquivalencia; texto: string; detalle: string }[] = [
  { motivo: "SIN_EQUIPO", texto: "No hay aparato en mi gym", detalle: "El coach dejará de prescribirlo" },
  { motivo: "OCUPADO", texto: "Está ocupado hoy", detalle: "Sólo por esta vez" },
  { motivo: "MOLESTIA", texto: "Me molesta o no lo siento", detalle: "Se le avisa al coach" },
];

// "¿Por qué?" de un toque tras sustituir (Bloque 4, §9.2). Es lo que convierte
// una sustitución en memoria: sin el motivo el coach no sabe si el gym no
// tiene el aparato o si ese día estaba ocupado, y son decisiones opuestas.
// Se puede omitir — nunca debe estorbar a media sesión.
export function MotivoSustitucionSheet({
  open,
  origenNombre,
  sustitutoNombre,
  onElegir,
  onOmitir,
}: MotivoSustitucionSheetProps) {
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onOmitir()} title="¿Por qué?">
      <p className="-mt-2 mb-4 text-sm text-muted">
        {sustitutoNombre ? (
          <>
            Cambiaste <span className="text-foreground">{origenNombre}</span> por{" "}
            <span className="text-foreground">{sustitutoNombre}</span>.
          </>
        ) : (
          <>
            No puedes hacer <span className="text-foreground">{origenNombre}</span>.
          </>
        )}
      </p>
      <div className="flex flex-col gap-2">
        {MOTIVOS.map((m) => (
          <Button
            key={m.motivo}
            variant="secondary"
            size="lg"
            className="h-auto min-h-14 flex-col items-start gap-0 py-2.5 whitespace-normal text-left"
            onClick={() => onElegir(m.motivo)}
          >
            <span>{m.texto}</span>
            <span className="text-xs font-normal text-muted">{m.detalle}</span>
          </Button>
        ))}
        <button type="button" onClick={onOmitir} className="mx-auto h-11 px-4 text-sm text-muted underline">
          Omitir
        </button>
      </div>
    </Sheet>
  );
}
