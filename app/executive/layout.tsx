'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, GitPullRequest, Home, Shield } from 'lucide-react';

export default function ExecutiveLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  const navItems = [
    { label: 'Executive Home', href: '/', icon: Home },
    { label: 'Priority Cockpit', href: '/dashboard', icon: LayoutDashboard },
    { label: 'Pipeline View', href: '/pipeline', icon: GitPullRequest },
  ];

  return (
    <div className="min-h-screen bg-[#F7F6F2]">
      {/* CEO Top Control Bar */}
      <header className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-gray-200 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-gray-900 text-white rounded-lg">
            <Shield className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-gray-900">Executive Workspace</h2>
            <p className="text-[10px] text-gray-500 font-mono">Role: Chief Executive Officer</p>
          </div>
        </div>

        {/* View Switcher Pills */}
        <nav className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl border border-gray-200/80">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  isActive
                    ? 'bg-white text-gray-900 shadow-sm'
                    : 'text-gray-500 hover:text-gray-900 hover:bg-gray-200/50'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-emerald-600' : 'text-gray-400'}`} />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main>{children}</main>
    </div>
  );
}