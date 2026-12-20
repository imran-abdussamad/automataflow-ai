import { NextRequest, NextResponse } from 'next/server';
import { DASHBOARD_SESSION_COOKIE, verifyDashboardSession } from './dashboard-session';

export async function proxyDashboardRequest(
  request: NextRequest,
  path: string[],
  method: 'GET' | 'PATCH' | 'POST',
): Promise<NextResponse> {
  if (!verifyDashboardSession(request.cookies.get(DASHBOARD_SESSION_COOKIE)?.value)) {
    return NextResponse.json({ message: 'Dashboard session expired. Please sign in again.' }, { status: 401 });
  }

  if (method !== 'GET' && request.headers.get('origin') !== request.nextUrl.origin) {
    return NextResponse.json({ message: 'Cross-origin dashboard requests are not allowed.' }, { status: 403 });
  }

  const baseUrl = process.env.API_BASE_URL?.replace(/\/+$/, '');
  const token = process.env.DASHBOARD_API_TOKEN;
  const organisationId = process.env.DASHBOARD_ORGANISATION_ID;
  if (!baseUrl || !token || !organisationId) {
    return NextResponse.json({
      message: 'Dashboard server configuration is incomplete. Set API_BASE_URL, DASHBOARD_API_TOKEN, and DASHBOARD_ORGANISATION_ID.',
    }, { status: 503 });
  }

  if (path.some(part => !/^[a-zA-Z0-9-]+$/.test(part))) {
    return NextResponse.json({ message:'Unknown dashboard route' }, {status:404});
  }
  const upstreamOrigin = new URL(baseUrl);
  const local = ['localhost','127.0.0.1','[::1]'].includes(upstreamOrigin.hostname);
  if ((!local && upstreamOrigin.protocol !== 'https:') || upstreamOrigin.username || upstreamOrigin.password) {
    return NextResponse.json({message:'Invalid API configuration'}, {status:503});
  }
  const url = new URL('/api/v1/dashboard/' + path.map(encodeURIComponent).join('/'), baseUrl);
  if (method === 'GET') url.searchParams.set('organisationId', organisationId);

  let body: string | undefined;
  if (method !== 'GET') {
    let input: Record<string, unknown> = {};
    try {
      const parsed = await request.json() as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        input = parsed as Record<string, unknown>;
      }
    } catch {
      return NextResponse.json({ message: 'A valid JSON request body is required.' }, { status: 400 });
    }
    body = JSON.stringify({ ...input, organisationId });
  }

  try {
    const upstream = await fetch(url, {
      method,
      headers: {
        Authorization: 'Bearer ' + token,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body } : {}),
      redirect: 'error', cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    const responseBody = await upstream.text();
    return new NextResponse(responseBody, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') ?? 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return NextResponse.json({ message: 'The AutomataFlow API could not be reached.' }, { status: 502 });
  }
}
