import { prisma } from "@/lib/prisma";
import { detectAndSavePRs } from "@/lib/services/closeSession";
import { esSerieDeTrabajo } from "@/lib/logic/volumen";

// Una sesión sin actividad en este tiempo ya no es un entrenamiento en curso:
// nadie descansa doce horas entre series.
export const HORAS_PARA_CIERRE_AUTOMATICO = 12;
const UMBRAL_MS = HORAS_PARA_CIERRE_AUTOMATICO * 60 * 60 * 1000;

export interface CierreAutomatico {
  sessionLogId: string;
  estado: "COMPLETADA" | "ABANDONADA";
  finalizadaEn: Date;
}

// Cierre automático de sesiones abandonadas (Bloque 4, §2).
//
// La app crea el SessionLog al abrir una sesión, así que cada vez que
// Alejandro sale del gym sin tocar "Finalizar" queda una fila EN_PROGRESO para
// siempre: sus series no cuentan en ningún resumen y `estado` alerta cada
// semana. No es un descuido puntual sino una clase recurrente, y por eso se
// resuelve con una regla y no pidiéndole que la cierre.
//
// Regla: sesión EN_PROGRESO cuya última actividad (la última serie
// registrada, o el inicio si no hay series) tiene más de 12 horas →
//   · con alguna serie que no sea calentamiento: COMPLETADA, con
//     `finalizadaEn` en la hora de la última serie (la sesión terminó cuando
//     dejó de entrenar, no cuando el servidor se dio cuenta) y detección de PRs;
//   · sin ninguna: ABANDONADA, con `finalizadaEn` = `iniciadaEn`. Esa igualdad
//     exacta es la marca de "la abandonó el servidor por vacía": si después
//     llegan series atrasadas del teléfono, `upsertSetLog` la reconoce y la
//     regresa a EN_PROGRESO para que el siguiente barrido la cierre bien.
//
// Corre de forma perezosa (en /api/today y al inicio de `estado`): no hay
// cron en este despliegue y no hace falta — nadie ve el dato entre una
// consulta y la siguiente.
//
// Idempotente y segura ante concurrencia: cada cierre es un UPDATE
// condicionado a que la fila siga EN_PROGRESO, así que dos llamadas
// simultáneas no cierran dos veces, y los PRs van detrás del reclamo atómico
// de `prsDetectadosEn`. No toca ningún WeekCycle: no abre ni cierra semanas.
// La sesión cae en el ciclo que contenga su `finalizadaEn`, que es donde se
// entrenó.
export async function cerrarSesionesAbandonadas(
  atletaId: string,
  ahora: Date = new Date()
): Promise<CierreAutomatico[]> {
  const limite = new Date(ahora.getTime() - UMBRAL_MS);

  // Prefiltro barato por inicio: una sesión iniciada hace menos de 12 h no
  // puede tener 12 h sin actividad.
  const candidatas = await prisma.sessionLog.findMany({
    where: { atletaId, estado: "EN_PROGRESO", iniciadaEn: { lt: limite } },
    select: {
      id: true,
      iniciadaEn: true,
      setLogs: { select: { tipo: true, completadaEn: true } },
    },
  });

  const cierres: CierreAutomatico[] = [];

  for (const s of candidatas) {
    const ultimaSerie = s.setLogs.reduce<Date | null>(
      (max, set) => (max === null || set.completadaEn > max ? set.completadaEn : max),
      null
    );
    // Una serie con hora futura (reloj del teléfono mal puesto) no puede
    // mantener viva la sesión para siempre.
    const ultimaActividad = ultimaSerie && ultimaSerie <= ahora ? ultimaSerie : (ultimaSerie ? ahora : s.iniciadaEn);
    if (ultimaActividad > limite) continue;

    // Trabajo = series de trabajo. Ni calentamientos ni bajadas sueltas.
    const conTrabajo = s.setLogs.some((set) => esSerieDeTrabajo(set.tipo));
    const estado = conTrabajo ? ("COMPLETADA" as const) : ("ABANDONADA" as const);

    const { count } = await prisma.sessionLog.updateMany({
      // Las dos condiciones se revalidan en el propio UPDATE: que siga
      // EN_PROGRESO y que no haya entrado ninguna serie reciente desde que se
      // leyó arriba (el outbox del teléfono puede estar drenando ahora mismo).
      where: { id: s.id, estado: "EN_PROGRESO", setLogs: { none: { completadaEn: { gt: limite, lte: ahora } } } },
      data: {
        estado,
        finalizadaEn: conTrabajo ? ultimaActividad : s.iniciadaEn,
        // Aproximación honesta: del inicio a la última serie. Las pausas viven
        // sólo en el teléfono, así que no se pueden descontar.
        ...(conTrabajo
          ? { duracionActivaSeg: Math.max(0, Math.round((ultimaActividad.getTime() - s.iniciadaEn.getTime()) / 1000)) }
          : {}),
      },
    });
    if (count === 0) continue; // otra llamada la cerró, o el atleta la cerró a mano

    if (conTrabajo) await detectAndSavePRs(s.id, atletaId, ultimaActividad);
    cierres.push({ sessionLogId: s.id, estado, finalizadaEn: conTrabajo ? ultimaActividad : s.iniciadaEn });
  }

  return cierres;
}
