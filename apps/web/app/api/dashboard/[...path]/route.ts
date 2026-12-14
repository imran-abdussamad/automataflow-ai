import { NextRequest } from 'next/server';
import { proxyDashboardRequest } from '../../../../lib/dashboard-proxy';

type RouteContext = { params: Promise<{ path: string[] }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  return proxyDashboardRequest(request, path, 'GET');
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  return proxyDashboardRequest(request, path, 'PATCH');
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  return proxyDashboardRequest(request, path, 'POST');
}
