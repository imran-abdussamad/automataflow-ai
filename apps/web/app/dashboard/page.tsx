import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import DashboardClient from './dashboard-client';
import { DASHBOARD_SESSION_COOKIE, verifyDashboardSession } from '../../lib/dashboard-session';

export default async function DashboardPage() {
  const cookieStore = await cookies();
  const session = cookieStore.get(DASHBOARD_SESSION_COOKIE)?.value;
  if (!verifyDashboardSession(session)) redirect('/login');
  return <DashboardClient />;
}
