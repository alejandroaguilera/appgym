# Changelog

Historial de rondas de desarrollo de appgym. Cada ronda corresponde a un ciclo
de uso real en el gym seguido de feedback de Alejandro. Los hashes son de
`git log`.

## Ronda 0 — Build inicial (2026-07-31)

Primera versión funcional a partir de `APP-GYM-SPEC.md`: modelo de datos,
ejecutor de sesión con outbox local (IndexedDB) para durabilidad offline,
temporizador de descanso, notificaciones al entrar al ejecutor.

- `564e848` Build inicial: modelo de datos + ejecutor durable + timer de descanso
- `92cdd2e`/`93ae753` Seed de datos vía endpoint temporal (creado y luego eliminado)
- `a1f1e82` Permiso de notificaciones al entrar al ejecutor
- `1b82b6e` Fix: la página raíz no cargaba en iOS Safari (`redirect()` de Server
  Component mal manejado por Safari — reemplazado por un 307 real en
  `next.config.ts`)
- `353dfc0` Primera ronda de feedback en iPhone 16 Pro Max
- `d9aad44` Cargar las notas por ejercicio y el contexto del bloque reales del
  plan de coaching
- `e59222b` Redondear peso en la conversión lb→kg (tanto al guardar como en el
  texto de objetivo-hoy)
- `98172af` Mostrar series/reps/RIR/descanso prescritos; fix de un default de
  calentamiento que quedaba obsoleto (closure viejo en el `useEffect` de
  precarga, corría antes de que el contexto terminara de cargar)
- `ba2a0c4` La progresión semanal ya no le impone un RIR a un ejercicio cuyo
  plan no define uno (calentamiento)
- `c95512b` Rediseño de la arquitectura de información, dashboard nuevo,
  ejecutor reconstruido como acordeón

## Ronda 2 — Normalización y lectura (2026-08-01)

- `b396680` Normalización de `grupoMuscularPrimario` a 10 familias musculares
  fijas (antes texto libre inconsistente)
- `6022071` Endpoints de lectura de sesiones (`GET /api/sessions`,
  `GET /api/sessions/[id]`)

## Ronda 3 — Historial real, kg, bugs (2026-08-03)

- `851576f` Historial real (antes placeholder), peso corporal en kg, tags
  musculares, y una serie de fixes de bugs reportados en uso real

## Ronda 4 — Archivado, Historial dividido, gráficas, export API (2026-08-03)

- `3682433` Parte 1: mecanismo de archivado de sesiones, Historial dividido en
  Entrenamiento/Corporal, gráficas SVG de métricas corporales (peso/grasa/
  masa muscular) con edición de registros, indicador de sincronización ya no
  persistente
- `96155f5` Parte 2: API de exportación de solo lectura (spec §7.1/§7.2) —
  token Bearer por usuario, 6 endpoints en `/api/v1/export/*`, export en
  Markdown

### Bug encontrado y arreglado durante la verificación de esta ronda

Al agregar el archivado, el nuevo `PUT /api/sessions/[id]` (archivar/
desarchivar) **reemplazó sin querer** el `PUT` que ya existía en esa misma
ruta para sincronizar el cierre de sesión (`upsertSessionLog` +
`detectAndSavePRs`). El cierre normal de sesión dejó de guardar nada por esa
vía — solo seguía funcionando el fallback de emergencia (`sendBeacon` al
salir de pantalla), lo que generó PRs duplicados por reintentos sin
protección compartida entre las dos vías.

- `f36a6ec` Primer intento de fix (guarda por `setLogId` — insuficiente, no
  cubría empates de peso ni PRs tipo VOLUMEN)
- `2006544` Limpieza puntual #1 (295 de 408 duplicados)
- `aa542f2` **Fix real**: `PUT` vuelve a ser sincronización de sesión,
  `PATCH` es archivar/restaurar (verbos separados, ya no compiten). Guarda de
  idempotencia reemplazada por un reclamo atómico de un solo uso
  (`SessionLog.prsDetectadosEn`, nueva columna) — cierra la ventana de
  carrera entre el fetch inmediato del ejecutor y el fallback de beacon.
- `a0b6ce6` Backfill de `prsDetectadosEn` para sesiones cerradas antes de que
  existiera la columna (encontrado al verificar en vivo: un reenvío tardío
  del outbox local podía volver a disparar la detección sobre una sesión
  vieja)
- `1c15842` Limpieza puntual #2 (41 duplicados adicionales por empates de
  peso, 22 sesiones con backfill) — endpoint temporal eliminado tras
  confirmar una segunda corrida en cero

## Ronda 4 — Los tres fallos del export (2026-08-04)

Reportado desde el hub de Coach Alejandro: el export automático llevaba dos
corridas seguidas en `PARCIAL`, 3 de 5 endpoints (`exports/_export.log`). Los
tres fallos eran independientes, pero dos compartían raíz: **fechas calculadas
en UTC cuando el atleta entrena en `America/Mexico_City` (UTC-6)**.

- `59fad1a` Arreglo de los tres fallos.

**`/api/v1/export/sessions` — 200 con datos incompletos (el bug principal).**
`lte: new Date(hasta)` cortaba el rango en la medianoche UTC del día `hasta`,
que en México son las **6 p.m. del día anterior**. La sesión de pierna del 3 de
agosto cerró a las 6:44 p.m. y quedaba fuera por 44 minutos — por eso el
detector de PRs sí la veía y el export no. En general, ningún entrenamiento
posterior a las 6 p.m. locales aparecía en un export del mismo día. Se filtra
ahora por `iniciadaEn` (NOT NULL, y el campo que el payload ya expone como
fecha de la sesión) sobre límites `[gte, lt)` que cubren los días calendario
locales completos, vía el nuevo `localDateRangeBounds` en `lib/date.ts`.

**`/api/v1/export/summary?semana=2026-W32` — HTTP 500.** `new Date("2026-W32")`
es `Invalid Date`: JS no parsea identificadores de semana ISO, y el `NaN`
llegaba hasta Prisma como un `DateTime` inválido. `computeWeekRange` ahora
parsea `YYYY-Www` además de `YYYY-MM-DD`, calcula los límites en huso local (la
ventana UTC anterior iba de domingo 6 p.m. a domingo 5:59 p.m. local, metiendo
los entrenamientos de domingo por la tarde en la semana equivocada) y devuelve
`null` ante entrada no reconocida, para responder 400 en vez de 500.

**`/api/v1/export/markdown?tipo=sesiones` — HTTP 400.** Desajuste de contrato:
el route solo aceptaba `log` y `semanal`. Se agregó la rama, que devuelve
`text/markdown` con la bitácora de cada sesión de la semana separada por `---`,
reusando `generarMarkdownSesion`. Semana vacía devuelve una línea, nunca un
body vacío (el script del hub descarta archivos de cero bytes). Las consultas
de apoyo se hacen en lote para no pagar una por ejercicio por sesión.

`/api/v1/export/metrics` se dejó intacto a propósito: `BodyMetric.fecha` es
`@db.Date`, donde `new Date("2026-08-04")` sí es el límite correcto. Por lo
mismo, las comparaciones contra esa columna en summary y markdown pasan ahora
por `toDateOnlyUTC` en vez de usar los límites con el offset del huso
incrustado.

Verificado en producción: con `desde=2026-05-05`, `hasta=2026-08-02` devuelve
los mismos 6387 bytes que reportaban las dos corridas rotas, y `hasta=2026-08-03`
devuelve 9562 bytes con la sesión de pierna y sus 7 ejercicios.

## Ronda 5 — La semana deja de ser calendario (2026-08-05)

Cinco síntomas del feedback tras la primera semana real de uso, tres de ellos
con la misma raíz: **la app no tenía un concepto de semana de entrenamiento**,
solo aritmética de calendario.

- `311b49b` La semana pasa de calendario a ciclo de progreso, descarte de
  sesión y celebración semanal

**El desfase de modelo.** `numeroSemana` era
`floor((hoy − block.fechaInicio) / 7 días) + 1`: puro reloj. Si Alejandro
tardaba semana y media en hacer sus 4 sesiones, al día 8 la app saltaba a
"Semana 2" con 2 de 4 hechas y le aplicaba el `WeekOverride` de la semana
siguiente a media rotación. Su expectativa —y ahora el modelo— es que la
semana es el agrupador de las 4 sesiones, no una medida de tiempo.

El nuevo `WeekCycle` guarda un ciclo abierto por bloque (`cerradaEn` null).
La Semana N dura hasta completar cada `SessionTemplate` una vez. La migración
hace backfill del ciclo 1 desde `block.fechaInicio`: crearlo en `NOW()` habría
dejado fuera de la ventana lo ya entrenado, que era justo el bug a arreglar.

**"No se tachan los entrenamientos concluidos, parece caché."** No era caché.
`completedTemplateIds` se calculaba con `localDayBounds` — solo el día
calendario local, así que lo entrenado el lunes dejaba de verse completado el
martes. Ahora la ventana es `finalizadaEn >= cycle.iniciadaEn`. Aparte, `/hoy`
solo hacía fetch al montar: se agregó refetch en `visibilitychange` y `online`,
porque el badge depende de `SetLog`s que llegan por el outbox y podían no haber
drenado todavía al aterrizar en la pantalla.

**Se podían reiniciar sesiones ya hechas.** No había guarda en ningún lado.
Ahora `/hoy/[sessionTemplateId]` lee `completedTemplateIds` (la API ya lo
devolvía, la página nunca lo leía), deshabilita INICIAR y corta también dentro
de `handleIniciar` — el botón deshabilitado es la señal, no el mecanismo. Queda
un "Repetirla de todos modos" explícito. Y `siguienteEnCiclo` reemplaza a la
rotación global para elegir la sugerida, que antes podía apuntar a una sesión
ya completada.

**Descartar el entrenamiento en ejecución.** No existía: la única salida era
finalizar, o esperar 6 h a que `SessionRecoveryGate` la marcara `ABANDONADA`.
Es borrado real (`DELETE /api/sessions/[id]`, `SetLog` por cascada) más
limpieza de los seis stores de IndexedDB en una transacción, siguiendo el
patrón atómico de `saveSessionLog`. El `DELETE` entra al final del outbox y
`drain.ts` drena en orden de `seq`, así que gana sobre cualquier `PUT`
pendiente de la misma sesión. Hubo que enseñarle el verbo al beacon: su rama
de sesión hacía `upsertSessionLog` sin mirar el método, así que un lote con
`[PUT sesión, PUT series, DELETE sesión]` reconstruía lo recién descartado y
se tragaba el `DELETE` al fallar con body null.

**Celebración de fin de semana.** Overlay a pantalla completa con fuegos
artificiales en `<canvas>` (sin librería de animación — el proyecto no tiene
ninguna) y un mensaje de Grok (`grok-4.5`, endpoint compatible con OpenAI, sin
SDK) armado desde volumen por grupo muscular, PRs del ciclo, energía promedio y
delta de volumen contra la semana previa. El mensaje se cachea en el ciclo:
recargar Hoy no vuelve a llamar a la API ni cambia el texto ya visto. Sin
`XAI_API_KEY` o si Grok falla, cae a un mensaje determinista con las mismas
cifras — la fiesta nunca depende de un servicio externo. `prefers-reduced-motion`
se consulta con `matchMedia` porque el kill-switch de `globals.css` es CSS y no
alcanza a un canvas.

**La semana no avanza sola.** El overlay no se descarta tocando fuera: cerrar
la semana es un paso explícito, y entrega un resumen en Markdown copiable
(sesiones, volumen por grupo, PRs, molestias) para pasárselo al coach y cargar
los `WeekOverride` de la siguiente antes de que arranque.

**Nombres largos truncados por la etiqueta de grupo muscular.** El nombre
llevaba `truncate` mientras la etiqueta era `shrink-0`, así que el nombre se
comía a sí mismo para dejarle lugar. Ahora envuelve y la etiqueta queda
anclada arriba a la derecha.

`weekNumberForDate` sobrevive solo como fallback del export markdown para
bloques sin ciclos; el número de semana de una sesión histórica se resuelve
por `resolveCycleForDate` para que coincida con el que el atleta vio al
entrenarla.

## Ronda 6 — Servidor MCP y prescripción semanal (2026-08-25)

- `54d00da` Notificar el fin del descanso una sola vez
- `0e36f26` Servidor MCP: transporte, auth y las tres herramientas de lectura
- `30bb14e` Prescripción semanal del coach: `WeekPrescription` y las dos
  escrituras del MCP

**La notificación de descanso se repetía cada 10 segundos.** El `RestTimer`
manda un heartbeat al service worker para re-armar la notificación por si el
navegador lo suspendió y le mató el `setTimeout`. Ese heartbeat nunca paraba:
vencido el descanso, cada latido programaba un `setTimeout` con delay 0 y
volvía a llamar `showNotification` con `renotify`. El worker ahora recuerda qué
target ya notificó y cuál tiene armado, así que un heartbeat repetido es
idempotente; si el worker fue suspendido y revivido pierde ese estado y vuelve
a armar, que es justo para lo que el heartbeat existe.

**Servidor MCP** en `app/api/mcp/[token]`, para que el coach de Claude Cowork
lea el historial y prescriba directo en la base. Cinco herramientas: `estado`,
`historial`, `catalogo_ejercicios`, `ajustar_semana` y `crear_bloque`. Auth por
token largo en el segmento de ruta (un connector remoto sólo guarda una URL),
comparado en tiempo constante; token inválido o `MCP_TOKEN` sin definir dan 404
y no 401, para no confirmarle la ruta a un escaneo. Transporte stateless vía
`mcp-handler` v2, que resultó ser web-standard (`(Request) => Response`) y no
necesitó ningún shim contra el App Router.

**No existía dónde guardar una prescripción semanal.** El spec del MCP asumía
que sí: la app muestra `sugerido: 44.1`, pero ese número no está guardado — lo
calcula `objetivo-hoy.ts` en cada render por doble progresión sobre la última
sesión. `TemplateExercise` no tiene campo de carga y `WeekOverride` sólo mueve
series y RIR del bloque entero. La prescripción por ejercicio vivía en la nota
de texto, que no caduca; por eso la app mostraba "Semana 2 objetivo" durante la
semana 4. `WeekPrescription` es lo que le pone fecha de caducidad: sus filas
para una (semana, plantilla) son la lista completa de esa sesión, así que el
coach mete y saca ejercicios sin tocar el bloque, y al abrir la semana
siguiente sin filas la app vuelve sola al cálculo automático. Un peso prescrito
manda sobre la doble progresión esa semana, y el ejecutor lo etiqueta `coach:`
en vez de `sugerido:` porque son dos cosas con autoridad distinta.

**Fechas de bloque corridas un día.** `Block.fechaInicio/fechaFin` y
`BodyMetric.fecha` son columnas `@db.Date` — vuelven como medianoche UTC, donde
`2026-07-31T00:00:00.000Z` *es* el 31 de julio. Formatearlas con
`localDayString` las llevaba al huso local y las corría al 30. Va
`dateOnlyString`; para timestamps reales (`iniciadaEn`, `logradoEn`) sigue
`localDayString`, que ahí sí importa.

**Las sesiones cerradas por `sendBeacon` no contaban para la semana.** La
ventana del ciclo filtraba sólo por `finalizadaEn`, que es nullable: una sesión
real que llegó por beacon quedaba fuera sin ninguna señal, la semana nunca se
completaba y la celebración no disparaba. Es el mismo bug que tuvo
`/api/v1/export/sessions`. `enCiclo` centraliza el filtro (`finalizadaEn` en
ventana, o `finalizadaEn` null con `iniciadaEn` en ventana) y lo usan
`/api/today`, `week-summary` y la guarda de `ajustar_semana`. El `OR` es
aditivo: nada de lo que ya contaba deja de contar.

## Ronda 7 — Catálogo ampliado y en libras (2026-10-07)

Encargo del coach (`ENCARGO-VPS-catalogo-ejercicios.md`). Todo va en una
migración de datos, `20261007000000_catalogo_ampliado`, resuelta por nombre.

- **26 ejercicios nuevos** (54 en total): los 22 del encargo (pecho pasa de 2 a
  6) y la otra mitad de los cuatro combinados.
- **Combinados separados.** "Sentadilla goblet o hack", "Prensa a una pierna o
  step-up", "Jalón al pecho o dominada asistida" y "Crunch en polea o rueda
  abdominal" mezclaban dos cargas en una sola serie histórica. La fila original
  se renombra a la variante que realmente se usó (hack, prensa a una pierna,
  jalón ancho, crunch en polea) y así conserva historial, PRs y plantillas.
- **Incrementos en libras reales.** Se guardaban kilos redondos (2.5 kg = 5.5
  lb), y redondear a eso guardaba 70 lb como 71.7. La columna sigue en kg pero
  ahora guarda 5 o 10 lb exactos (mancuernas 10 por ser peso total, todo lo
  demás 5). Banda y peso corporal salen del MCP con incremento `null`. Las
  prescripciones ya guardadas se re-redondean al incremento nuevo.

## Ronda 8 — Bloque 4: soporte completo del programa Min-Max (2026-11-25)

Spec del coach (`SPEC-APPGYM-BLOQUE-4.md` v3). Criterio: *el plan no debe
rodear nada que tenga solución de software*. Se entregan las doce secciones
(§1–§12) en un solo despliegue; las migraciones son aditivas, así que una fila
vieja se comporta exactamente igual que antes.

**Verificación previa (§16).** Todo lo que el spec daba por existente existe en
`8dbd627`: `Exercise.videoUrl`, `Exercise.unilateral`,
`TemplateExercise.unidadReps` con `SEGUNDOS`, `esOpcional`, `agrupacion`,
`WeekPrescription` y su `@@unique`, `SetLog.tipo` con `DROPSET` y
`CALENTAMIENTO`, `SET_NO_CALENTAMIENTO`, `showTipoToggle`, `enCiclo`,
`prsDetectadosEn`, `lib/ai/xai.ts`, `GRUPOS_MUSCULARES` y `REPS_MIN_FISIO`. No
hubo que adaptar el spec.

### Qué cambió

- **§1 Video por ejercicio.** Migración `20261125000000_video_ejercicios` (38
  videos por nombre; falla ruidosamente si un nombre no existe). La fila
  colapsada del ejecutor lleva el botón de video (`PlayCircle`, abre en otra
  pestaña sin expandir) y, expandida, el botón "Ver técnica". Cualquier URL en
  una nota de ejercicio o en la nota de la semana es tocable. El ejercicio
  sustituto trae su video; `catalogo_ejercicios` devuelve `video_url`.
- **§2 Cierre automático de sesiones.** Una sesión `EN_PROGRESO` con más de 12 h
  sin actividad se cierra sola al consultar `/api/today` o `estado`:
  `COMPLETADA` (con `finalizadaEn` en la última serie y PRs detectados) si tenía
  series que no fueran calentamiento, `ABANDONADA` si no. El servidor ya no
  deja que el teléfono reabra una sesión cerrada, y el aviso de "sesión sin
  cerrar" del teléfono se resuelve solo cuando el servidor ya la cerró.
- **§3 Biblioteca Min-Max.** Migración `20261125000100_biblioteca_minmax`: 55
  ejercicios nuevos con video (109 en total), nombres en inglés como alias de
  los que ya existían, grupos `antebrazo` y `trapecio`, y sin el alias "remo T"
  en el remo en máquina. El MCP acepta `unidad_reps` (`SEGUNDOS`) y el ejecutor
  muestra "seg".
- **§4 Recuperación.** `SessionLog.recuperacionPct` (0-100) reemplaza los chips
  de energía al cerrar, con banda verde ≥ 67 / amarillo 34-66 / rojo ≤ 33. Es
  opcional. El historial la muestra (las sesiones viejas siguen mostrando su
  energía), el resumen semanal trae `recuperacionPromedio`, `historial`
  devuelve `recuperacion_pct` y `estado` la última y el promedio del ciclo.
- **§5 RIR por serie.** `rirPorSerie` en plantilla y prescripción. El ejecutor
  muestra `RIR 1 → al fallo`, prellena cada serie con su RIR y llama "al fallo"
  al RIR 0. `rir_por_serie` en las dos escrituras del MCP, con error accionable
  si el largo no coincide con `series`.
- **§6 Calentamientos prescritos.** `calentamientosMin/Max`. La fila muestra
  `Calent. 2-4` y, expandida, cada calentamiento con su carga ya calculada
  (protocolo del programa sobre el peso objetivo, redondeado al incremento del
  ejercicio: 80 lb en mancuernas → 40 / 50 / 60 / 70). Se registran con un toque
  como `CALENTAMIENTO` o se saltan con otro.
- **§7 Sustitutos prescritos.** `sustitutosIds` (máx. 3). En "Acciones" aparecen
  como "Opción 1 / Opción 2" con su video, arriba de la búsqueda; los que el gym
  no tiene no se muestran.
- **§8 Detalles.** Descanso en rango (`descansoMaxSeg`: el temporizador avisa en
  el mínimo y muestra el tope); `es_opcional` llega al MCP y a la prescripción
  semanal, y un opcional sin series no deja la sesión incompleta; en
  unilaterales la carga se rotula "por lado", el volumen cuenta `× 2` y
  `historial` devuelve `unilateral` en cada serie.
- **§9 Equivalencias.** Modelo `EquivalenciaEjercicio`. Chat corto con la IA
  ("Preguntar a la IA por un equivalente") con opciones tocables del catálogo;
  tras cualquier sustitución, pregunta de un toque "¿Por qué?". *No hay aparato*
  deja el ejercicio como no disponible. Perfil → "Mi gym" tiene el mismo chat y
  la lista con "Ya lo tengo". MCP: `disponible` y `equivalencias_vigentes` en el
  catálogo, alerta en `estado`, equivalencias del rango en `historial`, rechazo
  en las escrituras y la herramienta nueva `ajustar_equivalencia`.
- **§10 Restricción de reps.** `User.repsMinimasRestriccion`, editable en
  Perfil. Se entrega en `null`: las advertencias del fisio desaparecen.
- **§11 Técnicas de intensidad.** `tecnicaUltimaSerie` y
  `SetLog.repsExtra/segundosExtra`. Parciales y myo-reps con un stepper de reps
  extra, pausa estática con temporizador de 30 s, drop set con hasta dos bajadas
  (`DROPSET`, carga × 0.75 redondeada). `SET_DE_TRABAJO` define qué cuenta como
  serie de trabajo: las bajadas suman tonelaje pero no series ni PRs.
- **§12 Fase 2.** `repsPorSerie` (el ejecutor muestra `4-6 → 20 reps` y el
  rango de cada serie; la doble progresión mira sólo la primera) y superseries
  con `agrupacion` (se muestran juntas y el descanso corre tras el último).

### Lo que conviene que el coach sepa

Ninguna sección quedó fuera por infraestructura. Estas son las decisiones que
el spec no cerraba, o donde el dato del spec no cuadró:

- **Son 16 ejercicios sin video, no 15.** "Remo a una mano en polea" no está ni
  en la tabla de videos ni en la lista de los que quedan en `null`. Quedó en
  `null`, sin inventar.
- **PRs y técnicas (§11).** `repsExtra` y `segundosExtra` nunca se suman a nada
  y las bajadas no compiten. Pero la serie principal de una última serie con
  técnica **sí** compite con su peso y sus reps normales: se llegó al fallo de
  verdad. La frase del spec "ninguna serie con repsExtra dispara un PR" se leyó
  como "las reps extra no disparan PRs"; si se quería excluir la serie entera,
  es un filtro de una línea en `closeSession.ts`.
- **El volumen histórico de los unilaterales cambió.** El `× 2` se calcula al
  leer, así que las sesiones viejas de remo a una mano, zancada búlgara, etc.
  ahora reportan el doble. Los PR de tipo `VOLUMEN` no se tocaron: comparan el
  ejercicio contra sí mismo y el factor es constante.
- **Incrementos de mancuerna en unilaterales.** El spec pide 10 lb también para
  los unilaterales con mancuerna (patada de tríceps, curl predicador). Como ahí
  el peso es por lado, 10 lb es el salto entre mancuernas de 20 y 30; se dejó
  como viene. Afecta el redondeo de prescripciones y calentamientos, no el
  stepper del ejecutor, que avanza de 5 en 5.
- **`peso_objetivo_lb` en unilaterales es por lado**, que es como Alejandro lo
  registra. Las descripciones del MCP lo dicen.
- **Una prescripción semanal no hereda de la plantilla** calentamientos,
  sustitutos, técnica, agrupación ni opcional: es la lista completa de la
  sesión, igual que ya pasaba con las notas. Lo único que hereda es la unidad
  (`unidad_reps` omitido en `ajustar_semana`).
- **`reps_min`/`reps_max` con `reps_por_serie`** guardan el rango de la primera
  serie, que es la de referencia para subir carga.
- **`historial` devuelve `prescripciones_semanales`.** No lo pedía el spec con
  ese nombre, pero sin eso los campos que sólo existen en la prescripción
  semanal nunca volvían al coach.
- **Un ejercicio no puede ir dos veces en una sesión**: las dos escrituras lo
  rechazan y apuntan a `reps_por_serie`.
- **Calentamientos:** la carga sale del peso objetivo de la primera serie; sin
  peso objetivo, del peso que Alejandro ponga en el formulario. Un toque
  registra el mínimo del rango de reps y se puede editar.
- **El chat de IA necesita red** (`XAI_API_KEY`, 20 s de timeout). Sin red o sin
  respuesta dice "La IA no respondió; usa Sustituir ejercicio". La equivalencia
  sí se guarda sin red: viaja por el mismo outbox que las series.
- **Duración de una sesión cerrada sola:** del inicio a la última serie. Las
  pausas viven sólo en el teléfono y no se pueden descontar.
- **El descanso espera a la técnica.** En una última serie con técnica de
  intensidad el temporizador no arranca al confirmar la serie sino al tocar
  "Listo · descansar" o al registrar la segunda bajada.
- **Sustituir con series ya hechas** deja el renglón del ejercicio original
  cerrado con lo que se hizo y abre el sustituto debajo con las series que
  faltan. Sin series hechas, lo reemplaza como siempre.
- **Los sustitutos de una sesión ya iniciada** son los que eran disponibles al
  iniciarla: si el coach marca uno como no disponible a media sesión, sigue
  apareciendo hasta la siguiente.
- **`estado.tiene_ajuste` no cambió:** sigue mirando sólo la nota de la semana,
  no las prescripciones por ejercicio.

**Revisión cruzada.** Las migraciones de catálogo las escribió GPT-6.2 Sol y
las revisó Claude; el resto lo escribió Claude y lo revisó Sol. De esa
revisión salieron, ya corregidos: la guarda contra reabrir sesiones pasó a ser
atómica (la condición va en el propio `UPDATE`); una sesión que el servidor
abandonó por vacía se recupera si después llegan series atrasadas del
teléfono; "Ya lo tengo" revoca todas las equivalencias permanentes del
ejercicio; la doble progresión mide cada serie contra su RIR; un doble toque en
Confirmar ya no duplica series; y los conteos de series del listado de
historial y de `estado` dejaron de sumar calentamientos y bajadas.

## 2026-12-02 — Pesos totales y calentamientos

- El ejecutor, el historial y el MCP usan el peso total también en unilaterales. Una lateral de 40 lb × 8 aporta 320 lb. El salto de carga unilateral es de 10 lb.
- Los calentamientos empiezan en el mínimo prescrito. «+ calentamiento» amplía el protocolo hasta el máximo y actualiza porcentajes y cargas.
- El catálogo indica incrementos de 5 lb para los ocho ejercicios con lastre. Colgado pasivo sigue sin incremento.
- La migración mueve las dos series confirmadas del Full Body del 25 de noviembre al jalón al pecho agarre ancho y recalcula los PRs de ambos ejercicios.
