-- AlterTable
ALTER TABLE "Prospect" ADD COLUMN     "area" TEXT;

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "area" TEXT,
ADD COLUMN     "responsavelId" TEXT;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_responsavelId_fkey" FOREIGN KEY ("responsavelId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

