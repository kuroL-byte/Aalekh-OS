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
                className:
                  '!rounded-2xl !backdrop-blur-2xl !border !border-white/80 dark:!border-sky-400/25 !bg-white/90 dark:!bg-[#080d1c]/90 !text-slate-900 dark:!text-slate-100 !shadow-[0_18px_40px_-10px_rgba(15,23,42,0.2)] dark:!shadow-[0_22px_48px_-12px_rgba(0,0,0,0.85)]',
                descriptionClassName:
                  '!text-slate-600 dark:!text-slate-300 text-[11px] mt-0.5',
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