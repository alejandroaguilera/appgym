import { prisma } from "@/lib/prisma";
import { getAthleteId } from "@/lib/athlete";
import { sessionLogSchema, type SessionLogInput } from "@/lib/validation/session";

// Descarte de una sesión: borrado real. Los SetLog caen por onDelete: Cascade.
// Idempotente como el upsert, y por la misma razón: el mismo evento puede
// llegar por el drenado normal del outbox y por el fallback de sendBeacon.
// Borrar cero filas la segunda vez es el resultado correcto.
export async function deleteSessionLog(id: string): Promise<number> {
  const atletaId = await getAthleteId();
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

  if (data.estado !== "COMPLETADA") {
    const actual = await prisma.sessionLog.findUnique({ where: { id: data.id } });
    const retrocede =
      actual != null &&
      (actual.estado === "COMPLETADA" || (actual.estado === "ABANDONADA" && data.estado === "EN_PROGRESO"));
    if (retrocede) return actual;
  }

  return prisma.sessionLog.upsert({
    where: { id: data.id },
    create: {
      id: data.id,
      atletaId: data.atletaId,
      scheduledSessionId: data.scheduledSessionId,
      sessionTemplateId: data.sessionTemplateId,
      iniciadaEn: new Date(data.iniciadaEn),
      finalizadaEn: data.finalizadaEn ? new Date(data.finalizadaEn) : null,
      estado: data.estado,
      duracionActivaSeg: data.duracionActivaSeg,
      energia1a5: data.energia1a5,
      recuperacionPct: data.recuperacionPct ?? null,
      suenoHorasPrevias: data.suenoHorasPrevias,
      pesoCorporalKg: data.pesoCorporalKg,
      notas: data.notas,
      sincronizadaEn: new Date(),
    },
    update: {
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
    },
  });
}
