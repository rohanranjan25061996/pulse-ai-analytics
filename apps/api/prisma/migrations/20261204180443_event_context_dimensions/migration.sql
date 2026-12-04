-- AlterTable
ALTER TABLE "AnalyticsEvent" ADD COLUMN     "browser" TEXT,
ADD COLUMN     "country" TEXT,
ADD COLUMN     "deviceType" TEXT,
ADD COLUMN     "platform" TEXT,
ADD COLUMN     "sessionId" TEXT;
