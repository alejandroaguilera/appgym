import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAthleteId } from "@/lib/athlete";
import { grokEquivalencia } from "@/lib/ai/equivalencia";
import { equivalenciasVigentes } from "@/lib/logic/disponibilidad";
import { getOrCreateOpenCycle } from "@/lib/logic/week-cycle";
import { resolveWeekOverride } from "@/lib/logic/week-resolve";
import { resolveWeekPlan, type PlanItem } from "@/lib/logic/week-plan";
import { formatRepsRange, formatRir } from "@/lib/format";
import { TECNICA_INFO } from "@/lib/logic/prescripcion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  exerciseId: z.string().min(1),
  sessionTemplateId: z.string().nullable().optional(),
  // Tope al hilo: es un chat corto para llegar a una decisión, no una
  // conversación abierta, y cada turno viaja completo al modelo.
  mensajes: z
    .array(z.object({ rol: z.enum(["usuario", "ia"]), texto: z.string().min(1).max(1200) }))
    .min(1)
    .max(12),
});

const SIN_RESPUESTA = "La IA no respondió; usa Sustituir ejercicio";

// Cómo se prescribió este ejercicio esta semana, si está en el plan. Se busca
// primero en la sesión desde la que se pregunta y, si no, en cualquiera del
// bloque activo (la pregunta también llega desde Perfil → "Mi gym").
async function planDelEjercicio(
  atletaId: string,
  exerciseId: string,
  sessionTemplateId: string | null
): Promise<PlanItem | null> {
  const block = await prisma.block.findFirst({
    where: { atletaId, estado: "ACTIVO" },
    include: {
      sessionTemplates: {
        orderBy: { orden: "asc" },
        include: { templateExercises: { orderBy: { orden: "asc" }, include: { exercise: true } } },
      },
      weekOverrides: true,
    },
  });
  if (!block) return null;

  const cycle = await getOrCreateOpenCycle(atletaId, block.id);
  const override = resolveWeekOverride(block.weekOverrides, cycle.numeroSemana);
  const prescripciones = await prisma.weekPrescription.findMany({
    where: { blockId: block.id, numeroSemana: cycle.numeroSemana },
    orderBy: { orden: "asc" },
    include: { exercise: true },
  });

  const plantillas = [...block.sessionTemplates].sort(
    (a, b) => Number(b.id === sessionTemplateId) - Number(a.id === sessionTemplateId)
  );
  for (const t of plantillas) {
    const plan = resolveWeekPlan(
      t.templateExercises,
      prescripciones.filter((p) => p.sessionTemplateId === t.id),
      override
    );
    const item = plan.find((i) => i.exerciseId === exerciseId);
    if (item) return item;
  }
  return null;
}

// Chat de equivalencias (Bloque 4, §9.3). La IA sólo propone; lo que decide
// Alejandro se guarda aparte, en POST /api/equivalencias.
export async function POST(req: NextRequest) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "datos inválidos", detalle: parsed.error.issues }, { status: 400 });
  }
  const { exerciseId, mensajes } = parsed.data;
  const atletaId = await getAthleteId();

  const [catalogo, vigentes, usuario] = await Promise.all([
    prisma.exercise.findMany({ orderBy: [{ grupoMuscularPrimario: "asc" }, { nombre: "asc" }] }),
    equivalenciasVigentes(atletaId),
    prisma.user.findUnique({ where: { id: atletaId }, select: { repsMinimasRestriccion: true } }),
  ]);
  const porId = new Map(catalogo.map((e) => [e.id, e]));
  const ejercicio = porId.get(exerciseId);
  if (!ejercicio) return NextResponse.json({ error: "ejercicio inexistente" }, { status: 404 });

  const noDisponibles = new Set(vigentes.filter((v) => v.permanente).map((v) => v.exerciseOrigenId));
  const item = await planDelEjercicio(atletaId, exerciseId, parsed.data.sessionTemplateId ?? null);

  const paraIA = (e: (typeof catalogo)[number]) => ({
    id: e.id,
    nombre: e.nombre,
    grupo: e.grupoMuscularPrimario,
    patron: e.patronMovimiento,
    equipo: e.equipo,
    unilateral: e.unilateral,
    disponible: !noDisponibles.has(e.id),
  });

  const respuesta = await grokEquivalencia({
    ejercicio: { ...paraIA(ejercicio), secundarios: ejercicio.gruposSecundarios },
    prescripcion: item
      ? {
          series: item.seriesObjetivo,
          reps: formatRepsRange(item),
          rir: formatRir(item),
          tecnica: item.tecnicaUltimaSerie ? TECNICA_INFO[item.tecnicaUltimaSerie].nombre : null,
        }
      : null,
    sustitutosPrescritos: (item?.sustitutosIds ?? [])
      .map((id) => porId.get(id))
      .filter((e): e is NonNullable<typeof e> => e != null)
      .map((e) => ({ id: e.id, nombre: e.nombre, disponible: !noDisponibles.has(e.id) })),
    catalogo: catalogo.map(paraIA),
    equivalenciasVigentes: vigentes.map((v) => ({
      origen: porId.get(v.exerciseOrigenId)?.nombre ?? v.exerciseOrigenId,
      sustituto: v.sustitutoNombre ?? v.propuestaFueraCatalogo,
      motivo: v.motivo,
      permanente: v.permanente,
    })),
    repsMinimas: usuario?.repsMinimasRestriccion ?? null,
    mensajes,
  });

  if (!respuesta) return NextResponse.json({ error: SIN_RESPUESTA }, { status: 502 });

  // El modelo propone; el servidor decide qué es una opción válida. Fuera los
  // ids que no existen (alucinados), el propio ejercicio, los no disponibles y
  // los repetidos — nunca se le muestra a Alejandro algo que no puede tocar.
  const vistos = new Set<string>();
  const opciones = respuesta.opciones
    .filter((o) => {
      if (o.exercise_id === exerciseId || noDisponibles.has(o.exercise_id) || vistos.has(o.exercise_id)) return false;
      if (!porId.has(o.exercise_id)) return false;
      vistos.add(o.exercise_id);
      return true;
    })
    .slice(0, 4)
    .map((o) => {
      const e = porId.get(o.exercise_id)!;
      return {
        exercise: {
          id: e.id,
          nombre: e.nombre,
          incrementoMinimoKg: e.incrementoMinimoKg,
          grupoMuscularPrimario: e.grupoMuscularPrimario,
          unilateral: e.unilateral,
          videoUrl: e.videoUrl,
        },
        razon: o.razon,
      };
    });

  return NextResponse.json({
    texto: respuesta.texto,
    opciones,
    fuera_de_catalogo: respuesta.fuera_de_catalogo,
  });
}
