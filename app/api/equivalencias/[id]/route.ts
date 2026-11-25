import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAthleteId } from "@/lib/athlete";

// "Ya lo tengo": revoca la equivalencia. No se borra — el coach tiene que
// poder ver en el historial que durante un tiempo ese ejercicio no se podía.
// updateMany + condición sobre revocadaEn lo hace idempotente (doble toque).
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const atletaId = await getAthleteId();
  const { count } = await prisma.equivalenciaEjercicio.updateMany({
    where: { id, atletaId, revocadaEn: null },
    data: { revocadaEn: new Date() },
  });
  return NextResponse.json({ revocadas: count });
}
