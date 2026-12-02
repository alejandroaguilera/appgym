-- Corrección confirmada del 25 de noviembre (Ciudad de México).
DO $$
DECLARE
  sesion CONSTANT text := '61b76b58-ac3f-4959-a5c3-a4f2ebd06564';
  atleta text;
  origen text;
  destino text;
  movidas integer;
BEGIN
  SELECT "atletaId" INTO atleta FROM "SessionLog" WHERE id = sesion;
  IF NOT FOUND THEN RETURN; END IF; -- Instalaciones sin esta sesión.
  SELECT id INTO STRICT origen FROM "Exercise" WHERE nombre = 'Dominada agarre abierto';
  SELECT id INTO STRICT destino FROM "Exercise" WHERE nombre = 'Jalón al pecho agarre ancho';

  UPDATE "SetLog" SET "exerciseId" = destino, version = version + 1
  WHERE "sessionLogId" = sesion AND "exerciseId" = origen AND tipo = 'TRABAJO'
    AND ((id = '50231a0c-6584-4e7c-b4ef-83b5a457d8cc' AND "pesoKg" = 40.82 AND reps = 12)
      OR (id = '1d85fc0f-064b-4a3d-9a35-7fa63e391745' AND "pesoKg" = 49.9 AND reps = 10));
  GET DIAGNOSTICS movidas = ROW_COUNT;
  IF movidas <> 2 THEN RAISE EXCEPTION 'Se esperaban las dos series confirmadas'; END IF;

  DELETE FROM "PersonalRecord" WHERE "atletaId" = atleta AND "exerciseId" IN (origen, destino);
  UPDATE "SetLog" s SET "esPr" = false FROM "SessionLog" l
  WHERE l.id = s."sessionLogId" AND l."atletaId" = atleta AND s."exerciseId" IN (origen, destino) AND s."esPr";

  -- Mismas cuatro categorías de detectPRs. Cada máximo se compara sólo
  -- con sesiones anteriores y los empates se resuelven por orden de ejecución.
  WITH series AS (
    SELECT s.id, s."exerciseId", s."sessionLogId", s."pesoKg", s.reps, s."completadaEn", l."iniciadaEn", coalesce(l."finalizadaEn", l."iniciadaEn") AS fecha,
      s."pesoKg" * (1 + s.reps / 30.0) AS e1rm
    FROM "SetLog" s JOIN "SessionLog" l ON l.id = s."sessionLogId"
    WHERE l."atletaId" = atleta AND l.estado = 'COMPLETADA' AND s.tipo IN ('TRABAJO','FALLO')
      AND s."exerciseId" IN (origen, destino)
  ), candidatas AS (
    SELECT s.*, c.tipo, c.valor,
      CASE WHEN c.tipo = 'REPS_A_PESO' THEN s."pesoKg" END AS peso_comparacion
    FROM series s CROSS JOIN LATERAL (VALUES
      ('PESO_MAX', s."pesoKg"), ('E1RM', s.e1rm), ('REPS_A_PESO', s.reps::float8)
    ) c(tipo, valor)
  ), mejores AS (
    SELECT DISTINCT ON ("exerciseId", "sessionLogId", tipo, peso_comparacion)
      "exerciseId","sessionLogId","iniciadaEn",fecha,tipo,peso_comparacion,valor,id,"pesoKg",reps,"completadaEn"
    FROM candidatas ORDER BY "exerciseId","sessionLogId",tipo,peso_comparacion,valor DESC,"completadaEn",id
  ), con_volumen AS (
    SELECT * FROM mejores UNION ALL
    SELECT "exerciseId","sessionLogId","iniciadaEn",fecha,'VOLUMEN',NULL,sum("pesoKg"*reps),NULL,NULL,NULL,NULL
    FROM series GROUP BY "exerciseId","sessionLogId","iniciadaEn",fecha
  ), historial AS (
    SELECT *, max(valor) OVER (PARTITION BY "exerciseId",tipo,peso_comparacion ORDER BY "iniciadaEn","sessionLogId"
      ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS anterior FROM con_volumen
  ), records AS (
    SELECT DISTINCT ON ("exerciseId","sessionLogId",tipo) * FROM historial
    WHERE (anterior IS NULL OR valor > anterior) AND (tipo <> 'REPS_A_PESO' OR valor > 0)
    ORDER BY "exerciseId","sessionLogId",tipo,valor DESC,"completadaEn",id
  )
  INSERT INTO "PersonalRecord" (id,"atletaId","exerciseId",tipo,valor,"pesoKg",reps,"setLogId","logradoEn","prAnteriorValor","estimacionBajaConfianza")
  SELECT md5("sessionLogId" || ':' || "exerciseId" || ':' || tipo),atleta,"exerciseId",tipo::"TipoPR",
    CASE WHEN tipo='E1RM' THEN round(valor::numeric,2)::float8 ELSE valor END,
    "pesoKg",reps,id,fecha,anterior,coalesce(tipo='E1RM' AND reps>12,false) FROM records;

  UPDATE "SetLog" s SET "esPr" = true FROM "PersonalRecord" pr WHERE pr."atletaId" = atleta
    AND pr."exerciseId" IN (origen, destino) AND pr."setLogId" = s.id;
END $$;
