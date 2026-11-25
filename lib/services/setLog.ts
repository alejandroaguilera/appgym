import { prisma } from "@/lib/prisma";
import { setLogSchema, type SetLogInput } from "@/lib/validation/setLog";
import { esSerieDeTrabajo } from "@/lib/logic/volumen";

// Idempotent by id. §5.7 conflict rule (latest timestamp_cliente wins) is
// approximated here via `version`: an incoming write only overwrites an
// existing row if its version is >= the stored one, so a stale resend from
// a slow device can't clobber a newer edit. Full audit-log retention of the
// superseded version is deferred — out of scope for this single-device v1,
// flagged rather than silently dropped.
export async function upsertSetLog(sessionLogId: string, input: SetLogInput) {
  const data = setLogSchema.parse({ ...input, sessionLogId });

  const existing = await prisma.setLog.findUnique({ where: { id: data.id } });
  if (existing && existing.version > data.version) {
    return existing;
  }

  // Serie de trabajo que llega tarde a una sesión que el servidor ya había
  // abandonado por vacía (el teléfono no tenía señal y el cierre automático
  // corrió antes de que drenara el outbox). Se reconoce por la marca que deja
  // ese cierre —finalizadaEn idéntico a iniciadaEn— y se regresa a
  // EN_PROGRESO: el siguiente barrido la cierra como COMPLETADA con sus PRs.
  // Una sesión que el atleta abandonó a mano no lleva esa marca y no se toca.
  if (!existing && esSerieDeTrabajo(data.tipo)) {
    const sesion = await prisma.sessionLog.findUnique({
      where: { id: data.sessionLogId },
      select: { estado: true, iniciadaEn: true, finalizadaEn: true },
    });
    if (
      sesion?.estado === "ABANDONADA" &&
      sesion.finalizadaEn != null &&
      sesion.finalizadaEn.getTime() === sesion.iniciadaEn.getTime()
    ) {
      await prisma.sessionLog.updateMany({
        where: { id: data.sessionLogId, estado: "ABANDONADA", finalizadaEn: sesion.iniciadaEn },
        data: { estado: "EN_PROGRESO", finalizadaEn: null },
      });
    }
  }

  return prisma.setLog.upsert({
    where: { id: data.id },
    create: {
      id: data.id,
      sessionLogId: data.sessionLogId,
      exerciseId: data.exerciseId,
      numeroSerie: data.numeroSerie,
      pesoKg: data.pesoKg,
      reps: data.reps,
      rir: data.rir,
      tipo: data.tipo,
      completadaEn: new Date(data.completadaEn),
      descansoRealSeg: data.descansoRealSeg,
      notas: data.notas,
      molestiaFlag: data.molestiaFlag,
      molestiaZona: data.molestiaZona,
      molestiaNivel1a10: data.molestiaNivel1a10,
      repsExtra: data.repsExtra ?? null,
      segundosExtra: data.segundosExtra ?? null,
      version: data.version,
    },
    update: {
      pesoKg: data.pesoKg,
      reps: data.reps,
      rir: data.rir,
      tipo: data.tipo,
      descansoRealSeg: data.descansoRealSeg,
      notas: data.notas,
      molestiaFlag: data.molestiaFlag,
      molestiaZona: data.molestiaZona,
      molestiaNivel1a10: data.molestiaNivel1a10,
      // undefined (cliente viejo que no manda el campo) = no tocar.
      repsExtra: data.repsExtra,
      segundosExtra: data.segundosExtra,
      version: data.version,
    },
  });
}

export async function deleteSetLog(id: string) {
  await prisma.setLog.deleteMany({ where: { id } });
}
