import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AutomataFlow AI | Turn Missed Calls Into Booked Roof Inspections',
  description: 'SMS-first lead recovery for roofing contractors. Respond to missed calls, qualify roofing enquiries, flag urgent leaks, and help homeowners book inspections.',
  openGraph: {
    title: 'AutomataFlow AI | Roofing Lead Recovery',
    description: 'Turn missed calls into qualified roofing leads and booked inspections.',
    type: 'website',
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
