import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import EnterpriseAppShell from '@/components/EnterpriseAppShell';
import RouteGuard from '@/components/RouteGuard';
import { Toaster } from 'sonner';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { Analytics } from '@vercel/analytics/next';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Archemist Studio OS 2.0',
  description: 'Enterprise Operations System for Architecture, Site, Procurement, HR & Commercials',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased min-h-screen bg-slate-50 dark:bg-[#081210] text-[#053229] dark:text-[#E1D4C2] transition-colors duration-200`}>
        <AuthProvider>
          <ThemeProvider>
            <RouteGuard>
              <EnterpriseAppShell>
                {children}
              </EnterpriseAppShell>
            </RouteGuard>
            <Toaster
              position="bottom-right"
              toastOptions={{
                style: {
                  background: '#053229',
                  color: '#E1D4C2',
                  border: '1px solid rgba(167, 141, 120, 0.35)',
                  borderRadius: '1rem',
                  fontFamily: 'inherit',
                  boxShadow: '0 8px 30px rgba(5, 50, 41, 0.25)',
                },
                descriptionClassName: 'text-[#BCDDDC] text-[11px] mt-0.5',
              }}
            />
            <Analytics />
            <SpeedInsights />
          </ThemeProvider>
        </AuthProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}