'use client';

import React from 'react';

export default function HRLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#053229]">
      {children}
    </div>
  );
}