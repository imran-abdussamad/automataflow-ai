import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import postgres from 'postgres';
import { DATABASE_MIGRATIONS } from './database.migrations';

type QueryExecutor = {
  unsafe(query: string, parameters?: unknown[]): Promise<Array<Record<string, unknown>>>;
};

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private client: ReturnType<typeof postgres> | null = null;

  get isConfigured(): boolean {
    return this.client !== null;
  }

  async onModuleInit(): Promise<void> {
    const connectionString = process.env.DATABASE_URL;

    if (!connectionString) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('DATABASE_URL is required in production');
      }
      this.logger.warn('DATABASE_URL is not configured; database-backed phone routes are unavailable');
      return;
    }

    if (process.env.NODE_ENV === 'production' && process.env.DATABASE_SSL !== 'true') {
      throw new Error('DATABASE_SSL=true is required for production database connections');
    }

    this.client = postgres(connectionString, {
      max: Number(process.env.DATABASE_POOL_MAX ?? 10),
      idle_timeout: 20,
      connect_timeout: 10,
      ssl: process.env.DATABASE_SSL === 'true' ? 'require' : false,
      application_name: 'automataflow-api',
    });

    try {
      await this.client.unsafe('SELECT 1');
      await this.runMigrations();
      this.logger.log('PostgreSQL connected and migrations are current');
    } catch (error) {
      await this.client.end({ timeout: 2 });
      this.client = null;
      throw error;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.end({ timeout: 5 });
      this.client = null;
    }
  }

  async query<T extends Record<string, unknown>>(
    statement: string,
    parameters: unknown[] = [],
  ): Promise<T[]> {
    if (!this.client) {
      throw new ServiceUnavailableException('PostgreSQL is not configured for this API instance');
    }

    return this.client.unsafe(statement, parameters as never[]) as unknown as Promise<T[]>;
  }

  async transaction<T>(callback: (executor: QueryExecutor) => Promise<T>): Promise<T> {
    if (!this.client) {
      throw new ServiceUnavailableException('PostgreSQL is not configured for this API instance');
    }

    return this.client.begin(async (transaction) => callback(transaction as unknown as QueryExecutor));
  }

  private async runMigrations(): Promise<void> {
    if (!this.client) return;

    await this.client.unsafe(
      'CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())',
    );

    for (const migration of DATABASE_MIGRATIONS) {
      await this.client.begin(async (transaction) => {
        // Serialize startup migrations across API replicas.
        await transaction.unsafe('SELECT pg_advisory_xact_lock(741902611)');
        const applied = await transaction.unsafe(
          'SELECT version FROM schema_migrations WHERE version = $1',
          [migration.version],
        );

        if (applied.length > 0) return;

        for (const statement of migration.statements) {
          await transaction.unsafe(statement);
        }
        await transaction.unsafe(
          'INSERT INTO schema_migrations (version) VALUES ($1)',
          [migration.version],
        );
      });

      this.logger.log('Checked database migration ' + migration.version);
    }
  }
}
