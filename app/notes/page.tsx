import React, { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import NotesWorkspace from '@/components/notes/NotesWorkspace';

export default function NotesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] flex items-center justify-center bg-[#EBF3FB] dark:bg-[#07111C]">
          <Loader2 className="w-6 h-6 animate-spin text-[#3B82C4] dark:text-[#60A5FA]" />
        </div>
      }
    >
      <NotesWorkspace />
    </Suspense>
  );
}
