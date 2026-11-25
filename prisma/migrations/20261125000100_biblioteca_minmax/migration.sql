-- Biblioteca Min-Max de las fases 1 y 2. Prisma aplica la migración como una
-- sola transacción, así que el alta de los ejercicios y los cambios de alias
-- del catálogo existente entran juntos o no entra ninguno.
CREATE TEMP TABLE ejercicios_minmax (
  nombre text PRIMARY KEY,
  alias text[] NOT NULL,
  primario text NOT NULL,
  secundarios text[] NOT NULL,
  patron text NOT NULL,
  equipo text NOT NULL,
  unilateral boolean NOT NULL,
  video_url text NOT NULL
);

-- La unidad REPS o SEGUNDOS se prescribe en TemplateExercise.unidadReps.
INSERT INTO ejercicios_minmax (nombre, alias, primario, secundarios, patron, equipo, unilateral, video_url)
VALUES
  -- Ejercicios principales
  ('Press inclinado con barra', ARRAY['press inclinado barra'], 'pecho', ARRAY['hombro', 'tríceps'], 'EMPUJE_HORIZONTAL', 'BARRA', false, 'https://youtu.be/ad0NL7TH2-I'),
  ('Dominada agarre abierto', ARRAY['pull-up', 'dominada'], 'espalda', ARRAY['bíceps'], 'JALON_VERTICAL', 'PESO_CORPORAL', false, 'https://youtu.be/oB27u_w3pX4'),
  ('Remo T con apoyo de pecho', ARRAY['T-bar row'], 'espalda', ARRAY['bíceps'], 'JALON_HORIZONTAL', 'BARRA', false, 'https://youtu.be/-FAxUZoPDc4'),
  ('Encogimientos en máquina', ARRAY['shrug máquina'], 'trapecio', ARRAY[]::text[], 'AISLAMIENTO', 'MAQUINA', false, 'https://youtu.be/2KDc6iAcrAw'),
  ('Hip thrust en máquina', ARRAY['hip thrust máquina'], 'glúteo', ARRAY['isquiotibiales'], 'DOMINANTE_CADERA', 'MAQUINA', false, 'https://youtu.be/ELgSmlwFsFQ'),
  ('Curl bayesiano en polea', ARRAY['bayesian curl'], 'bíceps', ARRAY[]::text[], 'AISLAMIENTO', 'POLEA', true, 'https://youtu.be/_w_Uan2dG-4'),
  ('Curl Zottman modificado', ARRAY['zottman'], 'bíceps', ARRAY['antebrazo'], 'AISLAMIENTO', 'MANCUERNA', false, 'https://youtu.be/J0l0qQCy80Q'),
  ('Curl de muñeca con mancuerna', ARRAY['wrist curl'], 'antebrazo', ARRAY[]::text[], 'AISLAMIENTO', 'MANCUERNA', false, 'https://youtu.be/HJx1sIZKDqk'),
  ('Extensión de muñeca con mancuerna', ARRAY['wrist extension'], 'antebrazo', ARRAY[]::text[], 'AISLAMIENTO', 'MANCUERNA', false, 'https://youtu.be/uCAoI5FnLhs'),
  ('Colgado pasivo en barra', ARRAY['dead hang'], 'antebrazo', ARRAY['espalda'], 'AISLAMIENTO', 'PESO_CORPORAL', false, 'https://youtu.be/5M8uPbfQsbg'),
  ('Elevación en Y inclinado con mancuernas', ARRAY['Y-raise'], 'hombro', ARRAY[]::text[], 'AISLAMIENTO', 'MANCUERNA', false, 'https://youtu.be/xaOQJjzNrd8'),
  ('Elevación lateral en máquina', ARRAY['lateral máquina'], 'hombro', ARRAY[]::text[], 'AISLAMIENTO', 'MAQUINA', false, 'https://youtu.be/nc6pAci8Tpg'),
  ('Pullover en máquina', ARRAY['machine pullover'], 'espalda', ARRAY[]::text[], 'AISLAMIENTO', 'MAQUINA', false, 'https://youtu.be/1MnsJ30Asic'),
  ('Zancada caminando con mancuernas', ARRAY['walking lunge'], 'cuádriceps', ARRAY['glúteo'], 'DOMINANTE_RODILLA', 'MANCUERNA', true, 'https://youtu.be/ZMlzo76Ldz0'),
  ('Curl con trampa con barra Z', ARRAY['cheat curl'], 'bíceps', ARRAY[]::text[], 'AISLAMIENTO', 'BARRA', false, 'https://youtu.be/E2fIvANy9BQ'),
  ('Press francés con barra Z', ARRAY['skull crusher'], 'tríceps', ARRAY[]::text[], 'AISLAMIENTO', 'BARRA', false, 'https://youtu.be/1n6xrEI5g0Q'),
  ('Curl martillo en banco predicador', ARRAY['preacher hammer curl'], 'bíceps', ARRAY['antebrazo'], 'AISLAMIENTO', 'MANCUERNA', false, 'https://youtu.be/sInGFVj-bJA'),
  ('Extensión de cuádriceps a una pierna', ARRAY['single-leg extension'], 'cuádriceps', ARRAY[]::text[], 'AISLAMIENTO', 'MAQUINA', true, 'https://youtu.be/tfOc1-AV9lg'),
  ('Peso muerto con piernas rígidas', ARRAY['stiff-leg deadlift'], 'isquiotibiales', ARRAY['glúteo'], 'DOMINANTE_CADERA', 'BARRA', false, 'https://youtu.be/OXsW3TJvn6g'),
  -- Sustitutos
  ('Press inclinado en Smith', ARRAY['smith inclinado'], 'pecho', ARRAY['hombro', 'tríceps'], 'EMPUJE_HORIZONTAL', 'MAQUINA', false, 'https://youtu.be/q3agRhqt_WA'),
  ('Press de banca en Smith', ARRAY['smith bench'], 'pecho', ARRAY['hombro', 'tríceps'], 'EMPUJE_HORIZONTAL', 'MAQUINA', false, 'https://youtu.be/cJ8JrXUQ3xQ'),
  ('Press de hombro sentado en Smith', ARRAY['smith shoulder press'], 'hombro', ARRAY['tríceps'], 'EMPUJE_VERTICAL', 'MAQUINA', false, 'https://youtu.be/J9zEpfM5Cjw'),
  ('Aperturas con mancuernas', ARRAY['DB fly'], 'pecho', ARRAY[]::text[], 'AISLAMIENTO', 'MANCUERNA', false, 'https://youtu.be/RnGCu_t0B3w'),
  ('Sentadilla en Smith', ARRAY['smith squat'], 'cuádriceps', ARRAY['glúteo'], 'DOMINANTE_RODILLA', 'MAQUINA', false, 'https://youtu.be/mPSL_De0y-4'),
  ('Sentadilla con barra', ARRAY['back squat'], 'cuádriceps', ARRAY['glúteo'], 'DOMINANTE_RODILLA', 'BARRA', false, 'https://youtu.be/UGwmUJkTIx8'),
  ('Zancada dividida en Smith', ARRAY['smith split squat'], 'cuádriceps', ARRAY['glúteo'], 'DOMINANTE_RODILLA', 'MAQUINA', true, 'https://youtu.be/vRCd8Pz3tuI'),
  ('Zancada hacia atrás con mancuernas', ARRAY['reverse lunge'], 'cuádriceps', ARRAY['glúteo'], 'DOMINANTE_RODILLA', 'MANCUERNA', true, 'https://youtu.be/0FgdZlfXUSA'),
  ('Sissy squat', ARRAY[]::text[], 'cuádriceps', ARRAY[]::text[], 'DOMINANTE_RODILLA', 'PESO_CORPORAL', false, 'https://youtu.be/Ma99aw-VDJQ'),
  ('Nórdico inverso', ARRAY['reverse nordic'], 'cuádriceps', ARRAY[]::text[], 'AISLAMIENTO', 'PESO_CORPORAL', false, 'https://youtu.be/aHS9tKzJXik'),
  ('Curl nórdico', ARRAY['nordic ham curl'], 'isquiotibiales', ARRAY[]::text[], 'AISLAMIENTO', 'PESO_CORPORAL', false, 'https://youtu.be/UbNb5Tsl46c'),
  ('Peso muerto sentado en polea', ARRAY['seated cable deadlift'], 'isquiotibiales', ARRAY['glúteo'], 'DOMINANTE_CADERA', 'POLEA', false, 'https://youtu.be/FCe6PIQbB-s'),
  ('Hiperextensión a 45°', ARRAY['back extension'], 'glúteo', ARRAY['isquiotibiales'], 'DOMINANTE_CADERA', 'PESO_CORPORAL', false, 'https://youtu.be/1Rr1-FW6ZJs'),
  ('Pull-through en polea', ARRAY['cable pull-through'], 'glúteo', ARRAY['isquiotibiales'], 'DOMINANTE_CADERA', 'POLEA', false, 'https://youtu.be/QchkytxGJBQ'),
  ('Elevación de talones en prensa', ARRAY['calf press'], 'pantorrilla', ARRAY[]::text[], 'AISLAMIENTO', 'MAQUINA', false, 'https://youtu.be/-mcxziH_KdM'),
  ('Elevación de talones tipo burro', ARRAY['donkey calf raise'], 'pantorrilla', ARRAY[]::text[], 'AISLAMIENTO', 'MAQUINA', false, 'https://youtu.be/LC9SO-pIXqA'),
  ('Dominada agarre cerrado', ARRAY['chin-up cerrado'], 'espalda', ARRAY['bíceps'], 'JALON_VERTICAL', 'PESO_CORPORAL', false, 'https://youtu.be/3DnqKKfz6wY'),
  ('Remo con mancuernas con apoyo de pecho', ARRAY['chest-supported DB row'], 'espalda', ARRAY['bíceps'], 'JALON_HORIZONTAL', 'MANCUERNA', false, 'https://youtu.be/Cmcv44jiQd0'),
  ('Remo en Smith', ARRAY['smith row'], 'espalda', ARRAY['bíceps'], 'JALON_HORIZONTAL', 'MAQUINA', false, 'https://youtu.be/zhtw9cM3LIs'),
  ('Pullover con mancuerna', ARRAY['DB pullover'], 'espalda', ARRAY['pecho'], 'AISLAMIENTO', 'MANCUERNA', false, 'https://youtu.be/Es6M_gnziTs'),
  ('Encogimientos con barra', ARRAY['barbell shrug'], 'trapecio', ARRAY[]::text[], 'AISLAMIENTO', 'BARRA', false, 'https://youtu.be/CQDTdasj9BA'),
  ('Encogimientos en polea', ARRAY['cable shrug-in'], 'trapecio', ARRAY[]::text[], 'AISLAMIENTO', 'POLEA', false, 'https://youtu.be/0EqU6-o3PAw'),
  ('Elevación en Y en polea', ARRAY['cable Y-raise'], 'hombro', ARRAY[]::text[], 'AISLAMIENTO', 'POLEA', false, 'https://youtu.be/xxnjF6ljHmg'),
  ('Pájaros acostado con mancuernas', ARRAY['reverse DB fly'], 'hombro', ARRAY['espalda'], 'AISLAMIENTO', 'MANCUERNA', false, 'https://youtu.be/MXGZHJFQ9bE'),
  ('Cruce de poleas inverso', ARRAY['reverse cable crossover'], 'hombro', ARRAY['espalda'], 'AISLAMIENTO', 'POLEA', false, 'https://youtu.be/STZ3Twq5fgc'),
  ('Fondos en paralelas, agarre cerrado', ARRAY['close-grip dip'], 'tríceps', ARRAY['pecho'], 'EMPUJE_VERTICAL', 'PESO_CORPORAL', false, 'https://youtu.be/G7bonPtkitM'),
  ('Fondos en máquina sentado', ARRAY['seated dip machine'], 'tríceps', ARRAY['pecho'], 'EMPUJE_VERTICAL', 'MAQUINA', false, 'https://youtu.be/BRueufxDP2Q'),
  ('Patada de tríceps con mancuerna', ARRAY['DB kickback'], 'tríceps', ARRAY[]::text[], 'AISLAMIENTO', 'MANCUERNA', true, 'https://youtu.be/1pPaD8ZkceQ'),
  ('Curl con barra', ARRAY['barbell curl'], 'bíceps', ARRAY[]::text[], 'AISLAMIENTO', 'BARRA', false, 'https://youtu.be/UvxrIuG-Xeg'),
  ('Curl con barra Z', ARRAY['EZ curl'], 'bíceps', ARRAY[]::text[], 'AISLAMIENTO', 'BARRA', false, 'https://youtu.be/wXjPZdhUzBQ'),
  ('Curl con trampa con mancuernas', ARRAY['DB cheat curl'], 'bíceps', ARRAY[]::text[], 'AISLAMIENTO', 'MANCUERNA', false, 'https://youtu.be/wJGtunD-CfU'),
  ('Curl predicador con mancuerna', ARRAY['DB preacher curl'], 'bíceps', ARRAY[]::text[], 'AISLAMIENTO', 'MANCUERNA', true, 'https://youtu.be/4ldFScblOz0'),
  ('Curl de muñeca en polea', ARRAY['cable wrist curl'], 'antebrazo', ARRAY[]::text[], 'AISLAMIENTO', 'POLEA', false, 'https://youtu.be/S9NEwbiYEBE'),
  ('Extensión de muñeca en polea', ARRAY['cable wrist extension'], 'antebrazo', ARRAY[]::text[], 'AISLAMIENTO', 'POLEA', false, 'https://youtu.be/_KI-O0zMv60'),
  ('Crunch con peso', ARRAY['weighted crunch'], 'core', ARRAY[]::text[], 'CORE', 'PESO_CORPORAL', false, 'https://youtu.be/Q_n8cSQLhog'),
  ('Crunch en máquina', ARRAY['machine crunch'], 'core', ARRAY[]::text[], 'CORE', 'MAQUINA', false, 'https://youtu.be/KlxdhDSi5Dc');

CREATE TEMP TABLE alias_minmax (
  nombre text NOT NULL,
  alias text NOT NULL,
  PRIMARY KEY (nombre, alias)
);

INSERT INTO alias_minmax (nombre, alias)
VALUES
  ('Curl femoral en máquina', 'Lying Leg Curl'),
  ('Curl femoral sentado', 'Seated Leg Curl'),
  ('Sentadilla hack en máquina', 'Hack Squat'),
  ('Prensa de piernas', 'Leg Press'),
  ('Press de pecho en máquina, agarre neutro', 'Machine Chest Press'),
  ('Aperturas en máquina', 'Pec Deck'),
  ('Aperturas en polea', 'Cable Flye'),
  ('Press mancuernas agarre neutro', 'DB Bench Press'),
  ('Press inclinado mancuernas neutro', 'DB Incline Press'),
  ('Jalón al pecho, agarre neutro', 'Close-Grip Lat Pulldown'),
  ('Jalón al pecho agarre ancho', 'Lat Pulldown (Wide Grip)'),
  ('Jalón a una mano en polea', '1-Arm Cable Pulldown'),
  ('Pullover en polea, brazos rectos', 'Cable Lat Pullover'),
  ('Remo en máquina con apoyo de pecho', 'Chest-Supported Machine Row'),
  ('Remo sentado en polea, agarre neutro', 'Close-Grip Seated Cable Row'),
  ('Remo con mancuerna a una mano', 'DB Row'),
  ('Press de hombro en máquina', 'Machine Shoulder Press'),
  ('Press hombro mancuernas neutro', 'Seated DB Shoulder Press'),
  ('Elevación lateral en polea', 'High-Cable Lateral Raise'),
  ('Elevaciones laterales', 'DB Lateral Raise'),
  ('Pájaros en máquina', '1-Arm Reverse Pec Deck'),
  ('Curl bíceps con mancuernas', 'DB Curl'),
  ('Curl bíceps con mancuernas', 'Alternating DB Curl'),
  ('Curl inclinado con mancuernas', 'Incline DB Curl'),
  ('Curl martillo', 'DB Hammer Curl'),
  ('Extensión de tríceps con cuerda', 'Triceps Pressdown'),
  ('Extensión de tríceps en polea sobre la cabeza', 'Overhead Cable Triceps Extension'),
  ('Extensión de tríceps sobre la cabeza', 'Overhead DB Triceps Extension'),
  ('Patada de tríceps en polea', 'Cable Triceps Kickback'),
  ('Press francés con mancuernas', 'DB Skull Crusher'),
  ('Peso muerto rumano con barra', 'Barbell RDL'),
  ('Peso muerto rumano con mancuernas', 'DB RDL'),
  ('Hip thrust', 'Barbell Hip Thrust'),
  ('Patada de glúteo en polea', 'Glute Kickback'),
  ('Elevación de talones', 'Standing Calf Raise'),
  ('Crunch en polea', 'Cable Crunch');

-- Un catálogo distinto requiere corregir los datos antes de aplicar el alta.
DO $$
DECLARE
  conflictos text;
  faltantes text;
BEGIN
  SELECT string_agg(v.nombre, ', ' ORDER BY v.nombre) INTO conflictos
  FROM ejercicios_minmax v
  WHERE EXISTS (SELECT 1 FROM "Exercise" e WHERE lower(e."nombre") = lower(v.nombre));

  IF conflictos IS NOT NULL THEN
    RAISE EXCEPTION 'Ya existen ejercicios nuevos de Min-Max: %', conflictos;
  END IF;

  SELECT string_agg(DISTINCT a.nombre, ', ' ORDER BY a.nombre) INTO faltantes
  FROM alias_minmax a
  WHERE NOT EXISTS (SELECT 1 FROM "Exercise" e WHERE e."nombre" = a.nombre);

  -- Igual que en la migración de videos: en una base sin sembrar (ningún
  -- usuario) los ejercicios del seed todavía no existen y eso no es un error.
  IF faltantes IS NOT NULL AND EXISTS (SELECT 1 FROM "User") THEN
    RAISE EXCEPTION 'Faltan ejercicios del catálogo para agregar alias Min-Max: %', faltantes;
  END IF;
END;
$$;

-- El remo T con barra entra como ejercicio propio.
UPDATE "Exercise"
SET "alias" = array_remove("alias", 'remo T')
WHERE "nombre" = 'Remo en máquina con apoyo de pecho';

UPDATE "Exercise" e
SET "alias" = COALESCE(e."alias", ARRAY[]::text[]) || ARRAY(
  SELECT a.alias
  FROM alias_minmax a
  WHERE a.nombre = e."nombre"
    AND NOT EXISTS (
      SELECT 1 FROM unnest(e."alias") AS existente(alias)
      WHERE lower(existente.alias) = lower(a.alias)
    )
  ORDER BY a.alias
)
WHERE EXISTS (SELECT 1 FROM alias_minmax a WHERE a.nombre = e."nombre");

-- Los ids deterministas y la conversión exacta de 10 o 5 lb a kg
-- siguen la migración de octubre. En peso corporal el incremento es para lastre.
-- El colgado se prescribe en segundos y sin carga. Se guarda 5 lb en kg
-- porque la columna es NOT NULL y el MCP reporta null para PESO_CORPORAL.
INSERT INTO "Exercise" ("id", "nombre", "alias", "grupoMuscularPrimario", "gruposSecundarios",
  "patronMovimiento", "equipo", "unilateral", "incrementoMinimoKg", "videoUrl")
SELECT 'cat' || substr(md5(v.nombre), 1, 22), v.nombre, v.alias, v.primario, v.secundarios,
  v.patron::"PatronMovimiento", v.equipo::"Equipo", v.unilateral,
  CASE v.equipo WHEN 'MANCUERNA' THEN 4.5359237 ELSE 2.26796185 END, v.video_url
FROM ejercicios_minmax v;

-- Verificar los nombres del alta en el catálogo global y que todos tengan video.
DO $$
DECLARE
  verificados integer;
BEGIN
  SELECT count(*) INTO verificados
  FROM ejercicios_minmax v
  WHERE EXISTS (
    SELECT 1 FROM "Exercise" e
    WHERE e."nombre" = v.nombre AND e."esGlobal" AND e."videoUrl" IS NOT NULL
  );

  IF verificados <> 55 THEN
    RAISE EXCEPTION 'Se esperaban 55 ejercicios globales de Min-Max con video y se encontraron %', verificados;
  END IF;
END;
$$;

DROP TABLE ejercicios_minmax;
DROP TABLE alias_minmax;
