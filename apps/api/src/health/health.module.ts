import { Controller, Get, Module } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Controller('health')
class HealthController {
  constructor(private readonly database: DatabaseService) {}

  // Liveness: confirms that the API process is running.
  @Get()
  getHealth() {
    return { status: 'ok', service: 'automataflow-api', timestamp: new Date().toISOString() };
  }

  // Readiness: confirms the API can reach its required PostgreSQL database.
  @Get('ready')
  async getReadiness() {
    await this.database.query('SELECT 1');
    return {
      status: 'ready',
      service: 'automataflow-api',
      checks: { database: 'ok' },
      timestamp: new Date().toISOString(),
    };
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
