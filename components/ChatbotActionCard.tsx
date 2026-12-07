'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Check, Loader2, ShieldCheck, X } from 'lucide-react';
import type { ChatbotActionProposal } from '@/lib/chatbot/actionTypes';

interface ChatbotActionCardProps {
  proposal: ChatbotActionProposal;
  sessionId: string;
  onResolved: (updated: ChatbotActionProposal) => void;
}

const STATUS_BADGE_STYLE: Record<
  ChatbotActionProposal['status'],
  { label: string; className: string }
> = {
  pending: {
    label: 'Awaiting Confirmation',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  executed: {
    label: 'Confirmed & Applied',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  cancelled: {
    label: 'Cancelled',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  expired: {
    label: 'Expired',
    className: 'bg-red-50 text-red-700 border-red-200',
  },
};

export function ChatbotActionCard({
  proposal,
  sessionId,
  onResolved,
}: ChatbotActionCardProps) {
  const [submitting, setSubmitting] = useState<'confirm' | 'cancel' | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState('');

  const badge = STATUS_BADGE_STYLE[proposal.status] || STATUS_BADGE_STYLE.pending;

  const handleDecision = async (decision: 'confirm' | 'cancel') => {
    if (submitting || proposal.status !== 'pending') return;
    setSubmitting(decision);
    setErrorMsg('');

    try {
      const response = await fetch('/api/chatbot/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proposalId: proposal.id,
          sessionId: proposal.sessionId || sessionId,
          decision,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        if (data.proposal) {
          onResolved(data.proposal as ChatbotActionProposal);
        }
        throw new Error(data.error || 'Could not process action.');
      }
      if (data.proposal) {
        onResolved(data.proposal as ChatbotActionProposal);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Action failed. Please try again.'
      );
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50/90 p-3 text-xs text-slate-800 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
        <div className="flex items-center gap-1.5 font-semibold text-[#142149]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#3D428B] shrink-0" />
          <span>{proposal.title}</span>
        </div>
        <span
          className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${badge.className}`}
        >
          {badge.label}
        </span>
      </div>

      {proposal.description && (
        <p className="mt-1.5 text-[11px] text-slate-500">{proposal.description}</p>
      )}

      <div className="mt-2 space-y-1">
        {proposal.fields.map((field) => (
          <div
            key={`${field.label}-${field.value}`}
            className="flex items-start justify-between gap-3 py-0.5 border-b border-slate-200/40 last:border-b-0"
          >
            <span className="text-[11px] font-medium text-slate-500 shrink-0">
              {field.label}
            </span>
            <span className="text-[11px] font-semibold text-slate-800 text-right break-words">
              {field.value}
            </span>
          </div>
        ))}
      </div>

      {errorMsg && (
        <p className="mt-2 rounded-lg bg-red-50 border border-red-200 px-2.5 py-1.5 text-[11px] text-red-700">
          {errorMsg}
        </p>
      )}

      {proposal.status === 'pending' ? (
        <div className="mt-2.5 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => void handleDecision('cancel')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 disabled:opacity-50 cursor-pointer"
          >
            {submitting === 'cancel' ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <X className="w-3 h-3" />
            )}
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => void handleDecision('confirm')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#3D428B] hover:bg-[#313674] text-[11px] font-semibold text-white disabled:opacity-50 cursor-pointer"
          >
            {submitting === 'confirm' ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Check className="w-3 h-3" />
            )}
            Confirm
          </button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <span>{proposal.resultSummary || badge.label}</span>
          {proposal.status === 'executed' && proposal.resultLink && (
            <Link
              href={proposal.resultLink}
              className="font-semibold text-[#3D428B] hover:underline"
            >
              Open module &#8599;
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
