import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Setup from '../setup';
import { DASHBOARD_SESSION_COOKIE, verifyDashboardSession } from '../../../lib/dashboard-session';

export default async function SetupPage() {
  const cookieStore = await cookies();
  const session = cookieStore.get(DASHBOARD_SESSION_COOKIE)?.value;
  if (!verifyDashboardSession(session)) redirect('/login');
  return <Setup />;
}
