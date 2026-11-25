import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAthleteId } from "@/lib/athlete";

// "Ya lo tengo": revoca la equivalencia. No se borra — el coach tiene que
// poder ver en el historial que durante un tiempo ese ejercicio no se podía.
//
// Si es permanente, revoca TODAS las permanentes vigentes de ese ejercicio y
// no sólo la fila tocada: dos "no hay aparato" dichos en días distintos son
// dos filas, y revocar una sola dejaba el ejercicio bloqueado para el coach
// aunque en pantalla ya no apareciera. Idempotente (doble toque).
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const atletaId = await getAthleteId();
  const fila = await prisma.equivalenciaEjercicio.findFirst({ where: { id, atletaId } });
  if (!fila) return NextResponse.json({ revocadas: 0 });

  const { count } = await prisma.equivalenciaEjercicio.updateMany({
    where: fila.permanente
      ? { atletaId, exerciseOrigenId: fila.exerciseOrigenId, permanente: true, revocadaEn: null }
      : { id, atletaId, revocadaEn: null },
    data: { revocadaEn: new Date() },
  });
  return NextResponse.json({ revocadas: count });
}
