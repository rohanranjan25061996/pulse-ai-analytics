-- CreateTable
CREATE TABLE "SavedFunnel" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "steps" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedFunnel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SavedFunnel_projectId_createdAt_idx" ON "SavedFunnel"("projectId", "createdAt");

-- AddForeignKey
ALTER TABLE "SavedFunnel" ADD CONSTRAINT "SavedFunnel_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
