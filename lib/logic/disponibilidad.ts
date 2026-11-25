import { prisma } from "@/lib/prisma";

// Qué ejercicios no se pueden hacer en el gym de Alejandro (Bloque 4, §9.1).
//
// No hay flag en Exercise: un ejercicio está "no disponible" si tiene una
// equivalencia PERMANENTE sin revocar. Se calcula a propósito — así "Ya lo
// tengo" es revocar una fila y no hay dos fuentes de verdad que sincronizar.

export interface EquivalenciaVigente {
  id: string;
  exerciseOrigenId: string;
  exerciseSustitutoId: string | null;
  sustitutoNombre: string | null;
  propuestaFueraCatalogo: string | null;
  motivo: string;
  permanente: boolean;
  origen: string;
  nota: string | null;
  createdAt: Date;
  revisadaPorCoachEn: Date | null;
}

// Todas las equivalencias sin revocar del atleta, las permanentes y las del
// día ("estaba ocupado"). Las segundas no vuelven no-disponible al ejercicio,
// pero el coach las lee igual: tres "ocupado" seguidos también son un dato.
export async function equivalenciasVigentes(atletaId: string): Promise<EquivalenciaVigente[]> {
  const filas = await prisma.equivalenciaEjercicio.findMany({
    where: { atletaId, revocadaEn: null },
    orderBy: { createdAt: "desc" },
    include: { exerciseSustituto: { select: { nombre: true } } },
  });
  return filas.map((f) => ({
    id: f.id,
    exerciseOrigenId: f.exerciseOrigenId,
    exerciseSustitutoId: f.exerciseSustitutoId,
    sustitutoNombre: f.exerciseSustituto?.nombre ?? null,
    propuestaFueraCatalogo: f.propuestaFueraCatalogo,
    motivo: f.motivo,
    permanente: f.permanente,
    origen: f.origen,
    nota: f.nota,
    createdAt: f.createdAt,
    revisadaPorCoachEn: f.revisadaPorCoachEn,
  }));
}

// Ids de los ejercicios no disponibles. Es lo que consultan /api/today (para
// no ofrecer un sustituto que tampoco existe), el chat de equivalencias y las
// escrituras del MCP (para rechazar la prescripción).
export async function idsNoDisponibles(atletaId: string): Promise<Set<string>> {
  const filas = await prisma.equivalenciaEjercicio.findMany({
    where: { atletaId, revocadaEn: null, permanente: true },
    select: { exerciseOrigenId: true },
  });
  return new Set(filas.map((f) => f.exerciseOrigenId));
}

// Para el mensaje de rechazo del MCP: por cada ejercicio no disponible, el
// sustituto que quedó registrado (la equivalencia permanente más reciente).
export async function sustitutosRegistrados(
  atletaId: string
): Promise<Map<string, { sustitutoId: string | null; sustitutoNombre: string | null; fueraCatalogo: string | null }>> {
  const vigentes = await equivalenciasVigentes(atletaId);
  const mapa = new Map<string, { sustitutoId: string | null; sustitutoNombre: string | null; fueraCatalogo: string | null }>();
  // Vienen de la más nueva a la más vieja: la primera que entra es la vigente.
  for (const v of vigentes) {
    if (!v.permanente || mapa.has(v.exerciseOrigenId)) continue;
    mapa.set(v.exerciseOrigenId, {
      sustitutoId: v.exerciseSustitutoId,
      sustitutoNombre: v.sustitutoNombre,
      fueraCatalogo: v.propuestaFueraCatalogo,
    });
  }
  return mapa;
}
