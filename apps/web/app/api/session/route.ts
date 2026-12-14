import { NextRequest, NextResponse } from 'next/server';
import {
  createDashboardSession,
  DASHBOARD_SESSION_COOKIE,
  verifyDashboardPassword,
} from '../../../lib/dashboard-session';

export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) {
    return NextResponse.json({ message: 'Cross-origin sign-in is not allowed.' }, { status: 403 });
  }

  const session = createDashboardSession();
  if (!session || !process.env.DASHBOARD_ACCESS_PASSWORD || process.env.DASHBOARD_ACCESS_PASSWORD.length < 16) {
    return NextResponse.json({ message: 'Dashboard sign-in is not configured on this server.' }, { status: 503 });
  }

  let password = '';
  try {
    const body = await request.json() as { password?: unknown };
    if (typeof body.password === 'string') password = body.password;
  } catch {
    return NextResponse.json({ message: 'A valid password is required.' }, { status: 400 });
  }

  if (!verifyDashboardPassword(password)) {
    return NextResponse.json({ message: 'The password is incorrect.' }, { status: 401 });
  }

  const response = NextResponse.json({ authenticated: true });
  response.cookies.set(DASHBOARD_SESSION_COOKIE, session.value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: session.maxAge,
  });
  return response;
}

export async function DELETE(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) {
    return NextResponse.json({ message: 'Cross-origin sign-out is not allowed.' }, { status: 403 });
  }
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(DASHBOARD_SESSION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 0,
  });
  return response;
}
