"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Timer, Zap } from "lucide-react";
import { Stepper } from "@/components/ui/stepper";
import { Button } from "@/components/ui/button";
import { useUnidadPeso } from "@/lib/context/UnidadPesoContext";
import { displayWeight, unitSuffix } from "@/lib/units";
import { vibrate } from "@/lib/notify";
import { playRestEndSound } from "@/lib/audio";
import {
  DROP_SET_MAX_BAJADAS,
  PAUSA_ESTATICA_SEG,
  TECNICA_INFO,
  type TecnicaIntensidad,
} from "@/lib/logic/prescripcion";

interface TecnicaUltimaSerieProps {
  tecnica: TecnicaIntensidad;
  // false = todavía no se llega a la última serie: sólo se anuncia.
  activa: boolean;
  // true = la serie que se está por registrar es la última.
  esLaSiguiente: boolean;
  repsExtra: number | null;
  segundosExtra: number | null;
  bajadasHechas: number;
  siguienteBajadaKg: number | null;
  onRepsExtra: (v: number | null) => void;
  onSegundosExtra: (v: number | null) => void;
  onAgregarBajada: () => void;
  // true = ya se tocó "Listo" (o el drop set se completó): el descanso corre.
  terminada: boolean;
  onTerminar: () => void;
}

// Técnicas de intensidad tras la última serie (Bloque 4, §11). La frase es
// fija por técnica: es instrucción de ejecución y no debe depender de que el
// coach la repita en cada nota.
export function TecnicaUltimaSerie({
  tecnica,
  activa,
  esLaSiguiente,
  repsExtra,
  segundosExtra,
  bajadasHechas,
  siguienteBajadaKg,
  onRepsExtra,
  onSegundosExtra,
  onAgregarBajada,
  terminada,
  onTerminar,
}: TecnicaUltimaSerieProps) {
  const { unidad } = useUnidadPeso();
  const info = TECNICA_INFO[tecnica];

  if (!activa) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
        <Zap className="mt-0.5 size-4 shrink-0 text-primary" />
        <p className="text-muted">
          <span className="font-medium text-foreground">
            {esLaSiguiente ? "Esta es la última serie" : "En la última serie"}: {info.nombre.toLowerCase()}.
          </span>{" "}
          {info.frase}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-primary/40 bg-primary/5 p-3">
      <div className="flex items-start gap-2 text-sm">
        <Zap className="mt-0.5 size-4 shrink-0 text-primary" />
        <p className="text-muted">
          <span className="font-medium text-foreground">{info.nombre}.</span> {info.frase}
        </p>
      </div>

      {(tecnica === "PARCIALES_ESTIRAMIENTO" || tecnica === "MYO_REPS") && (
        <div className="mt-3">
          <Stepper
            label="reps extra"
            value={repsExtra ?? 0}
            step={1}
            onChange={(v) => onRepsExtra(v > 0 ? Math.round(v) : null)}
          />
        </div>
      )}

      {tecnica === "PAUSA_ESTATICA" && <PausaEstatica segundos={segundosExtra} onChange={onSegundosExtra} />}

      {tecnica === "DROP_SET" && (
        <div className="mt-3">
          {bajadasHechas < DROP_SET_MAX_BAJADAS ? (
            <Button variant="secondary" className="w-full" onClick={onAgregarBajada}>
              <Plus className="size-5" />
              Bajada {bajadasHechas + 1} de {DROP_SET_MAX_BAJADAS}
              {siguienteBajadaKg != null
                ? ` · ${displayWeight(siguienteBajadaKg, unidad)}${unitSuffix(unidad)}`
                : ""}
            </Button>
          ) : (
            <p className="text-center text-sm text-muted">Las {DROP_SET_MAX_BAJADAS} bajadas están registradas.</p>
          )}
        </div>
      )}

      {/* El descanso no corre mientras se hace la técnica: arranca aquí. */}
      {!terminada && (
        <Button className="mt-3 w-full" onClick={onTerminar}>
          Listo · descansar
        </Button>
      )}
    </div>
  );
}

// Cuenta regresiva de la pausa estática. Mismo criterio que el resto de los
// temporizadores (§5.5): el valor es siempre (ahora − inicio), nunca un
// contador acumulado, para que una pestaña suspendida no se atrase.
function PausaEstatica({ segundos, onChange }: { segundos: number | null; onChange: (v: number | null) => void }) {
  const [inicio, setInicio] = useState<number | null>(null);
  const [, tick] = useState(0);
  const terminado = useRef(false);

  const transcurrido = inicio != null ? Math.floor((Date.now() - inicio) / 1000) : 0;
  const restante = Math.max(0, PAUSA_ESTATICA_SEG - transcurrido);

  useEffect(() => {
    if (inicio == null) return;
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [inicio]);

  useEffect(() => {
    if (inicio == null || restante > 0 || terminado.current) return;
    terminado.current = true;
    vibrate([300, 100, 300]);
    playRestEndSound();
    onChange(PAUSA_ESTATICA_SEG);
    setInicio(null);
  }, [inicio, restante, onChange]);

  function iniciar() {
    terminado.current = false;
    setInicio(Date.now());
  }

  // Soltó antes de los 30 s: se guarda lo que aguantó, que también es dato.
  function detener() {
    onChange(transcurrido > 0 ? Math.min(transcurrido, PAUSA_ESTATICA_SEG) : null);
    setInicio(null);
  }

  if (inicio != null) {
    return (
      <div className="mt-3 flex items-center gap-3">
        <span className="flex-1 text-center text-4xl font-black tabular-nums">{restante} s</span>
        <Button variant="secondary" onClick={detener}>
          Detener
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-3 flex items-center gap-3">
      <Button variant="secondary" className="flex-1" onClick={iniciar}>
        <Timer className="size-5" />
        {segundos ? "Repetir pausa" : `Iniciar pausa de ${PAUSA_ESTATICA_SEG} s`}
      </Button>
      {segundos ? <span className="text-sm text-primary">Registrada: {segundos} s</span> : null}
    </div>
  );
}
