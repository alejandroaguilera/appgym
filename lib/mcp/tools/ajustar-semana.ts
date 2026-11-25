import { prisma } from "@/lib/prisma";
import { SET_NO_CALENTAMIENTO } from "@/lib/logic/volumen";
import { enCiclo } from "@/lib/logic/week-cycle";
import { resolveWeekPlan } from "@/lib/logic/week-plan";
import { resolveWeekOverride } from "@/lib/logic/week-resolve";
import { ajustarAIncremento, incrementoLb, kgALb } from "@/lib/mcp/units";
import { idsNoDisponibles, sustitutosRegistrados } from "@/lib/logic/disponibilidad";
import {
  ErrorAccionable,
  advertirAgrupacionesSueltas,
  idsMencionados,
  salidaMinMax,
  validarMinMax,
  type CamposMinMax,
} from "@/lib/mcp/prescripcion";

export { ErrorAccionable };

export interface EjercicioPrescrito extends CamposMinMax {
  orden: number;
  peso_objetivo_lb?: number | null;
  nota?: string | null;
}

export interface SesionPrescrita {
  letra: string;
  ejercicios: EjercicioPrescrito[];
}

// SPEC §5.5, la herramienta principal. Escribe cómo se ve la semana que viene:
// carga, reps, series, RIR y qué ejercicios entran o salen.
//
// La prescripción vive en WeekPrescription, un modelo nuevo: antes no había
// dónde guardar carga por ejercicio y por semana (ver §0.4 del reporte). Las
// filas de una (semana, plantilla) son la lista completa de esa sesión, así
// que reescribir una semana es borrar y volver a crear, no parchear.
export async function ajustarSemana(
  atletaId: string,
  args: { numero_semana: number; sesiones: SesionPrescrita[]; nota_semana?: string | null }
) {
  const block = await prisma.block.findFirst({
    where: { atletaId, estado: "ACTIVO" },
    include: {
      sessionTemplates: {
        orderBy: { orden: "asc" },
        include: {
          templateExercises: { orderBy: { orden: "asc" }, include: { exercise: true } },
        },
      },
      weekOverrides: true,
    },
  });

  if (!block) {
    throw new ErrorAccionable(
      "No hay ningún bloque ACTIVO sobre el que prescribir. Usa crear_bloque para abrir uno primero."
    );
  }

  const templateIds = block.sessionTemplates.map((t) => t.id);
  const porLetra = new Map(block.sessionTemplates.map((t) => [t.clave.toUpperCase(), t]));

  // ── Guarda 2: sólo semanas del bloque vigente que no hayan quedado atrás ──
  const ciclo = await prisma.weekCycle.findUnique({
    where: { blockId_numeroSemana: { blockId: block.id, numeroSemana: args.numero_semana } },
  });

  if (ciclo?.cerradaEn) {
    throw new ErrorAccionable(
      `La semana ${args.numero_semana} ya cerró el ${ciclo.cerradaEn.toISOString().slice(0, 10)}. No se reescribe lo que ya pasó; prescribe una semana posterior.`
    );
  }

  // ── Guarda 1: sólo semanas sin entrenar ──
  // Misma ventana que usa /api/today para decidir qué cuenta como sesión de
  // esta semana, para que el MCP no acepte reescribir algo que la app ya le
  // mostró al atleta como entrenado.
  if (ciclo) {
    const yaEntrenadas = await prisma.sessionLog.count({
      where: {
        atletaId,
        estado: "COMPLETADA",
        archivadaEn: null,
        sessionTemplateId: { in: templateIds },
        ...enCiclo(ciclo),
        setLogs: { some: SET_NO_CALENTAMIENTO },
      },
    });
    if (yaEntrenadas > 0) {
      throw new ErrorAccionable(
        `La semana ${args.numero_semana} ya tiene ${yaEntrenadas} sesión(es) entrenada(s). No se reescribe una semana en curso; prescribe la ${args.numero_semana + 1}.`
      );
    }
  }

  // ── Guarda 4: ids reales, nunca creación silenciosa ──
  // Principales y sustitutos se resuelven juntos: los dos tienen que existir.
  const idsPedidos = idsMencionados(args.sesiones.flatMap((s) => s.ejercicios));
  const ejercicios = await prisma.exercise.findMany({ where: { id: { in: idsPedidos } } });
  const porId = new Map(ejercicios.map((e) => [e.id, e]));
  const faltantes = idsPedidos.filter((id) => !porId.has(id));
  if (faltantes.length > 0) {
    throw new ErrorAccionable(
      `No existe ejercicio con id ${faltantes.join(", ")}. Usa catalogo_ejercicios para resolver el nombre a un id real.`
    );
  }

  const letrasMalas = args.sesiones.map((s) => s.letra.toUpperCase()).filter((l) => !porLetra.has(l));
  if (letrasMalas.length > 0) {
    throw new ErrorAccionable(
      `El bloque "${block.nombre}" no tiene sesión con letra ${letrasMalas.join(", ")}. Las que tiene: ${[...porLetra.keys()].join(", ")}.`
    );
  }

  // Una sesión prescrita dos veces o un ejercicio repetido dentro de una
  // sesión chocarían contra el unique de WeekPrescription con un error crudo
  // de la base. Lo segundo es justo lo que la Fase 2 pide (press 1 × 4-6 y
  // luego 1 × 20): se resuelve con reps_por_serie, no duplicando la fila.
  const letras = args.sesiones.map((s) => s.letra.toUpperCase());
  const letrasRepetidas = [...new Set(letras.filter((l, i) => letras.indexOf(l) !== i))];
  if (letrasRepetidas.length > 0) {
    throw new ErrorAccionable(`La sesión ${letrasRepetidas.join(", ")} viene más de una vez. Manda cada sesión una sola vez con su lista completa de ejercicios.`);
  }
  for (const sesion of args.sesiones) {
    const ids = sesion.ejercicios.map((e) => e.ejercicio_id);
    const repetidos = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    if (repetidos.length > 0) {
      throw new ErrorAccionable(
        `Sesión ${sesion.letra.toUpperCase()}: "${repetidos.map((id) => porId.get(id)!.nombre).join('", "')}" aparece más de una vez. Un ejercicio va una sola vez por sesión; si necesitas rangos distintos en el mismo ejercicio (ej. 1 × 4-6 y luego 1 × 20) usa reps_por_serie.`
      );
    }
  }

  const advertencias: string[] = [];

  // La restricción de reps dejó de estar fija en el código (Bloque 4, §10):
  // vive en el perfil de Alejandro y null significa "sin restricción".
  const [usuario, noDisponibles, registrados] = await Promise.all([
    prisma.user.findUnique({ where: { id: atletaId }, select: { repsMinimasRestriccion: true } }),
    idsNoDisponibles(atletaId),
    sustitutosRegistrados(atletaId),
  ]);

  // ── Armado de filas, con redondeo al incremento real del equipo ──
  const filas = args.sesiones.flatMap((sesion) => {
    const template = porLetra.get(sesion.letra.toUpperCase())!;
    const delaSesion = sesion.ejercicios.map((e) => {
      const ejercicio = porId.get(e.ejercicio_id)!;
      // Si el coach no dice la unidad, se hereda la de la plantilla; así la
      // restricción de reps no se aplica a un colgado o una plancha.
      const unidadEfectiva =
        e.unidad_reps ?? template.templateExercises.find((te) => te.exerciseId === e.ejercicio_id)?.unidadReps ?? "REPS";
      const mm = validarMinMax(
        { ...e, unidad_reps: unidadEfectiva },
        {
          donde: `sesión ${sesion.letra.toUpperCase()}`,
          porId,
          noDisponibles,
          sustitutosRegistrados: registrados,
          repsMinimas: usuario?.repsMinimasRestriccion ?? null,
          advertencias,
        }
      );

      let pesoObjetivoKg: number | null = null;
      if (e.peso_objetivo_lb != null) {
        const { pesoKg, pesoLb, ajustado } = ajustarAIncremento(
          e.peso_objetivo_lb,
          ejercicio.incrementoMinimoKg
        );
        pesoObjetivoKg = pesoKg;
        if (ajustado) {
          advertencias.push(
            `${ejercicio.nombre}: ${e.peso_objetivo_lb} lb no es múltiplo del incremento del equipo (${incrementoLb(ejercicio)} lb). Se guardó ${pesoLb} lb.`
          );
        }
      }

      return {
        blockId: block.id,
        numeroSemana: args.numero_semana,
        sessionTemplateId: template.id,
        exerciseId: e.ejercicio_id,
        orden: e.orden,
        seriesObjetivo: e.series,
        repsMin: mm.repsMin,
        repsMax: mm.repsMax,
        // null = hereda la unidad de la plantilla (ver resolveWeekPlan).
        unidadReps: e.unidad_reps ?? null,
        rirObjetivo: mm.rirObjetivo,
        rirPorSerie: mm.rirPorSerie,
        repsPorSerie: mm.repsPorSerie,
        pesoObjetivoKg,
        descansoSeg: e.descanso_seg ?? null,
        descansoMaxSeg: mm.descansoMaxSeg,
        calentamientosMin: mm.calentamientosMin,
        calentamientosMax: mm.calentamientosMax,
        sustitutosIds: mm.sustitutosIds,
        tecnicaUltimaSerie: mm.tecnicaUltimaSerie,
        agrupacion: mm.agrupacion,
        esOpcional: mm.esOpcional,
        // La nota se reemplaza completa, nunca se agrega (SPEC §5.5): una
        // prescripción vieja presentada como vigente es peor que ninguna.
        nota: e.nota ?? null,
      };
    });
    advertirAgrupacionesSueltas(delaSesion, `Sesión ${sesion.letra.toUpperCase()}`, advertencias);
    return delaSesion;
  });

  // ── Guarda 3: idempotente por (bloque, semana) ──
  // Borrar y recrear dentro de una transacción, no upsert fila por fila: si el
  // coach saca un ejercicio de la semana, el upsert lo dejaría ahí para
  // siempre. Llamar dos veces deja un ajuste, no dos.
  await prisma.$transaction(async (tx) => {
    await tx.weekPrescription.deleteMany({
      where: { blockId: block.id, numeroSemana: args.numero_semana },
    });
    if (filas.length > 0) await tx.weekPrescription.createMany({ data: filas });

    if (args.nota_semana !== undefined) {
      // El foco de la semana ya tenía dónde vivir: WeekOverride.nota es lo que
      // /api/today expone como `focoSemana`. No hacía falta un campo nuevo.
      await tx.weekOverride.upsert({
        where: { blockId_numeroSemana: { blockId: block.id, numeroSemana: args.numero_semana } },
        create: {
          blockId: block.id,
          numeroSemana: args.numero_semana,
          nota: args.nota_semana,
          rirObjetivo: null,
        },
        update: { nota: args.nota_semana },
      });
    }
  });

  // ── Guarda 5: devolver la semana resultante, no asumirla ──
  return leerSemana(block, args.numero_semana, advertencias);
}

type BlockConPlantillas = NonNullable<
  Awaited<
    ReturnType<
      typeof prisma.block.findFirst<{
        include: {
          sessionTemplates: {
            include: { templateExercises: { include: { exercise: true } } };
          };
          weekOverrides: true;
        };
      }>
    >
  >
>;

// Se relee desde la base y se pasa por resolveWeekPlan —el mismo resolvedor que
// usa /api/today— en vez de devolver lo que se acaba de escribir. Así lo que ve
// el coach es literalmente lo que va a ver Alejandro en la app.
async function leerSemana(block: BlockConPlantillas, numeroSemana: number, advertencias: string[]) {
  const prescripciones = await prisma.weekPrescription.findMany({
    where: { blockId: block.id, numeroSemana },
    orderBy: { orden: "asc" },
    include: { exercise: true },
  });
  const override = resolveWeekOverride(block.weekOverrides, numeroSemana);
  const idsSustitutos = [
    ...new Set([
      ...prescripciones.flatMap((p) => p.sustitutosIds),
      ...block.sessionTemplates.flatMap((t) => t.templateExercises.flatMap((te) => te.sustitutosIds)),
    ]),
  ];
  const nombres = new Map(
    (idsSustitutos.length
      ? await prisma.exercise.findMany({ where: { id: { in: idsSustitutos } }, select: { id: true, nombre: true } })
      : []
    ).map((e) => [e.id, e.nombre])
  );
  const notaSemana =
    (await prisma.weekOverride.findUnique({
      where: { blockId_numeroSemana: { blockId: block.id, numeroSemana } },
    }))?.nota ?? null;

  return {
    bloque: { id: block.id, nombre: block.nombre },
    numero_semana: numeroSemana,
    nota_semana: notaSemana,
    ...(advertencias.length > 0 ? { advertencias } : {}),
    sesiones: block.sessionTemplates.map((t) => {
      const delTemplate = prescripciones.filter((p) => p.sessionTemplateId === t.id);
      const plan = resolveWeekPlan(t.templateExercises, delTemplate, override);
      return {
        letra: t.clave,
        nombre: t.nombre,
        // "coach" = esta sesión quedó prescrita para la semana. "plantilla" =
        // no se tocó y Alejandro verá el plan base con el peso calculado.
        origen: plan[0]?.origen ?? "plantilla",
        ejercicios: plan.map((i) => ({
          ejercicio_id: i.exerciseId,
          nombre: i.exercise.nombre,
          orden: i.orden,
          series: i.seriesObjetivo,
          reps_min: i.repsMin,
          reps_max: i.repsMax,
          unidad_reps: i.unidadReps,
          rir_objetivo: i.rirObjetivo,
          peso_objetivo_lb: i.pesoObjetivoKg != null ? kgALb(i.pesoObjetivoKg) : null,
          // En un ejercicio unilateral el peso es el de UN lado.
          unilateral: i.exercise.unilateral,
          descanso_seg: i.descansoSeg,
          ...salidaMinMax({ ...i, repsPorSerie: i.repsPorSerie }, nombres),
          nota: i.notas,
        })),
      };
    }),
  };
}
