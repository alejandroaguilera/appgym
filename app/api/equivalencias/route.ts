import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAthleteId } from "@/lib/athlete";
import { equivalenciaCreateSchema } from "@/lib/validation/equivalencia";

// Equivalencias vigentes (sin revocar) para Perfil → "Mi gym".
export async function GET() {
  const atletaId = await getAthleteId();
  const filas = await prisma.equivalenciaEjercicio.findMany({
    where: { atletaId, revocadaEn: null },
    orderBy: [{ permanente: "desc" }, { createdAt: "desc" }],
    include: {
      exerciseOrigen: { select: { id: true, nombre: true } },
      exerciseSustituto: { select: { id: true, nombre: true } },
    },
  });
  return NextResponse.json({
    equivalencias: filas.map((f) => ({
      id: f.id,
      origen: f.exerciseOrigen,
      sustituto: f.exerciseSustituto,
      propuestaFueraCatalogo: f.propuestaFueraCatalogo,
      motivo: f.motivo,
      permanente: f.permanente,
      createdAt: f.createdAt.toISOString(),
    })),
  });
}

// Alta de una equivalencia decidida en el ejecutor o en "Mi gym" (Bloque 4,
// §9.2). Idempotente por id: es un evento del outbox offline.
export async function POST(req: NextRequest) {
  const atletaId = await getAthleteId();
  const parsed = equivalenciaCreateSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "datos inválidos", detalle: parsed.error.issues }, { status: 400 });
  }
  const d = parsed.data;

  if (d.exerciseSustitutoId === d.exerciseOrigenId) {
    return NextResponse.json({ error: "el sustituto no puede ser el mismo ejercicio" }, { status: 400 });
  }
  const ids = [d.exerciseOrigenId, ...(d.exerciseSustitutoId ? [d.exerciseSustitutoId] : [])];
  const existentes = await prisma.exercise.count({ where: { id: { in: ids } } });
  if (existentes !== ids.length) {
    // 400 y no 500: un 5xx haría que el outbox reintentara para siempre algo
    // que nunca va a entrar.
    return NextResponse.json({ error: "ejercicio inexistente" }, { status: 400 });
  }

  const equivalencia = await prisma.equivalenciaEjercicio.upsert({
    where: { id: d.id },
    // Reintento del mismo evento: no se toca nada (el coach pudo haberla
    // revisado o corregido entre un intento y otro).
    update: {},
    create: {
      id: d.id,
      atletaId,
      exerciseOrigenId: d.exerciseOrigenId,
      exerciseSustitutoId: d.exerciseSustitutoId,
      motivo: d.motivo,
      // "No hay aparato" es lo único que vuelve no disponible al ejercicio.
      // Ocupado, molestia o preferencia son del día: se registran, pero el
      // coach puede seguir prescribiéndolo (y cambiar esto si lo ve distinto).
      permanente: d.motivo === "SIN_EQUIPO",
      origen: d.origen,
      preguntaUsuario: d.preguntaUsuario ?? null,
      respuestaIa: d.respuestaIa ?? null,
      propuestaFueraCatalogo: d.propuestaFueraCatalogo ?? null,
      sessionLogId: d.sessionLogId ?? null,
    },
  });

  return NextResponse.json({ equivalencia }, { status: 201 });
}
