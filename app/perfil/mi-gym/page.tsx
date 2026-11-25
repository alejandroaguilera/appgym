"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { EquivalenciaChat, type EleccionEquivalencia } from "@/components/shared/EquivalenciaChat";
import { MotivoSustitucionSheet } from "@/components/ejecutor/MotivoSustitucionSheet";
import { guardarEquivalencia, type MotivoEquivalencia } from "@/lib/db/equivalencias";
import { triggerFlush } from "@/lib/sync/flush";

interface EquivalenciaItem {
  id: string;
  origen: { id: string; nombre: string };
  sustituto: { id: string; nombre: string } | null;
  propuestaFueraCatalogo: string | null;
  motivo: MotivoEquivalencia;
  permanente: boolean;
  createdAt: string;
}

interface EjercicioBuscado {
  id: string;
  nombre: string;
  disponible?: boolean;
}

const MOTIVO_TEXTO: Record<MotivoEquivalencia, string> = {
  SIN_EQUIPO: "No hay aparato",
  OCUPADO: "Estaba ocupado",
  MOLESTIA: "Molestia",
  PREFERENCIA: "Preferencia",
};

const FECHA = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" });

// Perfil → "Mi gym" (Bloque 4, §9.2.4): la memoria de equivalencias. Sirve
// para preguntar ANTES de ir al gym qué hacer en lugar de algo, y para decir
// "ya lo tengo" cuando el gym consigue el aparato.
export default function MiGymPage() {
  const [equivalencias, setEquivalencias] = useState<EquivalenciaItem[] | null>(null);
  const [query, setQuery] = useState("");
  const [resultados, setResultados] = useState<EjercicioBuscado[]>([]);
  const [chatDe, setChatDe] = useState<EjercicioBuscado | null>(null);
  const [eleccion, setEleccion] = useState<{ origen: EjercicioBuscado; datos: EleccionEquivalencia } | null>(null);

  const cargar = useCallback(async () => {
    const res = await fetch("/api/equivalencias").catch(() => null);
    setEquivalencias(res?.ok ? (await res.json()).equivalencias : []);
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResultados([]);
      return;
    }
    const id = setTimeout(() => {
      fetch(`/api/exercises?q=${encodeURIComponent(query)}`)
        .then((r) => r.json())
        .then((d) => setResultados((d.exercises ?? []).slice(0, 8)))
        .catch(() => setResultados([]));
    }, 200);
    return () => clearTimeout(id);
  }, [query]);

  async function handleMotivo(motivo: MotivoEquivalencia) {
    const e = eleccion;
    setEleccion(null);
    if (!e) return;
    await guardarEquivalencia({
      exerciseOrigenId: e.origen.id,
      exerciseSustitutoId: e.datos.exercise?.id ?? null,
      motivo,
      origen: "CHAT_IA",
      preguntaUsuario: e.datos.preguntaUsuario,
      respuestaIa: e.datos.respuestaIa,
      propuestaFueraCatalogo: e.datos.propuestaFueraCatalogo,
    });
    // Esta pantalla sólo tiene sentido con red: se espera al envío para que
    // la lista de abajo ya traiga lo que se acaba de guardar.
    await triggerFlush();
    await cargar();
  }

  async function handleRevocar(id: string) {
    setEquivalencias((prev) => prev?.filter((q) => q.id !== id) ?? null);
    await fetch(`/api/equivalencias/${id}`, { method: "DELETE" }).catch(() => {});
    await cargar();
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col gap-4 p-4 pb-24">
      <Link href="/perfil" className="flex items-center gap-1 text-sm text-muted">
        <ChevronLeft className="size-4" />
        Perfil
      </Link>

      <div>
        <h1 className="text-xl font-bold">Mi gym</h1>
        <p className="text-sm text-muted">
          Lo que no puedes hacer en tu gym y qué haces en su lugar. Tu coach lo ve y deja de prescribirlo.
        </p>
      </div>

      <Card className="flex flex-col gap-3 p-4">
        <p className="flex items-center gap-1.5 font-semibold">
          <Sparkles className="size-4 text-primary" />
          Preguntar por un equivalente
        </p>
        <Input
          placeholder="¿Qué ejercicio no puedes hacer?"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {resultados.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {resultados.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => {
                  setChatDe(ex);
                  setQuery("");
                }}
                className="min-h-11 rounded-xl bg-surface-raised px-3 py-2.5 text-left"
              >
                {ex.nombre}
                {ex.disponible === false && (
                  <span className="block text-xs text-warning">Ya marcado como no disponible</span>
                )}
              </button>
            ))}
          </div>
        )}
      </Card>

      <div className="flex flex-col gap-2">
        <h2 className="text-xs uppercase tracking-wide text-muted">Equivalencias vigentes</h2>
        {equivalencias === null && <p className="text-sm text-muted">Cargando…</p>}
        {equivalencias?.length === 0 && (
          <p className="text-sm text-muted">
            Ninguna todavía. Se crean cuando sustituyes un ejercicio y dices por qué.
          </p>
        )}
        {equivalencias?.map((q) => (
          <Card key={q.id} className="flex items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-tight">{q.origen.nombre}</p>
              <p className="text-sm text-muted">
                → {q.sustituto?.nombre ?? (q.propuestaFueraCatalogo ? `${q.propuestaFueraCatalogo} (fuera del catálogo)` : "sin sustituto")}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                <span className={q.permanente ? "text-warning" : undefined}>
                  {MOTIVO_TEXTO[q.motivo]}
                  {q.permanente ? " · no se prescribe" : ""}
                </span>{" "}
                · {FECHA.format(new Date(q.createdAt))}
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => handleRevocar(q.id)}>
              {q.permanente ? "Ya lo tengo" : "Quitar"}
            </Button>
          </Card>
        ))}
      </div>

      <Sheet open={chatDe !== null} onOpenChange={(o) => !o && setChatDe(null)} title="Buscar un equivalente">
        {chatDe && (
          <EquivalenciaChat
            exerciseId={chatDe.id}
            exerciseNombre={chatDe.nombre}
            onElegir={(datos) => {
              setEleccion({ origen: chatDe, datos });
              setChatDe(null);
            }}
          />
        )}
      </Sheet>

      <MotivoSustitucionSheet
        open={eleccion !== null}
        origenNombre={eleccion?.origen.nombre ?? ""}
        sustitutoNombre={eleccion?.datos.exercise?.nombre ?? null}
        onElegir={handleMotivo}
        onOmitir={() => setEleccion(null)}
      />
    </div>
  );
}
