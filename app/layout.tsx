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
    <html lang="en" data-theme="midnight-glass" className="dark" suppressHydrationWarning>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased min-h-screen bg-[#eef2f6] dark:bg-[#040711] text-[#053229] dark:text-slate-100 transition-colors duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]`}>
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
      </body>
    </html>
  );
}