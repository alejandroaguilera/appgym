import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAthleteId } from "@/lib/athlete";

export async function GET() {
  const atletaId = await getAthleteId();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: atletaId } });
  return NextResponse.json({
    unidadPeso: user.unidadPeso,
    nombre: user.nombre,
    email: user.email,
    exportToken: user.exportToken,
    repsMinimasRestriccion: user.repsMinimasRestriccion,
  });
}

// Cada campo es independiente: sólo se escribe lo que viene en el body. Antes
// cualquier PUT sin `unidadPeso` la regresaba a KG, así que no se podía
// guardar otro ajuste sin pisar la unidad.
const settingsSchema = z.object({
  regenerateExportToken: z.boolean().optional(),
  unidadPeso: z.enum(["KG", "LB"]).optional(),
  // null = sin restricción (Bloque 4, §10).
  repsMinimasRestriccion: z.number().int().min(1).max(50).nullable().optional(),
});

export async function PUT(req: NextRequest) {
  const atletaId = await getAthleteId();
  const parsed = settingsSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "datos inválidos", detalle: parsed.error.issues }, { status: 400 });
  }
  const body = parsed.data;

  // Regenerar sobrescribe el campo — invalida el token anterior
  // automáticamente, no hace falta una tabla de tokens múltiples.
  if (body.regenerateExportToken) {
    const exportToken = randomBytes(24).toString("hex");
    await prisma.user.update({ where: { id: atletaId }, data: { exportToken } });
    return NextResponse.json({ exportToken });
  }

  const user = await prisma.user.update({
    where: { id: atletaId },
    data: {
      ...(body.unidadPeso !== undefined ? { unidadPeso: body.unidadPeso } : {}),
      ...(body.repsMinimasRestriccion !== undefined ? { repsMinimasRestriccion: body.repsMinimasRestriccion } : {}),
    },
  });
  return NextResponse.json({
    unidadPeso: user.unidadPeso,
    repsMinimasRestriccion: user.repsMinimasRestriccion,
  });
}
