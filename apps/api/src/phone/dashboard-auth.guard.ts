import { DatabaseService } from '../database/database.service';
import { ForbiddenException } from '@nestjs/common';
import { CanActivate, ExecutionContext, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

@Injectable()
export class DashboardAuthGuard implements CanActivate {
  constructor(private readonly db: DatabaseService) {}

  canActivate(context: ExecutionContext): boolean | Promise<boolean> {
    const expected = process.env.DASHBOARD_API_TOKEN;
    if (!expected || expected.length < 32) {
      throw new ServiceUnavailableException('Dashboard API is disabled until a 32-character DASHBOARD_API_TOKEN is configured');
    }

    const request = context.switchToHttp().getRequest<Request>();
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException('A dashboard bearer token is required');
    }

    const supplied = Buffer.from(authorization.slice(7));
    const configured = Buffer.from(expected);
    if (supplied.length !== configured.length || !timingSafeEqual(supplied, configured)) {
      throw new UnauthorizedException('Invalid dashboard bearer token');
    }

    const requested = request.method === 'GET' ? request.query.organisationId : request.body?.organisationId;
    const scope = process.env.DASHBOARD_ORGANISATION_ID;
    if (scope && requested === scope) return true;
    if (!scope && process.env.STAGING_SIMULATION === 'true') {
      return this.db.query<{id:string}>('SELECT id FROM organisations LIMIT 2').then(rows => {
        if (rows.length !== 1 || rows[0]?.id !== requested) throw new ForbiddenException('Organisation unavailable');
        return true;
      });
    }
    throw new ForbiddenException('Organisation unavailable');
  }
}
