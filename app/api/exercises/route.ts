import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exerciseCreateSchema } from "@/lib/validation/exercise";

// Catalog is small (a few dozen rows), so alias substring matching (spec
// §3: "press banca" must find "press de banca con barra") is done in
// application code rather than fighting Prisma's exact-match array filters.
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim().toLowerCase();
  const all = await prisma.exercise.findMany({ orderBy: { nombre: "asc" } });
  const exercises = q
    ? all.filter(
        (e) =>
          e.nombre.toLowerCase().includes(q) ||
          e.alias.some((a) => a.toLowerCase().includes(q))
      )
    : all;
  return NextResponse.json({ exercises });
}

// Alta de ejercicio. El único cliente hoy es el importador de planes
// (scripts/plan-import.ts), que la usa cuando el plan editado por fuera
// nombra un ejercicio que no está en el catálogo. El 409 por nombre
// duplicado es deliberado: el importador resuelve ejercicios por nombre, así
// que dos filas con el mismo nombre volverían ambigua la siguiente
// importación.
export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = exerciseCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "datos inválidos", detalle: parsed.error.issues }, { status: 400 });
  }

  const duplicado = await prisma.exercise.findFirst({
    where: { nombre: { equals: parsed.data.nombre, mode: "insensitive" } },
  });
  if (duplicado) {
    return NextResponse.json(
      { error: `ya existe un ejercicio llamado "${duplicado.nombre}"`, exercise: duplicado },
      { status: 409 }
    );
  }

  const exercise = await prisma.exercise.create({ data: parsed.data });
  return NextResponse.json({ exercise }, { status: 201 });
}
