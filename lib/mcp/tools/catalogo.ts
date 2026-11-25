import { prisma } from "@/lib/prisma";
import { localDayString } from "@/lib/date";
import { incrementoLb } from "@/lib/mcp/units";
import { equivalenciasVigentes } from "@/lib/logic/disponibilidad";

function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

// SPEC §5.3. Existe porque las escrituras exigen `ejercicio_id` reales: sin
// esto el coach tendría que adivinar ids o inventar nombres, y un nombre
// inventado nunca debe crear un ejercicio en silencio.
export async function catalogoEjercicios(atletaId: string, args: { busqueda?: string }) {
  const q = args.busqueda?.trim();

  // El catálogo es chico (un centenar de filas): se filtra en memoria para
  // que la búsqueda sea por subcadena, sin acentos y también sobre los alias.
  // Con el filtro de Prisma un alias sólo coincidía completo y exacto, así
  // que "leg curl" no encontraba "Lying Leg Curl".
  const [todos, vigentes] = await Promise.all([
    prisma.exercise.findMany({ orderBy: [{ grupoMuscularPrimario: "asc" }, { nombre: "asc" }] }),
    equivalenciasVigentes(atletaId),
  ]);

  const aguja = q ? normalizar(q) : null;
  const ejercicios = aguja
    ? todos.filter(
        (e) =>
          normalizar(e.nombre).includes(aguja) ||
          normalizar(e.grupoMuscularPrimario).includes(aguja) ||
          e.alias.some((a) => normalizar(a).includes(aguja))
      )
    : todos;

  const porOrigen = new Map<string, typeof vigentes>();
  for (const v of vigentes) porOrigen.set(v.exerciseOrigenId, [...(porOrigen.get(v.exerciseOrigenId) ?? []), v]);

  return {
    total: ejercicios.length,
    busqueda: q ?? null,
    ejercicios: ejercicios.map((e) => {
      const equivalencias = porOrigen.get(e.id) ?? [];
      return {
        id: e.id,
        nombre: e.nombre,
        alias: e.alias,
        grupo_muscular_primario: e.grupoMuscularPrimario,
        grupos_secundarios: e.gruposSecundarios,
        patron_movimiento: e.patronMovimiento,
        equipo: e.equipo,
        // true = el peso y las reps se registran y se prescriben por UN lado.
        unilateral: e.unilateral,
        // El salto de carga más chico que permite el equipo. Prescribir un peso
        // que no es múltiplo de esto es prescribir algo que no existe en el rack.
        incremento_minimo_lb: incrementoLb(e),
        video_url: e.videoUrl,
        // false = el gym de Alejandro no lo tiene (equivalencia permanente
        // vigente). ajustar_semana y crear_bloque lo rechazan, como ejercicio
        // principal y como sustituto.
        disponible: !equivalencias.some((v) => v.permanente),
        equivalencias_vigentes: equivalencias.map((v) => ({
          id: v.id,
          sustituto_id: v.exerciseSustitutoId,
          sustituto: v.sustitutoNombre,
          propuesta_fuera_de_catalogo: v.propuestaFueraCatalogo,
          motivo: v.motivo,
          permanente: v.permanente,
          origen: v.origen,
          nota: v.nota,
          fecha: localDayString(v.createdAt),
          revisada_por_coach: v.revisadaPorCoachEn != null,
        })),
      };
    }),
  };
}
