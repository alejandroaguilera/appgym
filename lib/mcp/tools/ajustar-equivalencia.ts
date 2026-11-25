import { prisma } from "@/lib/prisma";
import { localDayString } from "@/lib/date";
import { ErrorAccionable } from "@/lib/mcp/prescripcion";

type Motivo = "SIN_EQUIPO" | "OCUPADO" | "MOLESTIA" | "PREFERENCIA";

export interface AjustarEquivalenciaArgs {
  id?: string;
  exercise_origen_id?: string;
  accion: "revisar" | "revocar" | "fijar";
  sustituto_id?: string | null;
  permanente?: boolean;
  motivo?: Motivo;
  nota?: string | null;
}

// Bloque 4, §9.4.5. Sin esta herramienta el coach podría LEER las
// equivalencias que Alejandro decide en el gym pero no corregirlas: una
// equivalencia mal registrada ("no hay hack" cuando sólo estaba ocupada)
// dejaría el ejercicio bloqueado para siempre.
//
//   revisar → "ya la vi": la quita de la alerta de `estado`. Puede corregir
//             de paso sustituto, permanente o nota.
//   revocar → deja de aplicar ("ya lo tengo"). El ejercicio vuelve a estar
//             disponible si era permanente.
//   fijar   → la equivalencia que manda para un ejercicio. Con `id` corrige
//             una existente; con `exercise_origen_id` crea la del coach y
//             revoca las demás vigentes de ese ejercicio, para que quede una
//             sola fuente de verdad.
export async function ajustarEquivalencia(atletaId: string, args: AjustarEquivalenciaArgs) {
  if (!args.id && !args.exercise_origen_id) {
    throw new ErrorAccionable(
      "Falta a qué equivalencia te refieres: manda `id` (de estado.equivalencias_sin_revisar o catalogo_ejercicios) o `exercise_origen_id` con accion \"fijar\" para crear una."
    );
  }

  if (args.sustituto_id) {
    const sustituto = await prisma.exercise.findUnique({ where: { id: args.sustituto_id }, select: { id: true } });
    if (!sustituto) {
      throw new ErrorAccionable(`No existe ejercicio con id ${args.sustituto_id}. Usa catalogo_ejercicios para resolver el nombre a un id real.`);
    }
  }

  const ahora = new Date();
  let equivalenciaId: string;

  if (args.id) {
    const actual = await prisma.equivalenciaEjercicio.findFirst({ where: { id: args.id, atletaId } });
    if (!actual) {
      throw new ErrorAccionable(`No existe la equivalencia ${args.id}. Las vigentes salen en catalogo_ejercicios (equivalencias_vigentes) y las nuevas en estado.`);
    }
    if (args.sustituto_id && args.sustituto_id === actual.exerciseOrigenId) {
      throw new ErrorAccionable("El sustituto no puede ser el mismo ejercicio que se está sustituyendo.");
    }

    const correcciones = {
      ...(args.sustituto_id !== undefined ? { exerciseSustitutoId: args.sustituto_id } : {}),
      ...(args.permanente !== undefined ? { permanente: args.permanente } : {}),
      ...(args.motivo !== undefined ? { motivo: args.motivo } : {}),
      ...(args.nota !== undefined ? { nota: args.nota } : {}),
    };

    // Una sola transacción: corregir esta y, al fijar, revocar las que
    // compiten con ella. A medias quedarían dos equivalencias mandando.
    await prisma.$transaction(async (tx) => {
      await tx.equivalenciaEjercicio.update({
        where: { id: actual.id },
        data:
          args.accion === "revocar"
            ? {
                ...(args.nota !== undefined ? { nota: args.nota } : {}),
                revocadaEn: actual.revocadaEn ?? ahora,
                revisadaPorCoachEn: actual.revisadaPorCoachEn ?? ahora,
              }
            : {
                ...correcciones,
                revisadaPorCoachEn: ahora,
                // "fijar" sobre una revocada la vuelve a poner en vigor.
                ...(args.accion === "fijar" ? { revocadaEn: null } : {}),
              },
      });
      if (args.accion === "fijar") {
        await tx.equivalenciaEjercicio.updateMany({
          where: { atletaId, exerciseOrigenId: actual.exerciseOrigenId, revocadaEn: null, id: { not: actual.id } },
          data: { revocadaEn: ahora, revisadaPorCoachEn: ahora },
        });
      }
    });
    equivalenciaId = actual.id;
  } else {
    const origenId = args.exercise_origen_id!;
    const origen = await prisma.exercise.findUnique({ where: { id: origenId }, select: { id: true } });
    if (!origen) {
      throw new ErrorAccionable(`No existe ejercicio con id ${origenId}. Usa catalogo_ejercicios para resolver el nombre a un id real.`);
    }

    if (args.accion === "fijar") {
      if (args.sustituto_id === origenId) {
        throw new ErrorAccionable("El sustituto no puede ser el mismo ejercicio que se está sustituyendo.");
      }
      const permanente = args.permanente ?? true;
      const creada = await prisma.$transaction(async (tx) => {
        await tx.equivalenciaEjercicio.updateMany({
          where: { atletaId, exerciseOrigenId: origenId, revocadaEn: null },
          data: { revocadaEn: ahora, revisadaPorCoachEn: ahora },
        });
        return tx.equivalenciaEjercicio.create({
          data: {
            atletaId,
            exerciseOrigenId: origenId,
            exerciseSustitutoId: args.sustituto_id ?? null,
            motivo: args.motivo ?? (permanente ? "SIN_EQUIPO" : "PREFERENCIA"),
            permanente,
            nota: args.nota ?? null,
            origen: "COACH",
            revisadaPorCoachEn: ahora,
          },
        });
      });
      equivalenciaId = creada.id;
    } else {
      // revisar / revocar por ejercicio: aplica a todas las vigentes de ese
      // ejercicio. Es el "ya lo tiene" dicho sin buscar el id.
      // Se fijan primero las filas afectadas: la que se devuelve tiene que
      // ser una de ellas, no "la más nueva del ejercicio" (que puede ser una
      // ya revocada de antes).
      const afectadas = await prisma.equivalenciaEjercicio.findMany({
        where: { atletaId, exerciseOrigenId: origenId, revocadaEn: null },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      if (afectadas.length === 0) {
        throw new ErrorAccionable("Ese ejercicio no tiene equivalencias vigentes. Para crear una usa accion \"fijar\" con sustituto_id.");
      }
      await prisma.equivalenciaEjercicio.updateMany({
        where: { id: { in: afectadas.map((f) => f.id) } },
        data: args.accion === "revocar" ? { revocadaEn: ahora, revisadaPorCoachEn: ahora } : { revisadaPorCoachEn: ahora },
      });
      equivalenciaId = afectadas[0].id;
    }
  }

  // Se relee: lo que ve el coach es lo que quedó, no lo que pidió.
  const q = await prisma.equivalenciaEjercicio.findUniqueOrThrow({
    where: { id: equivalenciaId },
    include: { exerciseOrigen: { select: { nombre: true } }, exerciseSustituto: { select: { nombre: true } } },
  });
  const vigentesDelOrigen = await prisma.equivalenciaEjercicio.count({
    where: { atletaId, exerciseOrigenId: q.exerciseOrigenId, revocadaEn: null, permanente: true },
  });

  return {
    equivalencia: {
      id: q.id,
      fecha: localDayString(q.createdAt),
      ejercicio_origen_id: q.exerciseOrigenId,
      ejercicio_origen: q.exerciseOrigen.nombre,
      sustituto_id: q.exerciseSustitutoId,
      sustituto: q.exerciseSustituto?.nombre ?? null,
      propuesta_fuera_de_catalogo: q.propuestaFueraCatalogo,
      motivo: q.motivo,
      permanente: q.permanente,
      origen: q.origen,
      nota: q.nota,
      revisada_por_coach: q.revisadaPorCoachEn != null,
      revocada: q.revocadaEn != null,
    },
    // Lo que importa para prescribir: si el ejercicio origen se puede usar.
    ejercicio_origen_disponible: vigentesDelOrigen === 0,
  };
}
