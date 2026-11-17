'use client';

import React, { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { 
  ClipboardList, 
  AlertTriangle, 
  Send, 
  CheckCircle2, 
  HardHat, 
  Building2,
  FileText
} from 'lucide-react';

interface Project {
  id: string;
  project_code: string;
  project_name: string;
}

export default function DSRPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [workCompleted, setWorkCompleted] = useState('');
  const [laborCount, setLaborCount] = useState('0');
  
  // L1 Blocker fields
  const [isL1Blocker, setIsL1Blocker] = useState(false);
  const [blockerTitle, setBlockerTitle] = useState('');
  const [blockerPriority, setBlockerPriority] = useState('HIGH');
  const [blockerDescription, setBlockerDescription] = useState('');

  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const supabase = createClient();

  useEffect(() => {
    async function fetchProjects() {
      const { data, error } = await supabase.from('projects').select('id, project_code, project_name');
      if (data && data.length > 0) {
        setProjects(data);
        setSelectedProjectId(data[0].id);
      }
    }
    fetchProjects();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    // Inside handleSubmit in app/dsr/page.tsx:

const { data: userRes } = await supabase.auth.getUser();
const currentUserId = userRes?.user?.id || null;

const { error: dsrError } = await supabase.from('daily_site_reports').insert({
  project_id: selectedProjectId,
  submitted_by: currentUserId,
  supervisor_id: currentUserId, // Added to satisfy schema
  work_completed_notes: workCompleted,
  labor_count: parseInt(laborCount, 10) || 0,
});
    
    e.preventDefault();
    setLoading(true);
    setErrorMessage('');
    setSubmitted(false);

    try {
      // 1. Submit Daily Site Report
      const { data: userRes } = await supabase.auth.getUser();
      
      const { error: dsrError } = await supabase.from('daily_site_reports').insert({
        project_id: selectedProjectId,
        submitted_by: userRes?.user?.id || null,
        work_completed_notes: workCompleted,
        labor_count: parseInt(laborCount, 10) || 0,
      });

      if (dsrError) throw dsrError;

      // 2. If flagged as L1 Blocker, trigger insertion into blocker_alerts
      if (isL1Blocker) {
        const { error: blockerError } = await supabase.from('blocker_alerts').insert({
          project_id: selectedProjectId,
          title: blockerTitle,
          priority: blockerPriority,
          description: blockerDescription,
          created_by: userRes?.user?.id || null,
        });

        if (blockerError) throw blockerError;
      }

      setSubmitted(true);
      setWorkCompleted('');
      setLaborCount('0');
      setIsL1Blocker(false);
      setBlockerTitle('');
      setBlockerDescription('');
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to submit site report.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 flex justify-center items-center">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
        
        {/* Header */}
        <div className="flex items-center gap-3 pb-4 mb-6 border-b border-slate-800">
          <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-500">
            <HardHat className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">Daily Site Report (DSR)</h1>
            <p className="text-xs text-slate-400">Log progress & submit critical site blockers</p>
          </div>
        </div>

        {submitted && (
          <div className="mb-6 p-4 bg-emerald-950/40 border border-emerald-800/60 rounded-xl flex items-center gap-3 text-emerald-400 text-sm">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>Daily Site Report submitted successfully!</span>
          </div>
        )}

        {errorMessage && (
          <div className="mb-6 p-4 bg-red-950/40 border border-red-800/60 rounded-xl text-red-400 text-sm">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Select Project */}
          <div>
            <label className="block text-xs uppercase font-semibold text-slate-400 mb-2">Select Project</label>
            <div className="relative">
              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
              >
                {projects.length === 0 && <option value="">No active projects found</option>}
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.project_code} — {p.project_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Labor Count & Summary */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs uppercase font-semibold text-slate-400 mb-2">On-Site Labor Count</label>
              <input
                type="number"
                min="0"
                value={laborCount}
                onChange={(e) => setLaborCount(e.target.value)}
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Work Completed */}
          <div>
            <label className="block text-xs uppercase font-semibold text-slate-400 mb-2">Work Executed Today</label>
            <textarea
              rows={3}
              value={workCompleted}
              onChange={(e) => setWorkCompleted(e.target.value)}
              placeholder="Detail site activities, material deliveries, and milestones..."
              required
              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-3 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Toggle L1 Critical Blocker */}
          <div className="pt-2">
            <label className="flex items-center gap-3 cursor-pointer p-3 bg-slate-950 border border-slate-800 rounded-lg hover:border-red-900/50 transition-all">
              <input
                type="checkbox"
                checked={isL1Blocker}
                onChange={(e) => setIsL1Blocker(e.target.checked)}
                className="w-4 h-4 accent-red-500 rounded cursor-pointer"
              />
              <div className="flex items-center gap-2 text-sm font-semibold text-red-400">
                <AlertTriangle className="w-4 h-4" />
                Flag as L1 Critical Blocker
              </div>
            </label>
          </div>

          {/* Blocker Sub-Form */}
          {isL1Blocker && (
            <div className="p-4 bg-red-950/20 border border-red-900/40 rounded-xl space-y-4">
              <div className="text-xs uppercase font-bold text-red-400 tracking-wider">
                L1 Blocker Details (Triggers CEO Alert)
              </div>
              
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Blocker Title</label>
                <input
                  type="text"
                  placeholder="e.g. Material Delay / Design Mismatch"
                  value={blockerTitle}
                  onChange={(e) => setBlockerTitle(e.target.value)}
                  required={isL1Blocker}
                  className="w-full bg-slate-950 border border-red-900/50 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Priority Level</label>
                <select
                  value={blockerPriority}
                  onChange={(e) => setBlockerPriority(e.target.value)}
                  className="w-full bg-slate-950 border border-red-900/50 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
                >
                  <option value="HIGH">HIGH - Site Delayed</option>
                  <option value="CRITICAL">CRITICAL - Operations Halted</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Impact Description</label>
                <textarea
                  rows={2}
                  placeholder="Describe cause and necessary intervention..."
                  value={blockerDescription}
                  onChange={(e) => setBlockerDescription(e.target.value)}
                  required={isL1Blocker}
                  className="w-full bg-slate-950 border border-red-900/50 rounded-lg p-3 text-sm text-white focus:outline-none focus:border-red-500"
                />
              </div>
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg transition-all flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
          >
            {loading ? (
              <span>Submitting Report...</span>
            ) : (
              <>
                <Send className="w-4 h-4" />
                Submit Daily Site Report
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}