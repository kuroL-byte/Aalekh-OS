'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Award,
  X,
  Loader2,
  Plus,
  Clock,
  Wallet,
  CheckCircle2,
  XCircle,
  Calendar,
  Sparkles,
} from 'lucide-react';
import { studioToast } from '@/lib/toast';
import {
  calculateCompOffFromExtraHours,
  estimateBasicSalaryEncashmentAmount,
  getYyyyMmFromDateStr,
  type ComputedLeaveBalances,
} from '@/lib/leaveBalance';
import type { CompOffLedgerEntry } from '@/lib/leaveServer';

export interface CompOffStaffOption {
  id: string;
  full_name: string;
  department?: string;
  designation?: string;
  email?: string;
  base_monthly_salary?: number;
}

interface GrantCompOffModalProps {
  isOpen: boolean;
  onClose: () => void;
  employees: CompOffStaffOption[];
  initialEmployeeId?: string | null;
  initialTab?: 'credit' | 'encash';
  onUpdated?: () => void;
}

export default function GrantCompOffModal(props: GrantCompOffModalProps) {
  if (!props.isOpen) return null;
  return (
    <GrantCompOffModalInner
      key={`${props.initialEmployeeId || 'default'}:${props.initialTab || 'credit'}`}
      {...props}
    />
  );
}

function GrantCompOffModalInner({
  onClose,
  employees,
  initialEmployeeId,
  initialTab = 'credit',
  onUpdated,
}: GrantCompOffModalProps) {
  const [activeTab, setActiveTab] = useState<'credit' | 'encash'>(initialTab);
  const [selectedUserId, setSelectedUserId] = useState<string>(
    initialEmployeeId || employees[0]?.id || ''
  );

  const [loadingData, setLoadingData] = useState(false);
  const [balances, setBalances] = useState<ComputedLeaveBalances | null>(null);
  const [userLedger, setUserLedger] = useState<CompOffLedgerEntry[]>([]);
  const [allPendingEncashments, setAllPendingEncashments] = useState<CompOffLedgerEntry[]>([]);
  const [basicSalaryMonthly, setBasicSalaryMonthly] = useState<number>(0);

  // Credit form state
  const [deltaDays, setDeltaDays] = useState<string>('1');
  const [extraHoursInput, setExtraHoursInput] = useState<string>('');
  const [workDate, setWorkDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [creditReason, setCreditReason] = useState<string>('');
  const [submittingCredit, setSubmittingCredit] = useState(false);

  // Encashment form state
  const [encashDays, setEncashDays] = useState<string>('0.5');
  const encashDaysRef = useRef<string>('0.5');
  const [payoutMonth, setPayoutMonth] = useState<string>(getYyyyMmFromDateStr());
  const [encashAmountInput, setEncashAmountInput] = useState<string>('');
  const [encashReason, setEncashReason] = useState<string>('');
  const [processingEncash, setProcessingEncash] = useState(false);
  const [reviewingEntryId, setReviewingEntryId] = useState<string | null>(null);

  const staffNameById = useMemo(() => {
    const map = new Map<string, CompOffStaffOption>();
    employees.forEach((emp) => map.set(emp.id, emp));
    return map;
  }, [employees]);

  const loadEmployeeCompOff = useCallback(async () => {
    if (!selectedUserId) return;
    setLoadingData(true);
    try {
      const [userRes, allRes] = await Promise.all([
        fetch(`/api/hr/comp-off?userId=${encodeURIComponent(selectedUserId)}`, {
          cache: 'no-store',
        }),
        fetch('/api/hr/comp-off?scope=all', { cache: 'no-store' }),
      ]);
      const userJson = await userRes.json();
      if (userRes.ok && userJson.success) {
        setBalances(userJson.balances || null);
        setUserLedger(Array.isArray(userJson.ledger) ? userJson.ledger : []);
        const empSalary = Number(
          userJson.basicSalaryMonthly ||
            staffNameById.get(selectedUserId)?.base_monthly_salary ||
            0
        );
        setBasicSalaryMonthly(empSalary);
        if (empSalary > 0) {
          const est = estimateBasicSalaryEncashmentAmount(
            empSalary,
            Number(encashDaysRef.current) || 0.5,
            30
          );
          setEncashAmountInput(est > 0 ? String(est) : '');
        } else {
          setEncashAmountInput('');
        }
      }

      if (allRes.ok) {
        const allJson = await allRes.json();
        if (allJson?.success && Array.isArray(allJson.ledger)) {
          setAllPendingEncashments(
            allJson.ledger.filter(
              (entry: CompOffLedgerEntry) =>
                entry.entry_type === 'ENCASHMENT' && entry.status === 'PENDING'
            )
          );
        }
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingData(false);
    }
  }, [selectedUserId, staffNameById]);

  useEffect(() => {
    if (!selectedUserId) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadEmployeeCompOff();
      }
    });
    return () => {
      active = false;
    };
  }, [selectedUserId, loadEmployeeCompOff]);

  const handleExtraHoursChange = (val: string) => {
    setExtraHoursInput(val);
    const hrs = Number(val);
    if (Number.isFinite(hrs) && hrs >= 4) {
      setDeltaDays(String(calculateCompOffFromExtraHours(hrs)));
    }
  };

  const handleEncashDaysChange = (val: string) => {
    setEncashDays(val);
    encashDaysRef.current = val;
    const d = Number(val);
    if (basicSalaryMonthly > 0 && Number.isFinite(d) && d > 0) {
      setEncashAmountInput(
        String(estimateBasicSalaryEncashmentAmount(basicSalaryMonthly, d, 30))
      );
    }
  };

  const handleGrantCompOff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId) return;
    setSubmittingCredit(true);
    try {
      const res = await fetch('/api/hr/comp-off', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUserId: selectedUserId,
          deltaDays: Number(deltaDays),
          extraHours: extraHoursInput ? Number(extraHoursInput) : undefined,
          workDate: workDate || undefined,
          reason: creditReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not update Comp-Off balance.');
      }

      studioToast.success('Comp-Off Updated', data.message || 'Comp-Off balance credited cleanly.');
      setCreditReason('');
      setExtraHoursInput('');
      await loadEmployeeCompOff();
      if (onUpdated) onUpdated();
    } catch (err: unknown) {
      studioToast.error('Credit Failed', err instanceof Error ? err.message : 'Error updating Comp-Off.');
    } finally {
      setSubmittingCredit(false);
    }
  };

  const handleDirectEncash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId) return;
    setProcessingEncash(true);
    try {
      const res = await fetch('/api/hr/comp-off/encash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'direct_encash',
          targetUserId: selectedUserId,
          days: Number(encashDays),
          payoutMonth,
          encashmentAmount: encashAmountInput ? Number(encashAmountInput) : undefined,
          reason: encashReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not process Comp-Off encashment.');
      }
      studioToast.success('Comp-Off Encashed', data.message || 'Encashment processed and logged.');
      setEncashReason('');
      await loadEmployeeCompOff();
      if (onUpdated) onUpdated();
    } catch (err: unknown) {
      studioToast.error('Encashment Failed', err instanceof Error ? err.message : 'Error encashing Comp-Off.');
    } finally {
      setProcessingEncash(false);
    }
  };

  const handleReviewPendingEncashment = async (
    entry: CompOffLedgerEntry,
    decision: 'approve' | 'reject'
  ) => {
    setReviewingEntryId(entry.id);
    try {
      const res = await fetch('/api/hr/comp-off/encash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: decision,
          entryId: entry.id,
          encashmentAmount: entry.encashment_amount ?? undefined,
          payoutMonth: entry.payout_month || getYyyyMmFromDateStr(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not review encashment request.');
      }
      studioToast.success(
        decision === 'approve' ? 'Encashment Approved' : 'Encashment Declined',
        data.message || 'Comp-Off ledger updated.'
      );
      await loadEmployeeCompOff();
      if (onUpdated) onUpdated();
    } catch (err: unknown) {
      studioToast.error('Action Failed', err instanceof Error ? err.message : 'Could not update request.');
    } finally {
      setReviewingEntryId(null);
    }
  };

  const selectedEmployee = staffNameById.get(selectedUserId);

  return (
    <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-[#053229] to-[#084539] text-[#E1D4C2] flex items-center justify-between border-b border-[#A78D78]/20">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-[#D4A017]/20 border border-[#D4A017]/40 text-[#F2C94C]">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base">Comp-Off (Earned Leave) &amp; Encashment Desk</h3>
              <p className="text-[11px] text-[#A78D78]">
                Grant 0.5d/1.0d Comp-Off (4h/8h Late Sitting Policy), review Monthly 2 balance &amp; process encashments
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-white/10 text-[#E1D4C2] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {/* Employee Selector */}
          <div>
            <label className="text-[10px] font-mono uppercase font-bold text-[#355E58] block mb-1">
              Select Employee
            </label>
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] outline-none focus:ring-1 focus:ring-[#72B0AB]"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.full_name} ({(emp.department || 'studio').replace(/_/g, ' ')})
                </option>
              ))}
            </select>
          </div>

          {/* 3-Metric Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-[#FAF8F5] p-3">
              <span className="text-[10px] font-mono uppercase font-bold text-[#355E58] block">
                Monthly Remaining (2/mo)
              </span>
              <div className="text-lg font-black text-[#053229] mt-0.5 tabular-nums">
                {loadingData ? '...' : `${balances?.monthlyRemaining ?? 2} / 2 d`}
              </div>
              <span className="text-[10px] text-slate-500">
                Used this month: {balances?.monthlyUsed ?? 0}d
              </span>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3">
              <span className="text-[10px] font-mono uppercase font-bold text-amber-800 block">
                Comp-Off (Earned Leave)
              </span>
              <div className="text-lg font-black text-amber-950 mt-0.5 tabular-nums">
                {loadingData ? '...' : `${balances?.compOffRemaining ?? 0} d Left`}
              </div>
              <span className="text-[10px] text-amber-800/80">
                Earned {balances?.compOffAllocated ?? 0}d • Used {balances?.compOffUsed ?? 0}d • Encashed{' '}
                {balances?.compOffEncashed ?? 0}d
              </span>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3">
              <span className="text-[10px] font-mono uppercase font-bold text-emerald-800 block">
                Annual Quota (24/yr)
              </span>
              <div className="text-lg font-black text-emerald-950 mt-0.5 tabular-nums">
                {loadingData ? '...' : `${balances?.annualRemaining ?? 24} d Left`}
              </div>
              <span className="text-[10px] text-emerald-800/80">
                {balances?.annualTaken ?? 0} / {balances?.annualAllocated ?? 24} utilized
              </span>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
            <button
              type="button"
              onClick={() => setActiveTab('credit')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'credit'
                  ? 'bg-[#053229] text-white'
                  : 'text-[#355E58] hover:bg-slate-100'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Credit / Adjust Comp-Off</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('encash')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'encash'
                  ? 'bg-[#053229] text-white'
                  : 'text-[#355E58] hover:bg-slate-100'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Encash Comp-Off</span>
              {allPendingEncashments.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-amber-500 text-white font-extrabold">
                  {allPendingEncashments.length}
                </span>
              )}
            </button>
          </div>

          {activeTab === 'credit' ? (
            <form onSubmit={handleGrantCompOff} className="space-y-3.5">
              <div className="rounded-xl bg-[#FAF8F5] border border-[#A78D78]/25 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#053229] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#72B0AB]" />
                    Quick Credit (Late Sitting Policy: 4h = 0.5d, 8h = 1.0d)
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {['0.5', '1', '1.5', '2', '-0.5'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setDeltaDays(preset)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border cursor-pointer transition-colors ${
                          deltaDays === preset
                            ? 'bg-[#053229] text-white border-[#053229]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-[#053229]'
                        }`}
                      >
                        {Number(preset) > 0 ? `+${preset}d` : `${preset}d`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#355E58] mb-1">
                      Extra Hours (Optional)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={extraHoursInput}
                      onChange={(e) => handleExtraHoursChange(e.target.value)}
                      placeholder="e.g. 4 or 8 hrs"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-mono font-bold outline-none focus:border-[#053229]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#355E58] mb-1">
                      Comp-Off Days (+/- 0.5 step)
                    </label>
                    <input
                      type="number"
                      step={0.5}
                      required
                      value={deltaDays}
                      onChange={(e) => setDeltaDays(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-mono font-bold outline-none focus:border-[#053229]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#355E58] mb-1">
                      Worked Date
                    </label>
                    <input
                      type="date"
                      value={workDate}
                      onChange={(e) => setWorkDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-mono font-bold outline-none focus:border-[#053229]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[#355E58] mb-1">
                  Reason / Site / Late-Sitting Reference
                </label>
                <input
                  type="text"
                  required
                  value={creditReason}
                  onChange={(e) => setCreditReason(e.target.value)}
                  placeholder="e.g. Croda Sunday site visit (8h) or Late sitting on GFC package..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#A78D78]/30 text-xs text-[#053229] outline-none focus:border-[#053229]"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submittingCredit}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#053229] hover:bg-[#084539] text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {submittingCredit ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-[#F2C94C]" />
                  )}
                  <span>
                    Save Comp-Off for {selectedEmployee?.full_name || 'Employee'}
                  </span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {allPendingEncashments.length > 0 && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-2.5">
                  <h4 className="text-xs font-extrabold text-amber-950 uppercase tracking-wide">
                    Pending Employee Encashment Requests ({allPendingEncashments.length})
                  </h4>
                  <div className="space-y-2">
                    {allPendingEncashments.map((entry) => {
                      const emp = staffNameById.get(entry.user_id);
                      const days = Math.abs(Number(entry.delta_days) || 0);
                      const isBusy = reviewingEntryId === entry.id;
                      return (
                        <div
                          key={entry.id}
                          className="bg-white rounded-xl border border-amber-200/80 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-bold text-slate-900">
                              {emp?.full_name || entry.granted_by_name || 'Employee'} •{' '}
                              <span className="text-amber-800">{days} Comp-Off Day(s)</span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Payout Month: {entry.payout_month || 'Current'}
                              {entry.encashment_amount
                                ? ` • Est. ₹${Number(entry.encashment_amount).toLocaleString('en-IN')}`
                                : ''}
                              {entry.reason ? ` • ${entry.reason}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleReviewPendingEncashment(entry, 'approve')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleReviewPendingEncashment(entry, 'reject')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3 h-3" /> Decline
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <form
                onSubmit={handleDirectEncash}
                className="rounded-2xl border border-slate-200 bg-[#FAF8F5] p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-extrabold text-[#053229]">
                    Direct Comp-Off Encashment (Per Basic Salary • HR/CEO/Payroll)
                  </h4>
                  {basicSalaryMonthly > 0 && (
                    <span className="text-[10px] font-mono text-emerald-700 font-bold">
                      Basic: ₹{basicSalaryMonthly.toLocaleString('en-IN')}/mo
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#355E58] mb-1">
                      Days to Encash (Max {balances?.compOffRemaining ?? 0}d)
                    </label>
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      max={Math.max(0.5, balances?.compOffRemaining ?? 0)}
                      required
                      value={encashDays}
                      onChange={(e) => handleEncashDaysChange(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-mono font-bold outline-none focus:border-[#053229]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#355E58] mb-1">
                      Payroll Month
                    </label>
                    <input
                      type="month"
                      value={payoutMonth}
                      onChange={(e) => setPayoutMonth(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-mono font-bold outline-none focus:border-[#053229]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#355E58] mb-1">
                      Encashment Amount (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={encashAmountInput}
                      onChange={(e) => setEncashAmountInput(e.target.value)}
                      placeholder="Auto on Basic or manual ₹"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-mono font-bold outline-none focus:border-[#053229]"
                    />
                  </div>
                </div>

                <input
                  type="text"
                  value={encashReason}
                  onChange={(e) => setEncashReason(e.target.value)}
                  placeholder="Optional payout remark (e.g. Included in Dec payroll)"
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs outline-none focus:border-[#053229]"
                />

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={processingEncash || (balances?.compOffRemaining ?? 0) < 0.5}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
                  >
                    {processingEncash ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wallet className="w-3.5 h-3.5" />
                    )}
                    <span>Process Encashment &amp; Notify Finance</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Selected Employee Comp-Off Ledger History */}
          <div className="border-t border-slate-200 pt-3">
            <h4 className="text-[11px] font-mono uppercase font-bold text-[#355E58] mb-2 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#72B0AB]" />
              Recent Comp-Off Ledger — {selectedEmployee?.full_name || 'Employee'}
            </h4>
            {userLedger.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">No Comp-Off credits or encashments logged yet.</p>
            ) : (
              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                {userLedger.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/70"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-800 flex items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${
                            entry.entry_type === 'ENCASHMENT'
                              ? 'bg-emerald-100 text-emerald-800'
                              : entry.delta_days > 0
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {entry.entry_type}
                        </span>
                        <span>
                          {entry.delta_days > 0 ? `+${entry.delta_days}d` : `${entry.delta_days}d`}
                        </span>
                        {entry.encashment_amount ? (
                          <span className="text-emerald-700 font-mono">
                            (₹{Number(entry.encashment_amount).toLocaleString('en-IN')})
                          </span>
                        ) : null}
                        <span className="text-[10px] text-slate-500">• {entry.status}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">{entry.reason}</p>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {entry.work_date || entry.payout_month || entry.created_at.slice(0, 10)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
