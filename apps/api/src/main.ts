import 'reflect-metadata';
import { DatabaseService } from './database/database.service';
import { verifyRelease } from './phone/preflight';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { assertStagingSimulationConfig } from './phone/staging-simulation';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  assertStagingSimulationConfig();
  if (process.env.NODE_ENV==='production' && process.env.STAGING_SIMULATION!=='true') {
    const db = new DatabaseService();
    await db.onModuleInit();
    try { await verifyRelease(db,false); } finally { await db.onModuleDestroy(); }
  }
  const app = await NestFactory.create(AppModule, { cors: false });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  app.enableShutdownHooks();
  // Hosting platforms such as Render inject PORT. Keep API_PORT as the local fallback.
  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 3001);
  await app.listen(port, '0.0.0.0');
}

void bootstrap();
