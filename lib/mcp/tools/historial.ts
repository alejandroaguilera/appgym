import { prisma } from "@/lib/prisma";
import { localDayString, dateOnlyString, localDateRangeBounds } from "@/lib/date";
import { esSerieDeTrabajo, sumVolumenKg } from "@/lib/logic/volumen";
import { resolveCycleForDate } from "@/lib/logic/week-cycle";
import { incrementoLb, kgALb } from "@/lib/mcp/units";
import { salidaMinMax } from "@/lib/mcp/prescripcion";

// Techo de sesiones por respuesta. No es un límite de la base sino de lo que
// cabe razonablemente en una respuesta de herramienta; al alcanzarlo se dice
// explícitamente (SPEC §5.2: "nunca truncar en silencio").
const MAX_SESIONES = 120;

// SPEC §5.2. Prescripción y ejecución en una sola llamada, en crudo: los
// cortes por semana, ejercicio, tonelaje o volumen los hace el coach.
export async function historial(
  atletaId: string,
  args: { desde: string; hasta: string; incluir_series?: boolean }
) {
  const incluirSeries = args.incluir_series ?? true;

  // El rango se aplica sobre `iniciadaEn`, NO sobre `finalizadaEn` (SPEC §3).
  // `finalizadaEn` es nullable: una sesión real que llegó por sendBeacon puede
  // no tenerlo, y filtrar por ahí la deja fuera sin ninguna señal de error.
  // Es el bug exacto que tuvo /api/v1/export/sessions.
  const rango = localDateRangeBounds(args.desde, args.hasta);
  if (!rango.gte || !rango.lt) {
    throw new Error(
      `Rango de fechas inválido: desde="${args.desde}" hasta="${args.hasta}". Usa el formato YYYY-MM-DD.`
    );
  }

  const [sesiones, totalSesiones, prs, metricas, bloques, equivalencias] = await Promise.all([
    prisma.sessionLog.findMany({
      where: { atletaId, archivadaEn: null, iniciadaEn: rango },
      orderBy: { iniciadaEn: "asc" },
      take: MAX_SESIONES,
      include: {
        setLogs: {
          orderBy: [{ exerciseId: "asc" }, { numeroSerie: "asc" }],
          include: { exercise: { select: { nombre: true, grupoMuscularPrimario: true, unilateral: true } } },
        },
      },
    }),
    prisma.sessionLog.count({ where: { atletaId, archivadaEn: null, iniciadaEn: rango } }),
    prisma.personalRecord.findMany({
      where: { atletaId, logradoEn: rango },
      orderBy: { logradoEn: "asc" },
      include: { exercise: { select: { nombre: true } } },
    }),
    prisma.bodyMetric.findMany({
      where: { atletaId, fecha: { gte: new Date(`${args.desde}T00:00:00.000Z`), lte: new Date(`${args.hasta}T00:00:00.000Z`) } },
      orderBy: { fecha: "asc" },
    }),
    // Los bloques que se solapan con el rango: su prescripción es el "contra
    // qué" de todo lo ejecutado. Sin esto el coach ve reps y pesos sin saber
    // qué se había pedido.
    prisma.block.findMany({
      where: { atletaId, fechaInicio: { lte: rango.lt }, fechaFin: { gte: rango.gte } },
      orderBy: { fechaInicio: "asc" },
      include: {
        sessionTemplates: {
          orderBy: { orden: "asc" },
          include: {
            templateExercises: {
              orderBy: { orden: "asc" },
              include: {
                exercise: { select: { nombre: true, equipo: true, incrementoMinimoKg: true, unilateral: true } },
              },
            },
          },
        },
        weekOverrides: { orderBy: { numeroSemana: "asc" } },
        weekCycles: { orderBy: { numeroSemana: "asc" } },
        weekPrescriptions: {
          orderBy: [{ numeroSemana: "asc" }, { orden: "asc" }],
          include: {
            exercise: { select: { nombre: true, equipo: true, incrementoMinimoKg: true, unilateral: true } },
          },
        },
      },
    }),
    // Las equivalencias decididas en el rango (Bloque 4, §9.4): qué no se
    // pudo hacer, por qué y con qué se sustituyó.
    prisma.equivalenciaEjercicio.findMany({
      where: { atletaId, createdAt: rango },
      orderBy: { createdAt: "asc" },
      include: {
        exerciseOrigen: { select: { nombre: true } },
        exerciseSustituto: { select: { nombre: true } },
      },
    }),
  ]);

  // Nombres de los sustitutos prescritos, que se guardan como ids sueltos.
  const idsSustitutos = [
    ...new Set(
      bloques.flatMap((b) => [
        ...b.sessionTemplates.flatMap((t) => t.templateExercises.flatMap((te) => te.sustitutosIds)),
        ...b.weekPrescriptions.flatMap((p) => p.sustitutosIds),
      ])
    ),
  ];
  const nombres = new Map(
    (idsSustitutos.length
      ? await prisma.exercise.findMany({ where: { id: { in: idsSustitutos } }, select: { id: true, nombre: true } })
      : []
    ).map((e) => [e.id, e.nombre])
  );

  // Etiquetar cada sesión con la semana que el atleta realmente vio cuando la
  // entrenó. Calcularla por calendario daría otro número.
  const todosLosCiclos = bloques.flatMap((b) => b.weekCycles);
  const templateABloque = new Map<string, string>();
  for (const b of bloques) for (const t of b.sessionTemplates) templateABloque.set(t.id, b.id);

  return {
    rango: { desde: args.desde, hasta: args.hasta, filtrado_por: "iniciadaEn" },
    truncado: totalSesiones > sesiones.length,
    ...(totalSesiones > sesiones.length
      ? {
          nota_truncado: `Hay ${totalSesiones} sesiones en el rango y se devolvieron las primeras ${sesiones.length}. Acota el rango con desde/hasta para ver el resto.`,
        }
      : {}),

    bloques: bloques.map((b) => ({
      id: b.id,
      nombre: b.nombre,
      estado: b.estado,
      fecha_inicio: dateOnlyString(b.fechaInicio),
      fecha_fin: dateOnlyString(b.fechaFin),
      notas: b.notas,
      semanas: b.weekCycles.map((c) => ({
        numero: c.numeroSemana,
        iniciada_en: c.iniciadaEn.toISOString(),
        cerrada_en: c.cerradaEn?.toISOString() ?? null,
      })),
      // Los ajustes semanales aplicados: qué prescribió el coach antes y con
      // qué resultado (SPEC §5.2).
      ajustes_semanales: b.weekOverrides.map((o) => ({
        numero_semana: o.numeroSemana,
        delta_series: o.deltaSeries,
        rir_objetivo: o.rirObjetivo,
        nota: o.nota,
      })),
      plantillas: b.sessionTemplates.map((t) => ({
        id: t.id,
        letra: t.clave,
        nombre: t.nombre,
        notas: t.notas,
        ejercicios: t.templateExercises.map((te) => ({
          template_exercise_id: te.id,
          ejercicio_id: te.exerciseId,
          nombre: te.exercise.nombre,
          orden: te.orden,
          series: te.seriesObjetivo,
          reps_min: te.repsMin,
          reps_max: te.repsMax,
          unidad_reps: te.unidadReps,
          rir_objetivo: te.rirObjetivo,
          descanso_seg: te.descansoSeg,
          incremento_minimo_lb: incrementoLb(te.exercise),
          unilateral: te.exercise.unilateral,
          ...salidaMinMax(te, nombres),
          // La plantilla no guarda carga: sin prescripción semanal la app la
          // calcula por doble progresión a partir de la última sesión.
          nota: te.notas,
        })),
      })),
      // Lo que el coach prescribió semana por semana con ajustar_semana. Es
      // el "contra qué" real de cada sesión: cuando una (semana, sesión)
      // aparece aquí, esta lista sustituyó por completo a la de la plantilla.
      prescripciones_semanales: [...new Set(b.weekPrescriptions.map((p) => p.numeroSemana))].map((n) => ({
        numero_semana: n,
        sesiones: b.sessionTemplates
          .map((t) => ({
            letra: t.clave,
            ejercicios: b.weekPrescriptions
              .filter((p) => p.numeroSemana === n && p.sessionTemplateId === t.id)
              .map((p) => ({
                ejercicio_id: p.exerciseId,
                nombre: p.exercise.nombre,
                orden: p.orden,
                series: p.seriesObjetivo,
                reps_min: p.repsMin,
                reps_max: p.repsMax,
                unidad_reps:
                  p.unidadReps ?? t.templateExercises.find((te) => te.exerciseId === p.exerciseId)?.unidadReps ?? "REPS",
                rir_objetivo: p.rirObjetivo,
                peso_objetivo_lb: p.pesoObjetivoKg != null ? kgALb(p.pesoObjetivoKg) : null,
                unilateral: p.exercise.unilateral,
                descanso_seg: p.descansoSeg,
                ...salidaMinMax(p, nombres),
                nota: p.nota,
              })),
          }))
          .filter((s) => s.ejercicios.length > 0),
      })),
    })),

    // Las sesiones sin series SÍ se devuelven aquí, a diferencia de `estado`,
    // que las excluye de todo conteo: el coach ve el dato crudo y distingue
    // solo entre un entrenamiento y un ejecutor que se abrió por error.
    sesiones: sesiones.map((s) => {
      // Tonelaje: todo lo que no es calentamiento (incluye las bajadas de un
      // drop set). Series de trabajo: sólo TRABAJO/FALLO, sin las bajadas.
      const noCalentamiento = s.setLogs.filter((x) => x.tipo !== "CALENTAMIENTO");
      const trabajo = s.setLogs.filter((x) => esSerieDeTrabajo(x.tipo));
      const blockId = s.sessionTemplateId ? templateABloque.get(s.sessionTemplateId) : undefined;
      const ciclo = resolveCycleForDate(
        todosLosCiclos.filter((c) => !blockId || c.blockId === blockId),
        s.iniciadaEn
      );
      return {
        id: s.id,
        fecha: localDayString(s.iniciadaEn),
        iniciada_en: s.iniciadaEn.toISOString(),
        finalizada_en: s.finalizadaEn?.toISOString() ?? null,
        estado: s.estado,
        numero_semana: ciclo?.numeroSemana ?? null,
        session_template_id: s.sessionTemplateId,
        duracion_activa_min: s.duracionActivaSeg ? Math.round(s.duracionActivaSeg / 60) : null,
        // Score de recuperación del reloj (0-100) capturado al cerrar. Desde
        // el Bloque 4 sustituye a energia_1a5, que sólo traen sesiones viejas.
        recuperacion_pct: s.recuperacionPct,
        energia_1a5: s.energia1a5,
        sueno_horas_previas: s.suenoHorasPrevias,
        peso_corporal_kg: s.pesoCorporalKg,
        notas: s.notas,
        series_de_trabajo: trabajo.length,
        // Los ejercicios unilaterales cuentan doble: se registra un lado.
        volumen_lb: Math.round(kgALb(sumVolumenKg(noCalentamiento))),
        ...(incluirSeries
          ? {
              series: s.setLogs.map((set) => ({
                ejercicio: set.exercise.nombre,
                ejercicio_id: set.exerciseId,
                grupo_muscular: set.exercise.grupoMuscularPrimario,
                numero_serie: set.numeroSerie,
                peso_lb: kgALb(set.pesoKg),
                reps: set.reps,
                // true = peso_lb y reps son de UN lado (convención del
                // ejecutor para unilaterales); el volumen ya los cuenta doble.
                unilateral: set.exercise.unilateral,
                rir: set.rir,
                // TRABAJO | CALENTAMIENTO | DROPSET (bajada de un drop set) | FALLO
                tipo: set.tipo,
                // Técnica de intensidad tras la última serie: parciales o
                // myo-reps en reps_extra, pausa estática en segundos_extra.
                reps_extra: set.repsExtra,
                segundos_extra: set.segundosExtra,
                es_pr: set.esPr,
                molestia: set.molestiaFlag
                  ? { zona: set.molestiaZona, nivel_1a10: set.molestiaNivel1a10 }
                  : null,
                notas: set.notas,
              })),
            }
          : {}),
      };
    }),

    equivalencias: equivalencias.map((q) => ({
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
      pregunta_usuario: q.preguntaUsuario,
      respuesta_ia: q.respuestaIa,
      nota: q.nota,
      session_log_id: q.sessionLogId,
      revisada_por_coach: q.revisadaPorCoachEn != null,
      revocada: q.revocadaEn != null,
    })),

    prs: prs.map((pr) => ({
      ejercicio: pr.exercise.nombre,
      tipo: pr.tipo,
      valor: pr.tipo === "REPS_A_PESO" ? pr.valor : kgALb(pr.valor),
      unidad: pr.tipo === "REPS_A_PESO" ? "reps" : "lb",
      peso_lb: pr.pesoKg != null ? kgALb(pr.pesoKg) : null,
      reps: pr.reps,
      pr_anterior: pr.prAnteriorValor != null
        ? pr.tipo === "REPS_A_PESO"
          ? pr.prAnteriorValor
          : kgALb(pr.prAnteriorValor)
        : null,
      fecha: localDayString(pr.logradoEn),
    })),

    // Métricas corporales en kg, no en libras (SPEC §5): es la unidad en la
    // que Alejandro las lee en la báscula.
    metricas_corporales: metricas.map((m) => ({
      fecha: dateOnlyString(m.fecha),
      peso_kg: m.pesoKg,
      grasa_pct: m.grasaPct,
      grasa_visceral: m.grasaVisceral,
      masa_muscular_kg: m.masaMuscularKg,
      cintura_cm: m.cinturaCm,
      pecho_cm: m.pechoCm,
      brazo_d_cm: m.brazoDCm,
      muslo_d_cm: m.musloDCm,
    })),
  };
}
