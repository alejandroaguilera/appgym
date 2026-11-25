import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { getAthleteId } from "@/lib/athlete";
import { estado } from "@/lib/mcp/tools/estado";
import { historial } from "@/lib/mcp/tools/historial";
import { catalogoEjercicios } from "@/lib/mcp/tools/catalogo";
import { ajustarSemana, ErrorAccionable } from "@/lib/mcp/tools/ajustar-semana";
import { crearBloque } from "@/lib/mcp/tools/crear-bloque";
import { ajustarEquivalencia } from "@/lib/mcp/tools/ajustar-equivalencia";

// Las herramientas devuelven objetos; el protocolo espera contenido. Un solo
// bloque de texto con el JSON indentado es lo que mejor leen los clientes hoy
// (structuredContent aún no lo consumen todos por igual).
function json(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

// Un error de herramienta tiene que ser accionable, no un stack trace
// (SPEC §5.6): el coach debe poder corregir sin ver el código.
function problema(mensaje: string) {
  return { content: [{ type: "text" as const, text: mensaje }], isError: true };
}

const DIA = /^\d{4}-\d{2}-\d{2}$/;

// Peso en LIBRAS y TOTAL (las dos mancuernas sumadas, o el valor de la placa).
// La única excepción son los ejercicios unilaterales, que se registran y se
// prescriben por lado. Se redondea al incremento real del equipo al guardarlo.
const pesoLb = z
  .number()
  .positive()
  .describe(
    "Peso objetivo en LIBRAS y TOTAL: en mancuernas es la suma de las dos (50 = 2 × 25 lb), en poleas y máquinas el valor de la placa. EXCEPCIÓN: en ejercicios con unilateral: true es el peso de UN lado, que es como Alejandro lo registra. Se redondea al incremento mínimo del equipo. Omítelo para que la app calcule la carga por doble progresión."
  );

const ejercicioPrescrito = z.object({
  ejercicio_id: z.string().describe("Id real del catálogo. Resuélvelo con catalogo_ejercicios; un nombre no sirve. Un ejercicio con disponible: false se rechaza."),
  orden: z.number().int().min(1).describe("Posición del ejercicio dentro de la sesión."),
  series: z.number().int().min(1).describe("Series de TRABAJO. Los calentamientos van aparte, en calentamientos_min/max."),
  reps_min: z.number().int().min(1),
  reps_max: z.number().int().min(1).nullable().optional(),
  unidad_reps: z
    .enum(["REPS", "SEGUNDOS"])
    .optional()
    .describe('"SEGUNDOS" para ejercicios por tiempo (colgado, planchas): reps_min/reps_max son entonces segundos. Por defecto REPS.'),
  rir_objetivo: z
    .number()
    .int()
    .min(0)
    .max(4)
    .nullable()
    .optional()
    .describe("RIR para todas las series. Si el RIR cambia por serie usa rir_por_serie y omite este."),
  rir_por_serie: z
    .array(z.number().int().min(0).max(4))
    .nullable()
    .optional()
    .describe("RIR de cada serie, en orden. Su largo debe ser exactamente `series`. Ej. Min-Max Fase 1: series 2, rir_por_serie [1, 0]. 0 = al fallo."),
  reps_por_serie: z
    .array(z.object({ min: z.number().int().min(1), max: z.number().int().min(1) }))
    .nullable()
    .optional()
    .describe("Rango de reps distinto por serie, en orden; largo = `series`. Ej. press 1 × 4-6 y luego 1 × 20: series 2, reps_por_serie [{min:4,max:6},{min:20,max:20}]. Es la forma de prescribir el mismo ejercicio con dos rangos: NO lo dupliques en la sesión. La primera serie es la de referencia para subir carga."),
  calentamientos_min: z.number().int().min(0).max(4).nullable().optional().describe("Mínimo de series de calentamiento antes de la primera serie de trabajo (0-4)."),
  calentamientos_max: z
    .number()
    .int()
    .min(0)
    .max(4)
    .nullable()
    .optional()
    .describe("Máximo de series de calentamiento (0-4). La app calcula la carga de cada una con el protocolo del programa (por este máximo) sobre el peso objetivo. No cuentan como series de trabajo."),
  sustitutos: z
    .array(z.string())
    .max(3)
    .nullable()
    .optional()
    .describe("Hasta 3 ids del catálogo, en orden de preferencia. Alejandro los ve como 'Opción 1 / Opción 2' al sustituir en el gym."),
  descanso_seg: z.number().int().min(0).nullable().optional().describe("Descanso en segundos. Con descanso_max_seg es el MÍNIMO del rango (cuando avisa el temporizador)."),
  descanso_max_seg: z.number().int().min(0).nullable().optional().describe("Tope del descanso cuando se prescribe en rango (ej. 1-2 min: descanso_seg 60, descanso_max_seg 120)."),
  es_opcional: z.boolean().optional().describe("true = si no se hace, la sesión no queda incompleta."),
  tecnica_ultima_serie: z
    .enum(["PARCIALES_ESTIRAMIENTO", "DROP_SET", "MYO_REPS", "PAUSA_ESTATICA"])
    .nullable()
    .optional()
    .describe("Técnica de intensidad tras la última serie. La app muestra la instrucción y registra: reps_extra (parciales, myo-reps), segundos_extra (pausa estática) o cada bajada como una serie tipo DROPSET (drop set)."),
  agrupacion: z
    .string()
    .max(8)
    .nullable()
    .optional()
    .describe('Superserie: los ejercicios de la sesión con la misma etiqueta (ej. "S1") se muestran juntos y el descanso corre solo después del último. Deben ir consecutivos en `orden`.'),
});

export function registerTools(server: McpServer): void {
  server.registerTool(
    "estado",
    {
      title: "Estado actual del entrenamiento",
      description:
        "Orientación completa en una llamada: bloque activo, semana en curso, semana que cerró, la semana que toca prescribir, última sesión, adherencia, peso corporal y PRs recientes. Llámala SIEMPRE al inicio de la conversación antes de cualquier otra cosa. Una 'semana' es un ciclo de progreso identificado por numero_semana dentro del bloque, no una semana de calendario. Los pesos de gimnasio salen en libras (totales, nunca por lado); las métricas corporales en kg.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => json(await estado(await getAthleteId()))
  );

  server.registerTool(
    "historial",
    {
      title: "Historial crudo de un rango",
      description:
        "Todo lo ocurrido entre dos fechas, en crudo y en una sola respuesta: los bloques con su prescripción (plantillas y prescripciones semanales: series, reps, RIR por serie, calentamientos, sustitutos, técnicas), las sesiones con todas sus series (peso, reps, RIR, tipo, reps_extra/segundos_extra, molestias) y su recuperacion_pct, los PRs, las métricas corporales, los ajustes semanales y las equivalencias de ejercicios decididas en el rango. Úsala para comparar lo prescrito contra lo ejecutado antes de decidir la progresión. Los cortes por semana, ejercicio o volumen los calculas tú. Filtra por fecha de inicio de sesión. Pesos de gimnasio en libras y totales, salvo en series con unilateral: true, donde peso y reps son de un lado. Métricas corporales en kg.",
      inputSchema: z.object({
        desde: z.string().regex(DIA, "Usa el formato YYYY-MM-DD").describe("Primer día del rango, inclusive (YYYY-MM-DD)."),
        hasta: z.string().regex(DIA, "Usa el formato YYYY-MM-DD").describe("Último día del rango, inclusive (YYYY-MM-DD)."),
        incluir_series: z
          .boolean()
          .optional()
          .describe("Si es false, omite las series individuales y deja solo los totales por sesión. Por defecto true."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      try {
        return json(await historial(await getAthleteId(), args));
      } catch (e) {
        return problema(e instanceof Error ? e.message : String(e));
      }
    }
  );

  server.registerTool(
    "catalogo_ejercicios",
    {
      title: "Catálogo de ejercicios",
      description:
        "El catálogo de ejercicios con su id, nombre, alias (incluye el nombre en inglés del programa), grupo muscular, patrón de movimiento, equipo, incremento mínimo de carga, video_url, si es unilateral y si está `disponible` en el gym de Alejandro (con sus equivalencias_vigentes cuando no lo está). Necesaria antes de escribir: las herramientas de prescripción exigen ids reales, nunca crean un ejercicio a partir de un nombre inventado y rechazan los no disponibles.",
      inputSchema: z.object({
        busqueda: z
          .string()
          .optional()
          .describe("Filtro por nombre, alias o grupo muscular (subcadena, sin importar acentos ni mayúsculas). Sin este parámetro devuelve el catálogo completo."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => json(await catalogoEjercicios(await getAthleteId(), args))
  );

  server.registerTool(
    "ajustar_semana",
    {
      title: "Prescribir la semana que sigue",
      description:
        "Escribe la prescripción de una semana del bloque activo: carga, series, reps, RIR (por serie si hace falta), calentamientos, sustitutos, descanso en rango, técnicas de intensidad, superseries y qué ejercicios entran o salen. Es la herramienta que usas cada semana después de revisar el progreso.\n\nLas sesiones que incluyas quedan definidas por completo para esa semana: la lista de ejercicios que mandes REEMPLAZA la de la plantilla —con todo: calentamientos, sustitutos, técnica y agrupación que no mandes NO se heredan— y la nota de cada ejercicio reemplaza la anterior (nunca se acumulan). Las sesiones que no menciones se quedan con el plan base del bloque.\n\nUn peso prescrito sustituye el cálculo automático de la app para esa semana; si lo omites, la app sigue calculando por doble progresión. Pesos en LIBRAS y TOTALES (por lado solo en ejercicios unilaterales).\n\nSolo acepta semanas sobre las que todavía no se ha entrenado. Llamarla dos veces sobre la misma semana deja un solo ajuste.",
      inputSchema: z.object({
        numero_semana: z
          .number()
          .int()
          .min(1)
          .describe("Número de semana dentro del bloque activo, tal como lo devuelve `estado` en semana_a_prescribir.numero."),
        sesiones: z
          .array(
            z.object({
              letra: z.string().min(1).max(1).describe("Letra de la sesión en el bloque (A, B, C…)."),
              ejercicios: z.array(ejercicioPrescrito.extend({
                peso_objetivo_lb: pesoLb.nullable().optional(),
                nota: z
                  .string()
                  .nullable()
                  .optional()
                  .describe("Nota para ESTA semana. Reemplaza la anterior por completo — no escribas una nota que hable de otra semana."),
              })),
            })
          )
          .min(1),
        nota_semana: z
          .string()
          .nullable()
          .optional()
          .describe("Foco general de la semana. Se muestra en la pantalla de Hoy."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      try {
        return json(await ajustarSemana(await getAthleteId(), args));
      } catch (e) {
        if (e instanceof ErrorAccionable) return problema(e.message);
        throw e;
      }
    }
  );

  server.registerTool(
    "crear_bloque",
    {
      title: "Crear un bloque de entrenamiento",
      description:
        "Abre un ciclo nuevo: define qué sesiones lo componen y con qué ejercicios, incluida toda su prescripción estructural (RIR por serie, calentamientos, sustitutos, descanso en rango, opcionales, unidad en segundos, técnicas y superseries). Es la operación ocasional — la decisión de cuándo cerrar un bloque y arrancar el siguiente es tuya, a partir del progreso, no de un calendario fijo.\n\nActivar un bloque deja el anterior en COMPLETADO. Aquí se define la estructura, no las cargas: prescribe las cargas después con ajustar_semana.\n\nUn bloque sobre el que ya se entrenó no puede reescribirse.",
      inputSchema: z.object({
        id: z
          .string()
          .optional()
          .describe("Solo para corregir un bloque recién creado sobre el que aún no se entrena. Omítelo para crear uno nuevo."),
        nombre: z.string().min(1),
        fecha_inicio: z.string().regex(DIA, "Usa el formato YYYY-MM-DD"),
        fecha_fin: z.string().regex(DIA, "Usa el formato YYYY-MM-DD"),
        notas: z.string().nullable().optional(),
        activar: z
          .boolean()
          .optional()
          .describe("Por defecto true: lo deja ACTIVO y pasa el bloque anterior a COMPLETADO. Con false queda en BORRADOR."),
        sesiones: z
          .array(
            z.object({
              letra: z.string().min(1).max(1).describe("Un solo carácter: A, B, C…"),
              nombre: z.string().min(1).describe('Nombre visible de la sesión, ej. "Upper A".'),
              orden: z.number().int().min(1).optional(),
              notas: z.string().nullable().optional(),
              ejercicios: z.array(ejercicioPrescrito.extend({
                nota: z.string().nullable().optional(),
              })).min(1),
            })
          )
          .min(1),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      try {
        return json(await crearBloque(await getAthleteId(), args));
      } catch (e) {
        if (e instanceof ErrorAccionable) return problema(e.message);
        throw e;
      }
    }
  );

  server.registerTool(
    "ajustar_equivalencia",
    {
      title: "Revisar o corregir una equivalencia de ejercicio",
      description:
        "Las equivalencias son la memoria de lo que Alejandro no puede hacer en su gym y qué hace en su lugar. Las crea él al sustituir un ejercicio (chat de IA, sustituto prescrito o búsqueda) diciendo por qué; las nuevas aparecen en `estado` como equivalencias_sin_revisar. Una equivalencia PERMANENTE (motivo SIN_EQUIPO) deja el ejercicio origen como no disponible: ajustar_semana y crear_bloque lo rechazan.\n\nAcciones:\n- \"revisar\": la marcas como vista (sale de la alerta). Puedes corregir de paso sustituto_id, permanente, motivo o nota.\n- \"revocar\": deja de aplicar; el ejercicio vuelve a estar disponible. Con exercise_origen_id revoca todas las vigentes de ese ejercicio.\n- \"fijar\": define la equivalencia que manda. Con `id` corrige esa; con `exercise_origen_id` crea una tuya y revoca las demás vigentes de ese ejercicio.",
      inputSchema: z.object({
        id: z.string().optional().describe("Id de la equivalencia (de estado.equivalencias_sin_revisar o catalogo_ejercicios.equivalencias_vigentes)."),
        exercise_origen_id: z
          .string()
          .optional()
          .describe("Id del ejercicio que no se puede hacer. Úsalo en vez de `id` para crear una equivalencia (fijar) o para revisar/revocar todas las de ese ejercicio."),
        accion: z.enum(["revisar", "revocar", "fijar"]),
        sustituto_id: z.string().nullable().optional().describe("Id del ejercicio que lo reemplaza. null = sin sustituto en el catálogo."),
        permanente: z
          .boolean()
          .optional()
          .describe("true = el gym no lo tiene: el ejercicio origen queda no disponible hasta revocar. false = fue circunstancial (ocupado, preferencia). Por defecto true al crear con fijar."),
        motivo: z.enum(["SIN_EQUIPO", "OCUPADO", "MOLESTIA", "PREFERENCIA"]).optional(),
        nota: z.string().nullable().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      try {
        return json(await ajustarEquivalencia(await getAthleteId(), args));
      } catch (e) {
        if (e instanceof ErrorAccionable) return problema(e.message);
        throw e;
      }
    }
  );
}
