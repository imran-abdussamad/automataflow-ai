import { CanActivate, ExecutionContext, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

@Injectable()
export class DashboardAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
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

    return true;
  }
}
