import "reflect-metadata";
import * as dotenv from "dotenv";
dotenv.config({ path: "../../.env" });
import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { json } from "express";
import { securityMiddleware } from "./security.middleware";

async function bootstrap() {
  if (process.env.NODE_ENV === "production" && !process.env.WEB_ORIGIN) {
    throw new Error("WEB_ORIGIN must be configured in production");
  }
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.getHttpAdapter().getInstance().set("trust proxy", process.env.TRUST_PROXY === "true");
  app.use(json({ limit: "16kb" }));
  app.use(securityMiddleware);
  app.setGlobalPrefix("");
  app.enableCors({
    origin: process.env.WEB_ORIGIN ?? "http://localhost:3000",
    credentials: true,
  });
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  }));
  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);
  await app.listen(port);
  console.log(`Pulse API listening on http://localhost:${port}`);
}
void bootstrap();
