import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AutomataFlow AI | Business Automation',
  description: 'AI-powered customer, recruitment, and business operations automation.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
