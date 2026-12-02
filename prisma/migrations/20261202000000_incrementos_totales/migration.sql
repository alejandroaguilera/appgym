UPDATE "Exercise" SET "incrementoMinimoKg" = 4.5359237
WHERE unilateral AND equipo NOT IN ('BANDA', 'PESO_CORPORAL');

UPDATE "Exercise" SET "incrementoMinimoKg" = 2.26796185
WHERE nombre IN ('Dominada agarre abierto', 'Dominada agarre cerrado', 'Hiperextensión a 45°', 'Crunch con peso', 'Curl nórdico', 'Nórdico inverso', 'Sissy squat', 'Fondos en paralelas, agarre cerrado');
