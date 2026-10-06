-- Catálogo ampliado y corregido (ENCARGO-VPS-catalogo-ejercicios.md, 2026-10-06).
--
-- Sólo datos, sin cambio de esquema. Todo se resuelve por nombre y no por id:
-- los ids del catálogo son cuids distintos en cada base, y por nombre la
-- migración también aplica sobre una base local sembrada.

-- ── 1. Separar los cuatro ejercicios combinados ──────────────────────────
--
-- "Sentadilla goblet o hack" metía en una sola serie histórica dos ejercicios
-- con cargas muy distintas, así que el PR y la doble progresión mezclaban los
-- dos. La fila original se queda con la variante que realmente se usó según el
-- log (hack, prensa a una pierna, jalón ancho, crunch en polea): renombrarla
-- conserva su id, y con él el historial, los PRs y las plantillas que ya
-- apuntan a ella. La otra variante entra como ejercicio nuevo y empieza sin
-- historial, que es justamente lo correcto.
UPDATE "Exercise" SET "nombre" = 'Sentadilla hack en máquina', "equipo" = 'MAQUINA',
  "alias" = ARRAY['hack squat', 'sentadilla hack']
WHERE "nombre" = 'Sentadilla goblet o hack';

UPDATE "Exercise" SET "nombre" = 'Prensa a una pierna', "equipo" = 'MAQUINA',
  "alias" = ARRAY['prensa unilateral']
WHERE "nombre" = 'Prensa a una pierna o step-up';

UPDATE "Exercise" SET "nombre" = 'Jalón al pecho agarre ancho', "equipo" = 'POLEA',
  "alias" = ARRAY['jalón abierto', 'jalón agarre ancho']
WHERE "nombre" = 'Jalón al pecho o dominada asistida';

UPDATE "Exercise" SET "nombre" = 'Crunch en polea', "equipo" = 'POLEA',
  "alias" = ARRAY['crunch con cuerda', 'crunch arrodillado']
WHERE "nombre" = 'Crunch en polea o rueda abdominal';

-- ── 2. Ejercicios nuevos ─────────────────────────────────────────────────
--
-- Las cuatro variantes separadas más los 22 del encargo (P1–P3, equipo
-- confirmado por Alejandro). El incremento se rellena en el paso 3 según el
-- equipo, por eso aquí va un 0 provisional. El id es determinista para que la
-- migración no dependa de extensiones (gen_random_uuid) y para que dos bases
-- terminen con los mismos ids.
INSERT INTO "Exercise" ("id", "nombre", "alias", "grupoMuscularPrimario", "gruposSecundarios",
  "patronMovimiento", "equipo", "unilateral", "incrementoMinimoKg")
SELECT 'cat' || substr(md5(v.nombre), 1, 22), v.nombre, v.alias, v.primario, v.secundarios,
  v.patron::"PatronMovimiento", v.equipo::"Equipo", v.unilateral, 0
FROM (VALUES
  -- Variantes separadas
  ('Sentadilla goblet', ARRAY['goblet squat'], 'cuádriceps', ARRAY['glúteo'], 'DOMINANTE_RODILLA', 'MANCUERNA', false),
  ('Step-up al cajón', ARRAY['step up', 'subida al cajón'], 'cuádriceps', ARRAY['glúteo'], 'DOMINANTE_RODILLA', 'MANCUERNA', true),
  ('Dominada asistida', ARRAY['dominada en máquina'], 'espalda', ARRAY['bíceps'], 'JALON_VERTICAL', 'MAQUINA', false),
  ('Rueda abdominal', ARRAY['ab wheel'], 'core', ARRAY[]::text[], 'CORE', 'PESO_CORPORAL', false),
  -- Pecho
  ('Aperturas en polea', ARRAY['cruce de poleas', 'cable fly'], 'pecho', ARRAY[]::text[], 'AISLAMIENTO', 'POLEA', false),
  ('Press de pecho en máquina, agarre neutro', ARRAY['chest press'], 'pecho', ARRAY['tríceps', 'hombro'], 'EMPUJE_HORIZONTAL', 'MAQUINA', false),
  ('Aperturas en máquina', ARRAY['pec deck'], 'pecho', ARRAY[]::text[], 'AISLAMIENTO', 'MAQUINA', false),
  ('Flexiones', ARRAY['push-up', 'lagartijas'], 'pecho', ARRAY['tríceps', 'hombro'], 'EMPUJE_HORIZONTAL', 'PESO_CORPORAL', false),
  -- Espalda
  ('Remo en máquina con apoyo de pecho', ARRAY['chest-supported row', 'remo T'], 'espalda', ARRAY['bíceps'], 'JALON_HORIZONTAL', 'MAQUINA', false),
  ('Jalón a una mano en polea', ARRAY['jalón unilateral'], 'espalda', ARRAY['bíceps'], 'JALON_VERTICAL', 'POLEA', true),
  ('Pullover en polea, brazos rectos', ARRAY['straight-arm pulldown'], 'espalda', ARRAY[]::text[], 'AISLAMIENTO', 'POLEA', false),
  ('Remo a una mano en polea', ARRAY['remo unilateral polea'], 'espalda', ARRAY['bíceps'], 'JALON_HORIZONTAL', 'POLEA', true),
  -- Hombro
  ('Elevación lateral en polea', ARRAY['lateral en polea'], 'hombro', ARRAY[]::text[], 'AISLAMIENTO', 'POLEA', true),
  ('Pájaros en máquina', ARRAY['reverse pec deck', 'deltoide posterior'], 'hombro', ARRAY['espalda alta'], 'AISLAMIENTO', 'MAQUINA', false),
  ('Press de hombro en máquina', ARRAY['shoulder press máquina'], 'hombro', ARRAY['tríceps'], 'EMPUJE_VERTICAL', 'MAQUINA', false),
  -- Bíceps
  ('Curl en polea', ARRAY['curl con barra en polea'], 'bíceps', ARRAY[]::text[], 'AISLAMIENTO', 'POLEA', false),
  ('Curl inclinado con mancuernas', ARRAY['curl en banco inclinado'], 'bíceps', ARRAY[]::text[], 'AISLAMIENTO', 'MANCUERNA', false),
  ('Curl predicador', ARRAY['curl Scott'], 'bíceps', ARRAY[]::text[], 'AISLAMIENTO', 'MAQUINA', false),
  -- Tríceps
  ('Extensión de tríceps en polea sobre la cabeza', ARRAY['overhead con cuerda'], 'tríceps', ARRAY[]::text[], 'AISLAMIENTO', 'POLEA', false),
  ('Press francés con mancuernas', ARRAY['skull crusher mancuernas'], 'tríceps', ARRAY[]::text[], 'AISLAMIENTO', 'MANCUERNA', false),
  ('Patada de tríceps en polea', ARRAY['kickback'], 'tríceps', ARRAY[]::text[], 'AISLAMIENTO', 'POLEA', true),
  -- Glúteo
  ('Abducción de cadera en máquina', ARRAY['abductores'], 'glúteo', ARRAY[]::text[], 'AISLAMIENTO', 'MAQUINA', false),
  ('Patada de glúteo en polea', ARRAY['kickback glúteo'], 'glúteo', ARRAY['isquiotibiales'], 'DOMINANTE_CADERA', 'POLEA', true),
  -- Core
  ('Pallof press', ARRAY['antirrotación en polea'], 'core', ARRAY[]::text[], 'CORE', 'POLEA', true),
  ('Elevación de piernas colgado o en silla romana', ARRAY['leg raise'], 'core', ARRAY[]::text[], 'CORE', 'PESO_CORPORAL', false),
  ('Plancha lateral', ARRAY['side plank'], 'core', ARRAY[]::text[], 'CORE', 'PESO_CORPORAL', true)
) AS v(nombre, alias, primario, secundarios, patron, equipo, unilateral)
WHERE NOT EXISTS (SELECT 1 FROM "Exercise" e WHERE lower(e."nombre") = lower(v.nombre));

-- ── 3. Incrementos en libras reales ──────────────────────────────────────
--
-- El incremento se guardaba como kilos redondos (2.5, 5) y el gym está en
-- libras: 2.5 kg son 5.5 lb y 5 kg son 11 lb, saltos que no existen en el
-- rack. Redondear una prescripción a esos múltiplos es lo que hacía que 70 lb
-- se guardaran como 71.7 y 260 como 264.6.
--
-- La columna sigue en kg (el almacenamiento es kg en toda la app), pero ahora
-- guarda la conversión exacta de un salto en libras: 1 lb = 0.45359237 kg por
-- definición, así que 5 lb = 2.26796185 kg y 10 lb = 4.5359237 kg, y la vuelta
-- a libras da 5.0 y 10.0 sin residuo.
--
-- Mancuernas a 10 lb porque el peso es total: el siguiente par son +5 lb por
-- mano. Máquinas a 5 lb: algunas pilas saltan de 10, pero Alejandro no sabe
-- cuáles, y un incremento de 5 nunca impide prescribir un múltiplo de 10.
-- Banda y peso corporal no tienen incremento; quedan en 5 lb sólo porque la
-- columna no admite null, y el MCP los reporta como null.
UPDATE "Exercise" SET "incrementoMinimoKg" = CASE "equipo"
  WHEN 'MANCUERNA' THEN 4.5359237
  ELSE 2.26796185
END;

-- ── 4. Re-redondear las prescripciones ya guardadas ──────────────────────
--
-- Las cargas de WeekPrescription se redondearon al incremento viejo (p.ej.
-- 32.5 kg = 71.7 lb). Se vuelven a redondear al nuevo, con la misma regla que
-- ajustarAIncremento (múltiplo más cercano, guardado a dos decimales).
UPDATE "WeekPrescription" wp
SET "pesoObjetivoKg" = round((round(wp."pesoObjetivoKg" / e."incrementoMinimoKg") * e."incrementoMinimoKg")::numeric, 2)
FROM "Exercise" e
WHERE wp."exerciseId" = e."id"
  AND wp."pesoObjetivoKg" IS NOT NULL
  AND e."equipo" NOT IN ('PESO_CORPORAL', 'BANDA');
