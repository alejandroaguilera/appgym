"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { useElapsedSeconds, formatMMSS } from "@/lib/hooks/useElapsed";
import { updateRestTimer, clearRestTimer } from "@/lib/db/restTimer";
import { scheduleRestEndNotification, cancelRestEndNotification, vibrate } from "@/lib/notify";
import { playRestEndSound } from "@/lib/audio";
import type { RestTimerRecord } from "@/lib/db/types";

interface RestTimerProps {
  sessionLogId: string;
  timer: RestTimerRecord;
  onChange: (timer: RestTimerRecord | null) => void;
}

export function RestTimer({ sessionLogId, timer, onChange }: RestTimerProps) {
  const elapsedSec = useElapsedSeconds(timer.status === "running" ? timer.startedAt : null);
  const remaining = timer.durationSec - elapsedSec;
  const firedRef = useRef(false);

  // (Re-)arm the SW-scheduled notification whenever the timer's target
  // changes, plus a heartbeat while running to reduce (not eliminate) the
  // idle-kill window on a suspended service worker — see public/sw.js. El
  // heartbeat se detiene al vencer el descanso: pasado ese punto ya no hay
  // nada que re-armar, y seguir mandándolo solo re-dispararía la alarma.
  useEffect(() => {
    if (timer.status !== "running") return;
    const endsAt = timer.startedAt + timer.durationSec * 1000;
    scheduleRestEndNotification(endsAt);
    if (Date.now() >= endsAt) return;
    const heartbeat = setInterval(() => {
      if (Date.now() >= endsAt) {
        clearInterval(heartbeat);
        return;
      }
      scheduleRestEndNotification(endsAt);
    }, 10_000);
    return () => clearInterval(heartbeat);
  }, [timer.status, timer.startedAt, timer.durationSec]);

  useEffect(() => {
    firedRef.current = false;
  }, [timer.startedAt, timer.durationSec]);

  useEffect(() => {
    if (timer.status === "running" && remaining <= 0 && !firedRef.current) {
      firedRef.current = true;
      vibrate([300, 100, 300]);
      playRestEndSound();
    }
  }, [remaining, timer.status]);

  async function adjust(deltaSec: number) {
    const durationSec = Math.max(0, timer.durationSec + deltaSec);
    const updated = await updateRestTimer(sessionLogId, {
      durationSec,
      // El tope nunca queda por debajo del mínimo que se acaba de mover.
      ...(timer.maxSec != null ? { maxSec: Math.max(timer.maxSec, durationSec) } : {}),
    });
    if (updated) onChange(updated);
  }

  async function reiniciar() {
    const updated = await updateRestTimer(sessionLogId, { startedAt: Date.now() });
    if (updated) onChange(updated);
  }

  async function saltar() {
    cancelRestEndNotification();
    await clearRestTimer(sessionLogId);
    onChange(null);
  }

  // Descanso en rango (Bloque 4, §8.1): `durationSec` es el mínimo —ahí suena
  // el aviso— y `maxSec` el tope. Entre los dos el atleta ya puede empezar y
  // el reloj le dice cuánto margen le queda; pasado el tope se pinta de
  // advertencia, igual que un descanso simple que se pasó.
  const maxSec = timer.maxSec != null && timer.maxSec > timer.durationSec ? timer.maxSec : null;
  const enVentana = maxSec != null && remaining <= 0 && elapsedSec < maxSec;
  const overtime = remaining < 0 && !enVentana;
  const principal = enVentana ? maxSec - elapsedSec : remaining;

  return (
    <div className="rounded-2xl border border-border bg-surface-raised p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs uppercase tracking-wide text-muted">
          {enVentana ? "Listo — margen hasta el tope" : "Descanso"}
          {maxSec != null && !enVentana && (
            <span className="normal-case tracking-normal">
              {" "}
              · {formatMMSS(timer.durationSec)} · hasta {formatMMSS(maxSec)}
            </span>
          )}
        </span>
        <button onClick={saltar} className="h-11 px-3 text-sm text-muted hover:text-foreground">
          Saltar
        </button>
      </div>
      <div
        className={`text-center text-6xl font-black tabular-nums ${
          overtime ? "text-warning" : enVentana ? "text-primary" : "text-foreground"
        }`}
      >
        {formatMMSS(principal)}
      </div>
      <div className="mt-3 flex justify-center gap-3">
        <Button variant="secondary" size="sm" onClick={() => adjust(-15)}>
          −15s
        </Button>
        <Button variant="secondary" size="sm" onClick={reiniciar}>
          Reiniciar
        </Button>
        <Button variant="secondary" size="sm" onClick={() => adjust(15)}>
          +15s
        </Button>
      </div>
    </div>
  );
}
