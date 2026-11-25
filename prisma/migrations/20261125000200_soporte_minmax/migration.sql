-- Soporte completo del programa Min-Max (SPEC-APPGYM-BLOQUE-4 v3).
--
-- Sólo agrega: columnas nullable o con default, tres enums y una tabla. Nada
-- de lo que existe cambia de significado, así que una fila vieja se comporta
-- exactamente igual que antes (rirPorSerie [] = "usa rirObjetivo",
-- unidadReps null = "hereda la de la plantilla", etc.).
-- CreateEnum
CREATE TYPE "TecnicaIntensidad" AS ENUM ('PARCIALES_ESTIRAMIENTO', 'DROP_SET', 'MYO_REPS', 'PAUSA_ESTATICA');
-- CreateEnum
CREATE TYPE "MotivoEquivalencia" AS ENUM ('SIN_EQUIPO', 'OCUPADO', 'MOLESTIA', 'PREFERENCIA');
-- CreateEnum
CREATE TYPE "OrigenEquivalencia" AS ENUM ('CHAT_IA', 'SUSTITUCION_MANUAL', 'COACH');
-- AlterTable
ALTER TABLE "SessionLog" ADD COLUMN     "recuperacionPct" INTEGER;
-- AlterTable
ALTER TABLE "SetLog" ADD COLUMN     "repsExtra" INTEGER,
ADD COLUMN     "segundosExtra" INTEGER;
-- AlterTable
ALTER TABLE "TemplateExercise" ADD COLUMN     "calentamientosMax" INTEGER,
ADD COLUMN     "calentamientosMin" INTEGER,
ADD COLUMN     "descansoMaxSeg" INTEGER,
ADD COLUMN     "repsPorSerie" JSONB,
ADD COLUMN     "rirPorSerie" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "sustitutosIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "tecnicaUltimaSerie" "TecnicaIntensidad";
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "repsMinimasRestriccion" INTEGER;
-- AlterTable
ALTER TABLE "WeekPrescription" ADD COLUMN     "agrupacion" TEXT,
ADD COLUMN     "calentamientosMax" INTEGER,
ADD COLUMN     "calentamientosMin" INTEGER,
ADD COLUMN     "descansoMaxSeg" INTEGER,
ADD COLUMN     "esOpcional" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "repsPorSerie" JSONB,
ADD COLUMN     "rirPorSerie" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "sustitutosIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "tecnicaUltimaSerie" "TecnicaIntensidad",
ADD COLUMN     "unidadReps" "UnidadReps";
-- CreateTable
CREATE TABLE "EquivalenciaEjercicio" (
    "id" TEXT NOT NULL,
    "atletaId" TEXT NOT NULL,
    "exerciseOrigenId" TEXT NOT NULL,
    "exerciseSustitutoId" TEXT,
    "motivo" "MotivoEquivalencia" NOT NULL,
    "permanente" BOOLEAN NOT NULL,
    "preguntaUsuario" TEXT,
    "respuestaIa" TEXT,
    "propuestaFueraCatalogo" TEXT,
    "nota" TEXT,
    "origen" "OrigenEquivalencia" NOT NULL,
    "sessionLogId" TEXT,
    "revisadaPorCoachEn" TIMESTAMP(3),
    "revocadaEn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EquivalenciaEjercicio_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "EquivalenciaEjercicio_atletaId_exerciseOrigenId_idx" ON "EquivalenciaEjercicio"("atletaId", "exerciseOrigenId");
-- AddForeignKey
ALTER TABLE "EquivalenciaEjercicio" ADD CONSTRAINT "EquivalenciaEjercicio_exerciseOrigenId_fkey" FOREIGN KEY ("exerciseOrigenId") REFERENCES "Exercise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "EquivalenciaEjercicio" ADD CONSTRAINT "EquivalenciaEjercicio_exerciseSustitutoId_fkey" FOREIGN KEY ("exerciseSustitutoId") REFERENCES "Exercise"("id") ON DELETE SET NULL ON UPDATE CASCADE;
