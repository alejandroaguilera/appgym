-- Videos del catálogo actual, resueltos por nombre porque los ids varían entre bases.
--
-- Sin BEGIN/COMMIT propios: Prisma ya aplica cada migración como una sola
-- transacción, y con un BEGIN explícito el error que se reportaba era el
-- genérico "current transaction is aborted" en vez del RAISE de abajo, que es
-- justo el mensaje que hay que leer. Por eso las tablas temporales se borran a
-- mano al final en vez de con ON COMMIT DROP.
CREATE TEMP TABLE videos_catalogo (nombre text PRIMARY KEY, video_url text NOT NULL);
INSERT INTO videos_catalogo (nombre, video_url)
VALUES
  ('Rotación externa con banda', 'https://www.msdmanuals.com/home/multimedia/video/standing-resisted-shoulder-external-rotation'),
  ('Face pull en polea', 'https://youtu.be/ljgqer1ZpXg'),
  ('Curl femoral sentado', 'https://youtu.be/oWJBLChYZOQ'),
  ('Curl femoral en máquina', 'https://youtu.be/y28L1m1PYUQ'),
  ('Sentadilla hack en máquina', 'https://youtu.be/o3ngCzuhkzw'),
  ('Prensa de piernas', 'https://youtu.be/ksBaBSfmZf4'),
  ('Extensión de cuádriceps', 'https://youtu.be/G0_M9LBCT0o'),
  ('Peso muerto rumano con mancuernas', 'https://youtu.be/CaryZp20CuI'),
  ('Peso muerto rumano con barra', 'https://youtu.be/xbnan2iNh-Q'),
  ('Hip thrust', 'https://youtu.be/8RwbLtfLu6A'),
  ('Patada de glúteo en polea', 'https://youtu.be/JLS9Cvw_CHY'),
  ('Elevación de talones', 'https://youtu.be/WMkCGNwo5ts'),
  ('Press inclinado mancuernas neutro', 'https://youtu.be/dhSKkQdUzoA'),
  ('Press mancuernas agarre neutro', 'https://youtu.be/qmyToaabqdQ'),
  ('Press de pecho en máquina, agarre neutro', 'https://youtu.be/qTSTOVVr8rU'),
  ('Aperturas en polea', 'https://youtu.be/FzWZ0eKMgoM'),
  ('Aperturas en máquina', 'https://youtu.be/xei-JEpfAS4'),
  ('Jalón al pecho, agarre neutro', 'https://youtu.be/7l859qd4E48'),
  ('Jalón al pecho agarre ancho', 'https://youtu.be/nDl3VjkLPQE'),
  ('Jalón a una mano en polea', 'https://youtu.be/01pnZt1uVFI'),
  ('Pullover en polea, brazos rectos', 'https://youtu.be/IJbGMtS5L_g'),
  ('Remo en máquina con apoyo de pecho', 'https://youtu.be/QZ7VZpjNTG8'),
  ('Remo sentado en polea, agarre neutro', 'https://youtu.be/eE4gq91O2CQ'),
  ('Remo con mancuerna a una mano', 'https://youtu.be/sRFfRwqE49E'),
  ('Press hombro mancuernas neutro', 'https://youtu.be/E8iX0ChUQbM'),
  ('Press de hombro en máquina', 'https://youtu.be/0oycV4D84F0'),
  ('Elevaciones laterales', 'https://youtu.be/Z8OrSIk_574'),
  ('Elevación lateral en polea', 'https://youtu.be/DX1WzS7k0Uc'),
  ('Pájaros en máquina', 'https://youtu.be/WkI6IHmYORY'),
  ('Curl bíceps con mancuernas', 'https://youtu.be/kSxgX6HIYxQ'),
  ('Curl inclinado con mancuernas', 'https://youtu.be/Nf1_Ok0LDcI'),
  ('Curl martillo', 'https://youtu.be/AS4FeNiHyKg'),
  ('Extensión de tríceps con cuerda', 'https://youtu.be/B5S2mbg0g5c'),
  ('Extensión de tríceps en polea sobre la cabeza', 'https://youtu.be/7GvY7yTEepM'),
  ('Extensión de tríceps sobre la cabeza', 'https://youtu.be/5KX0EjOTMaI'),
  ('Patada de tríceps en polea', 'https://youtu.be/FGJ64JyKod0'),
  ('Press francés con mancuernas', 'https://youtu.be/i3h1LfCnnoQ'),
  ('Crunch en polea', 'https://youtu.be/LvJM9V3D_CQ');

-- Comprobar toda la lista antes de actualizar para detectar diferencias de catálogo.
DO $$
DECLARE
  faltantes text;
BEGIN
  SELECT string_agg(v.nombre, ', ' ORDER BY v.nombre) INTO faltantes
  FROM videos_catalogo v
  WHERE NOT EXISTS (SELECT 1 FROM "Exercise" e WHERE e."nombre" = v.nombre);

  -- Única excepción: una base sin sembrar (base local nueva, o la base sombra
  -- de `prisma migrate dev`). Ahí todavía no existen los ejercicios del seed
  -- —que entra después de las migraciones—, así que "faltan" todos y no hay
  -- nada mal escrito: fallar sólo impediría levantar un entorno desde cero.
  -- Se reconoce por no tener ningún usuario. En una base real, cualquier
  -- nombre que no exista aborta la migración entera.
  IF NOT EXISTS (SELECT 1 FROM "User") THEN
    RAISE NOTICE 'Base sin sembrar: se asignan sólo los videos de los ejercicios que ya existan.';
    RETURN;
  END IF;

  IF faltantes IS NOT NULL THEN
    RAISE EXCEPTION 'Faltan ejercicios del catálogo para asignar videos: %', faltantes;
  END IF;
END;
$$;

UPDATE "Exercise" e
SET "videoUrl" = v.video_url
FROM videos_catalogo v
WHERE e."nombre" = v.nombre;

DROP TABLE videos_catalogo;
