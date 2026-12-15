'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BarChart3, Layers, Shield, TrendingUp } from 'lucide-react';
import { FEATURE_FLAGS } from '@/lib/featureFlags';
import { getDepartmentHome, useAuth } from '@/context/AuthContext';
import { isExecutiveRole } from '@/lib/projectAccess';

const NAV_ITEMS = [
  { label: 'Command Center', href: '/executive/dashboard', icon: BarChart3 },
  { label: 'Pipeline Matrix', href: '/dashboard', icon: Layers },
  { label: 'Pipeline Funnel', href: '/executive/pipeline', icon: TrendingUp },
] as const;

export default function ExecutiveLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const isExec = isExecutiveRole(
    user?.department,
    user?.role_title,
    user?.designation,
    user?.email,
    user?.full_name
  );

  useEffect(() => {
    if (!authLoading && (!user || !isExec)) {
      router.replace(user ? getDepartmentHome(user.department) : '/login');
    }
  }, [authLoading, user, isExec, router]);

  if (!FEATURE_FLAGS.ENABLE_EXECUTIVE_DASHBOARD || authLoading || !user || !isExec) {
    return null;
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#0F172A]">
      <header className="sticky top-0 z-40 bg-[#FFFFFF]/95 backdrop-blur-sm border-b border-[#E7E2D9] px-4 sm:px-6 lg:px-8 py-3">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#C85A32] text-[#FFFFFF] flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-[#0F172A]">
                Aalekh Executive
              </h2>
              <p className="text-[11px] text-[#475569] font-medium">
                Executive Only &bull; Analytical Command Center
              </p>
            </div>
          </div>

          <nav
            aria-label="Executive navigation"
            className="flex items-center gap-1 bg-[#FAF8F5] p-1 rounded-xl border border-[#E7E2D9]"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href ||
                (item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#C85A32] text-[#FFFFFF]'
                      : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#FFFFFF]'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 ${isActive ? 'text-[#FFFFFF]' : 'text-[#C85A32]'}`}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto">{children}</main>
    </div>
  );
}
