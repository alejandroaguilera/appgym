import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAthleteId } from "@/lib/athlete";
import { sessionLogSchema, type SessionLogInput } from "@/lib/validation/session";

// Descarte de una sesión: borrado real. Los SetLog caen por onDelete: Cascade.
// Idempotente como el upsert, y por la misma razón: el mismo evento puede
// llegar por el drenado normal del outbox y por el fallback de sendBeacon.
// Borrar cero filas la segunda vez es el resultado correcto.
export async function deleteSessionLog(id: string): Promise<number> {
  const atletaId = await getAthleteId();
  // Si el servidor ya la había cerrado sola y detectó PRs, esos PRs apuntan a
  // series que están por desaparecer: se van con ellas. (Los de volumen de
  // sesión no llevan serie asociada y no se pueden atribuir.)
  const series = await prisma.setLog.findMany({
    where: { sessionLogId: id, sessionLog: { atletaId } },
    select: { id: true },
  });
  if (series.length > 0) {
    await prisma.personalRecord.deleteMany({ where: { atletaId, setLogId: { in: series.map((x) => x.id) } } });
  }
  const { count } = await prisma.sessionLog.deleteMany({ where: { id, atletaId } });
  return count;
}

// Idempotent by id: resending the same SessionLog (e.g. via the pagehide
// sendBeacon fallback racing the normal outbox drain) is always safe —
// it's a plain upsert, never a duplicate insert. §5.2/§5.3.
//
// Una sesión que el servidor ya cerró no se reabre desde el cliente (Bloque 4,
// §2). El cierre automático de sesiones abandonadas ocurre sin que el teléfono
// se entere: su copia local sigue EN_PROGRESO y cualquier evento rezagado del
// outbox —o el "Cerrarla" del aviso de sesión vieja, que manda ABANDONADA— la
// regresaría de estado y la sacaría otra vez de los resúmenes. Lo único que
// puede cambiar una sesión cerrada es un cierre explícito del cliente:
// COMPLETADA siempre entra, porque ahí sí hay una persona diciendo "terminé".
export async function upsertSessionLog(input: SessionLogInput) {
  const data = sessionLogSchema.parse(input);

  const cierre = {
    finalizadaEn: data.finalizadaEn ? new Date(data.finalizadaEn) : null,
    estado: data.estado,
    duracionActivaSeg: data.duracionActivaSeg,
    energia1a5: data.energia1a5,
    // undefined (cliente viejo que no manda el campo) = no tocar.
    recuperacionPct: data.recuperacionPct,
    suenoHorasPrevias: data.suenoHorasPrevias,
    pesoCorporalKg: data.pesoCorporalKg,
    notas: data.notas,
    sincronizadaEn: new Date(),
  };

  const existente = await prisma.sessionLog.findUnique({ where: { id: data.id }, select: { id: true } });

  if (!existente) {
    try {
      return await prisma.sessionLog.create({
        data: {
          ...cierre,
          recuperacionPct: data.recuperacionPct ?? null,
          id: data.id,
          atletaId: data.atletaId,
          scheduledSessionId: data.scheduledSessionId,
          sessionTemplateId: data.sessionTemplateId,
          iniciadaEn: new Date(data.iniciadaEn),
        },
      });
    } catch (e) {
      // Otro envío del mismo evento la creó entre la lectura y el alta: se
      // sigue por el camino de actualización, que es idempotente.
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    }
  }

  // La condición de estado va DENTRO del UPDATE, no en una lectura previa: así
  // un cierre automático que ocurra justo en medio no puede ser pisado.
  //   · COMPLETADA (cierre explícito) entra siempre.
  //   · ABANDONADA sólo sobre una sesión que no esté COMPLETADA.
  //   · EN_PROGRESO sólo sobre una que siga EN_PROGRESO.
  const estadosQuePuedePisar =
    data.estado === "COMPLETADA"
      ? undefined
      : data.estado === "ABANDONADA"
        ? { in: ["EN_PROGRESO" as const, "ABANDONADA" as const] }
        : ("EN_PROGRESO" as const);

  await prisma.sessionLog.updateMany({
    where: { id: data.id, ...(estadosQuePuedePisar ? { estado: estadosQuePuedePisar } : {}) },
    data: cierre,
  });
  return prisma.sessionLog.findUniqueOrThrow({ where: { id: data.id } });
}
