import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import EnterpriseAppShell from '@/components/EnterpriseAppShell';
import RouteGuard from '@/components/RouteGuard';
import { Toaster } from 'sonner';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  variable: '--font-jetbrains-mono',
  subsets: ['latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Internal Tool',
  description: 'Enterprise Operations System for Architecture, Site, Procurement, HR & Commercials',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="frosted-light" data-accent="emerald" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} antialiased min-h-[100dvh] bg-[var(--app-bg-base)] text-[var(--text)] transition-colors duration-200 overflow-x-clip`}
      >
        <AuthProvider>
          <ThemeProvider>
            <RouteGuard>
              <EnterpriseAppShell>{children}</EnterpriseAppShell>
            </RouteGuard>
            <Toaster
              position="bottom-right"
              toastOptions={{
                className:
                  '!rounded-lg !border !border-[var(--border)] !bg-[var(--card)] !text-[var(--text)] !shadow-sm',
                descriptionClassName:
                  '!text-[var(--muted)] text-xs mt-0.5',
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
