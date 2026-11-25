import { z } from "zod";

const XAI_URL = "https://api.x.ai/v1/chat/completions";
// Más holgado que la celebración (8 s): aquí hay un catálogo entero en el
// prompt y la respuesta es JSON estructurado. Pasado esto, el flujo manual.
const TIMEOUT_MS = 20_000;

export interface EjercicioParaIA {
  id: string;
  nombre: string;
  grupo: string;
  patron: string;
  equipo: string;
  unilateral: boolean;
  disponible: boolean;
}

export interface ContextoEquivalencia {
  ejercicio: EjercicioParaIA & { secundarios: string[] };
  // Lo que toca hacer de ese ejercicio esta semana, si está en el plan.
  prescripcion: {
    series: number;
    reps: string;
    rir: string | null;
    tecnica: string | null;
  } | null;
  sustitutosPrescritos: { id: string; nombre: string; disponible: boolean }[];
  catalogo: EjercicioParaIA[];
  equivalenciasVigentes: { origen: string; sustituto: string | null; motivo: string; permanente: boolean }[];
  // null = sin restricción.
  repsMinimas: number | null;
  mensajes: { rol: "usuario" | "ia"; texto: string }[];
}

// Lo que tiene que devolver el modelo. Se valida completo: una respuesta que
// no cumple se trata como "la IA no respondió", nunca se muestra a medias.
const respuestaSchema = z.object({
  texto: z.string().min(1).max(1200),
  opciones: z
    .array(z.object({ exercise_id: z.string(), razon: z.string().max(300) }))
    .max(6)
    .default([]),
  fuera_de_catalogo: z
    .object({ nombre: z.string().min(1).max(120), razon: z.string().max(300) })
    .nullable()
    .default(null),
});

export type RespuestaEquivalencia = z.infer<typeof respuestaSchema>;

const SYSTEM_PROMPT = `Eres el asistente de sustituciones de Alejandro en el gimnasio. Él no puede hacer un ejercicio de su rutina (no hay aparato, está ocupado o le molesta) y te pregunta qué hacer en su lugar. Entrena con el programa Min-Max de Jeff Nippard.

Reglas:
- Propón SOLO ejercicios del catálogo que recibes, identificados por su id exacto. Nunca inventes un id.
- Nunca propongas un ejercicio con disponible=false: su gym no lo tiene. Tampoco el mismo ejercicio que quiere sustituir.
- Prioridad: mismo grupo muscular y mismo patrón de movimiento primero. Si el programa ya trae sustitutos prescritos y están disponibles, van primero, en su orden.
- Respeta lo que ya se sabe: las equivalencias vigentes dicen qué ha usado antes en lugar de qué.
- Si el motivo es una molestia, prefiere variantes más estables o con menos carga articular (máquina o polea antes que peso libre) y dilo en una frase.
- Si hay una restricción de repeticiones mínimas, no sugieras cambiar a un rango por debajo de ella.
- Da de 1 a 3 opciones, la mejor primero, cada una con una razón de una frase.
- Si lo que de verdad sería mejor NO está en el catálogo, dilo en fuera_de_catalogo con su nombre; aun así da las mejores opciones que sí estén.
- Si te falta un dato para decidir (por ejemplo qué equipo hay libre), pregunta en "texto" y deja opciones vacío.
- Español de México, tuteo, corto: máximo tres frases en "texto". Sin emojis.

Responde ÚNICAMENTE con un objeto JSON con esta forma exacta:
{"texto": string, "opciones": [{"exercise_id": string, "razon": string}], "fuera_de_catalogo": {"nombre": string, "razon": string} | null}`;

function contextoComoTexto(c: ContextoEquivalencia): string {
  const e = c.ejercicio;
  const lineas = [
    `EJERCICIO QUE NO PUEDE HACER: ${e.nombre} (id ${e.id}) · grupo ${e.grupo}${e.secundarios.length ? ` (secundarios: ${e.secundarios.join(", ")})` : ""} · patrón ${e.patron} · equipo ${e.equipo}${e.unilateral ? " · unilateral" : ""}`,
    c.prescripcion
      ? `PRESCRIPCIÓN DE ESTA SEMANA: ${c.prescripcion.series} series × ${c.prescripcion.reps}${c.prescripcion.rir ? ` · ${c.prescripcion.rir}` : ""}${c.prescripcion.tecnica ? ` · técnica en la última serie: ${c.prescripcion.tecnica}` : ""}`
      : "PRESCRIPCIÓN DE ESTA SEMANA: no está en el plan de la semana (pregunta fuera de sesión).",
    c.sustitutosPrescritos.length
      ? `SUSTITUTOS PRESCRITOS POR EL PROGRAMA: ${c.sustitutosPrescritos.map((s) => `${s.nombre} (id ${s.id}${s.disponible ? "" : ", NO disponible"})`).join("; ")}`
      : "SUSTITUTOS PRESCRITOS POR EL PROGRAMA: ninguno",
    c.repsMinimas != null
      ? `RESTRICCIÓN ACTIVA: mínimo ${c.repsMinimas} repeticiones por serie.`
      : "RESTRICCIÓN DE REPS: ninguna.",
    c.equivalenciasVigentes.length
      ? `EQUIVALENCIAS VIGENTES:\n${c.equivalenciasVigentes.map((q) => `- ${q.origen} → ${q.sustituto ?? "(sin sustituto en catálogo)"} [${q.motivo}${q.permanente ? ", permanente" : ""}]`).join("\n")}`
      : "EQUIVALENCIAS VIGENTES: ninguna.",
    "",
    "CATÁLOGO (id | nombre | grupo | patrón | equipo | unilateral | disponible):",
    ...c.catalogo.map(
      (x) => `${x.id} | ${x.nombre} | ${x.grupo} | ${x.patron} | ${x.equipo} | ${x.unilateral ? "sí" : "no"} | ${x.disponible ? "sí" : "NO"}`
    ),
  ];
  return lineas.join("\n");
}

// Grok a veces envuelve el JSON en ```json … ``` aunque se le pida crudo.
function extraerJson(texto: string): unknown {
  const limpio = texto.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const inicio = limpio.indexOf("{");
  const fin = limpio.lastIndexOf("}");
  if (inicio < 0 || fin <= inicio) throw new Error("sin JSON");
  return JSON.parse(limpio.slice(inicio, fin + 1));
}

// Pregunta a Grok por un equivalente. Cualquier fallo —sin API key, no-2xx,
// timeout, JSON que no valida— devuelve null: el llamador responde "la IA no
// respondió" y el flujo manual de sustitución sigue intacto (§9.3).
export async function grokEquivalencia(contexto: ContextoEquivalencia): Promise<RespuestaEquivalencia | null> {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(XAI_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.XAI_MODEL || "grok-4.5",
        max_tokens: 700,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "system", content: contextoComoTexto(contexto) },
          ...contexto.mensajes.map((m) => ({
            role: m.rol === "usuario" ? ("user" as const) : ("assistant" as const),
            content: m.texto,
          })),
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const data = await res.json();
    const contenido: unknown = data?.choices?.[0]?.message?.content;
    if (typeof contenido !== "string") return null;

    const parsed = respuestaSchema.safeParse(extraerJson(contenido));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
