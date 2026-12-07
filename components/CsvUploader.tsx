'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  X,
  Database,
  RefreshCw,
  Sparkles,
  Download,
  Layers,
  ArrowRight,
  Info,
} from 'lucide-react';
import { parseCsvForTarget, TargetModule, CsvParseResult } from '@/lib/csvParser';
import { studioToast } from '@/lib/toast';

export interface CsvUploaderProps {
  isOpen: boolean;
  onClose: () => void;
  defaultTarget?: TargetModule;
  onImportComplete?: (result: any) => void;
}

const TARGET_MODULES: { id: TargetModule; label: string; desc: string; icon: string }[] = [
  {
    id: 'ceo_pipeline_projects',
    label: 'Projects Matrix',
    desc: 'Commissions, typologies, pipeline stages & owners',
    icon: '📊',
  },
  {
    id: 'user_profiles',
    label: 'Staff Directory',
    desc: 'Employee master data, designations & base salaries',
    icon: '👥',
  },
  {
    id: 'attendance_records',
    label: 'Attendance & Shifts',
    desc: 'Daily check-in/out records & late count adjustments',
    icon: '⏱️',
  },
  {
    id: 'payroll_records',
    label: 'Payroll Ledgers',
    desc: 'Monthly calculated payouts, OT bonuses & deductions',
    icon: '💰',
  },
];

export default function CsvUploader({
  isOpen,
  onClose,
  defaultTarget = 'ceo_pipeline_projects',
  onImportComplete,
}: CsvUploaderProps) {
  const [target, setTarget] = useState<TargetModule>(defaultTarget);
  const [file, setFile] = useState<File | null>(null);
  const [csvRawText, setCsvRawText] = useState<string>('');
  const [parseResult, setParseResult] = useState<CsvParseResult | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [importMode, setImportMode] = useState<'upsert' | 'insert_only'>('upsert');
  const [importStats, setImportStats] = useState<{
    total?: number;
    inserted?: number;
    updated?: number;
    message?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync default target if changed
  useEffect(() => {
    if (defaultTarget) setTarget(defaultTarget);
  }, [defaultTarget]);

  // Re-parse if target module changes and text is loaded
  useEffect(() => {
    if (csvRawText) {
      try {
        const result = parseCsvForTarget(csvRawText, target);
        setParseResult(result);
      } catch (err: any) {
        studioToast.error('Parse Error', err.message);
      }
    }
  }, [target, csvRawText]);

  if (!isOpen) return null;

  const handleFileProcess = (selectedFile: File) => {
    if (!selectedFile.name.toLowerCase().endsWith('.csv') && !selectedFile.type.includes('csv') && !selectedFile.name.toLowerCase().endsWith('.txt')) {
      studioToast.error('Invalid File Type', 'Please upload a valid .csv file.');
      return;
    }

    setIsParsing(true);
    setFile(selectedFile);
    setImportStats(null);

    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      setCsvRawText(text);
      try {
        const result = parseCsvForTarget(text, target);
        setParseResult(result);
        studioToast.success(
          'CSV Processed',
          `Parsed ${result.totalRows} records across ${result.recognizedFields.length} mapped fields.`
        );
      } catch (err: any) {
        studioToast.error('CSV Parsing Error', err.message);
      } finally {
        setIsParsing(false);
      }
    };
    reader.onerror = () => {
      setIsParsing(false);
      studioToast.error('Read Failed', 'Could not read file from disk.');
    };
    reader.readAsText(selectedFile);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileProcess(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  // 1-Click Load Studio Master Pipeline (Croda, Waterfront, etc.)
  const handleLoadStudioMasterData = async () => {
    try {
      setIsParsing(true);
      setImportStats(null);
      setTarget('ceo_pipeline_projects');

      const res = await fetch('/api/admin/csv-import');
      if (!res.ok) throw new Error('Master pipeline data not available.');

      const text = await res.text();
      setCsvRawText(text);
      setFile(new File([text], 'studio_master_pipeline.csv', { type: 'text/csv' }));

      const result = parseCsvForTarget(text, 'ceo_pipeline_projects');
      setParseResult(result);
      studioToast.success(
        'Studio Master Loaded',
        `Loaded ${result.totalRows} studio projects with full financial metadata.`
      );
    } catch (err: any) {
      studioToast.error('Failed to load master dataset', err.message);
    } finally {
      setIsParsing(false);
    }
  };

  const handleExecuteImport = async () => {
    if (!parseResult || parseResult.allRows.length === 0) {
      studioToast.error('No Data', 'Please select a CSV with data rows before synchronizing.');
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await fetch('/api/admin/csv-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target,
          rows: parseResult.allRows,
          mode: importMode,
          importedBy: 'Admin/HR Executive',
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Server rejected CSV synchronization payload.');
      }

      setImportStats({
        total: data.total,
        inserted: data.inserted,
        updated: data.updated,
        message: data.message,
      });

      studioToast.success('Sync Complete', data.message || `Synchronized ${data.total} records.`);

      if (onImportComplete) {
        onImportComplete(data);
      }
    } catch (err: any) {
      studioToast.error('Import Failed', err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setCsvRawText('');
    setParseResult(null);
    setImportStats(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-[#FAF8F5] dark:bg-[#0E1E1B] w-full max-w-4xl rounded-2xl border border-[#A78D78]/30 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-[#A78D78]/20 bg-[#F2EDE4]/60 dark:bg-[#071613] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#053229] dark:bg-[#72B0AB]/20 flex items-center justify-center text-[#FAF8F5] dark:text-[#72B0AB] shadow-sm">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-2">
                CSV Ingestion &amp; Data Sync Engine
                <span className="text-[10px] font-mono uppercase bg-[#72B0AB]/20 text-[#053229] dark:text-[#BCDDDC] px-2 py-0.5 rounded-full border border-[#72B0AB]/30">
                  v2.0 RFC 4180
                </span>
              </h2>
              <p className="text-xs text-[#355E58] dark:text-[#BCDDDC]/80">
                Bulk ingest spreadsheet rosters, commissions, attendance, or payroll ledgers directly into Supabase.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#355E58] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Target Module Picker */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-[#053229] dark:text-[#E1D4C2] mb-2 block">
              1. Select Target Destination
            </label>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {TARGET_MODULES.map((m) => {
                const isSelected = target === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setTarget(m.id);
                      setImportStats(null);
                    }}
                    className={`p-3 rounded-xl border text-left transition-all relative flex flex-col justify-between ${
                      isSelected
                        ? 'border-[#053229] dark:border-[#72B0AB] bg-white dark:bg-[#162724] shadow-md ring-1 ring-[#053229] dark:ring-[#72B0AB]'
                        : 'border-[#A78D78]/20 bg-white/60 dark:bg-white/5 hover:border-[#72B0AB]/50'
                    }`}
                  >
                    <div>
                      <span className="text-xl mb-1 block">{m.icon}</span>
                      <h3 className="text-xs font-bold text-[#053229] dark:text-[#E1D4C2]">{m.label}</h3>
                      <p className="text-[10px] text-[#355E58] dark:text-[#BCDDDC]/70 line-clamp-2 mt-0.5">
                        {m.desc}
                      </p>
                    </div>
                    {isSelected && (
                      <span className="mt-2 text-[9px] font-bold text-[#053229] dark:text-[#72B0AB] flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Active Target
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Studio Template / Preset */}
          {target === 'ceo_pipeline_projects' && (
            <div className="p-3.5 rounded-xl bg-gradient-to-r from-[#053229]/10 via-[#72B0AB]/10 to-transparent border border-[#72B0AB]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-[#053229] dark:text-[#72B0AB] shrink-0" />
                <div>
                  <span className="text-xs font-bold text-[#053229] dark:text-[#E1D4C2]">
                    Studio Master Pipeline Dataset Available
                  </span>
                  <p className="text-[11px] text-[#355E58] dark:text-[#BCDDDC]">
                    Contains all 78+ ongoing studio projects (Croda, Waterfront, Shelly Sharma, Goodrich, etc.)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLoadStudioMasterData}
                disabled={isParsing || isSubmitting}
                className="px-3 py-1.5 rounded-lg bg-[#053229] dark:bg-[#72B0AB] text-[#FAF8F5] dark:text-[#053229] text-xs font-bold hover:opacity-90 transition-opacity shrink-0 flex items-center justify-center gap-1.5 shadow-sm"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isParsing ? 'animate-spin' : ''}`} />
                Load Master Dataset
              </button>
            </div>
          )}

          {/* Dropzone & File Picker */}
          {!file ? (
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-[#053229] dark:text-[#E1D4C2] mb-2 block">
                2. Upload Spreadsheet File (.csv)
              </label>
              <div
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-3 ${
                  isDragging
                    ? 'border-[#053229] dark:border-[#72B0AB] bg-[#72B0AB]/10 scale-[0.99]'
                    : 'border-[#A78D78]/40 hover:border-[#053229] dark:hover:border-[#72B0AB] bg-white/40 dark:bg-black/10'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleFileProcess(e.target.files[0]);
                    }
                  }}
                />
                <div className="w-14 h-14 rounded-2xl bg-[#053229]/5 dark:bg-[#72B0AB]/10 text-[#053229] dark:text-[#72B0AB] flex items-center justify-center">
                  <Upload className="w-7 h-7" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#053229] dark:text-[#E1D4C2]">
                    Click to browse or drag and drop your CSV file here
                  </p>
                  <p className="text-xs text-[#355E58] dark:text-[#BCDDDC]/70 mt-1">
                    Supports Microsoft Excel, Google Sheets, or Apple Numbers CSV exports.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            /* File Loaded & Status Card */
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-white dark:bg-[#162724] border border-[#A78D78]/20 flex items-center justify-between shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#053229]/10 text-[#053229] dark:text-[#72B0AB] flex items-center justify-center">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-[#053229] dark:text-[#E1D4C2]">{file.name}</h4>
                    <p className="text-xs text-[#355E58] dark:text-[#BCDDDC]/70 font-mono">
                      {(file.size / 1024).toFixed(1)} KB • {parseResult ? `${parseResult.totalRows} records parsed` : 'Parsing...'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={isSubmitting}
                    className="px-3 py-1.5 rounded-lg border border-[#A78D78]/30 text-xs font-medium text-[#355E58] dark:text-[#BCDDDC] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    Change File
                  </button>
                </div>
              </div>

              {/* Field Mapping Summary */}
              {parseResult && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#053229] dark:text-[#E1D4C2] flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-[#72B0AB]" />
                      Mapped Fields ({parseResult.recognizedFields.length})
                    </span>
                    <span className="text-[11px] text-[#355E58] dark:text-[#BCDDDC]/70 font-mono">
                      Target: <span className="font-bold underline">{target}</span>
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {parseResult.recognizedFields.map((field) => (
                      <span
                        key={field}
                        className="px-2 py-0.5 rounded-md bg-[#053229]/10 dark:bg-[#72B0AB]/20 text-[#053229] dark:text-[#BCDDDC] text-[10px] font-mono border border-[#053229]/15 dark:border-[#72B0AB]/30"
                      >
                        ✓ {field}
                      </span>
                    ))}
                    {parseResult.unrecognizedHeaders.length > 0 && (
                      <span
                        className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-800 dark:text-amber-200 text-[10px] font-mono border border-amber-500/20"
                        title={parseResult.unrecognizedHeaders.join(', ')}
                      >
                        +{parseResult.unrecognizedHeaders.length} unmapped columns ignored
                      </span>
                    )}
                  </div>

                  {/* 5-Row Preview Table */}
                  <div className="border border-[#A78D78]/25 rounded-xl overflow-hidden bg-white dark:bg-[#12221F]">
                    <div className="px-4 py-2 bg-[#F2EDE4]/60 dark:bg-[#071613] border-b border-[#A78D78]/20 flex items-center justify-between">
                      <span className="text-xs font-bold text-[#053229] dark:text-[#E1D4C2]">
                        Preview (First 5 Rows)
                      </span>
                      <span className="text-[10px] text-[#355E58] dark:text-[#BCDDDC]/70 font-mono">
                        Showing 5 of {parseResult.totalRows}
                      </span>
                    </div>

                    <div className="overflow-x-auto max-h-56">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#FAF8F5] dark:bg-[#162724] border-b border-[#A78D78]/15 sticky top-0 text-[11px] font-mono text-[#355E58] dark:text-[#BCDDDC]">
                          <tr>
                            <th className="p-2.5">#</th>
                            {target === 'ceo_pipeline_projects' && (
                              <>
                                <th className="p-2.5">Sr. No</th>
                                <th className="p-2.5">Project Name</th>
                                <th className="p-2.5">Client / Company</th>
                                <th className="p-2.5">Owner</th>
                                <th className="p-2.5">Priority</th>
                                <th className="p-2.5">Status</th>
                                <th className="p-2.5">Typology</th>
                              </>
                            )}
                            {target === 'user_profiles' && (
                              <>
                                <th className="p-2.5">Emp ID</th>
                                <th className="p-2.5">Full Name</th>
                                <th className="p-2.5">Email</th>
                                <th className="p-2.5">Department</th>
                                <th className="p-2.5">Designation</th>
                              </>
                            )}
                            {target === 'attendance_records' && (
                              <>
                                <th className="p-2.5">Date</th>
                                <th className="p-2.5">Employee / Email</th>
                                <th className="p-2.5">Status</th>
                                <th className="p-2.5">Check In</th>
                                <th className="p-2.5">Check Out</th>
                              </>
                            )}
                            {target === 'payroll_records' && (
                              <>
                                <th className="p-2.5">Cycle</th>
                                <th className="p-2.5">Employee / Email</th>
                                <th className="p-2.5">Base Salary</th>
                                <th className="p-2.5">Days</th>
                                <th className="p-2.5">Net Payout</th>
                              </>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#A78D78]/10 text-xs">
                          {parseResult.previewRows.map((row, idx) => (
                            <tr key={idx} className="hover:bg-black/5 dark:hover:bg-white/5">
                              <td className="p-2.5 font-mono text-[10px] text-[#A78D78]">{idx + 1}</td>
                              {target === 'ceo_pipeline_projects' && (
                                <>
                                  <td className="p-2.5 font-mono font-bold text-[#053229] dark:text-[#E1D4C2]">{row.sr_no}</td>
                                  <td className="p-2.5 font-medium text-[#053229] dark:text-white max-w-xs truncate" title={row.project_name}>
                                    {row.project_name}
                                  </td>
                                  <td className="p-2.5 text-[#355E58] dark:text-[#BCDDDC]">{row.company_name}</td>
                                  <td className="p-2.5 text-[#355E58] dark:text-[#BCDDDC]">{row.project_owner}</td>
                                  <td className="p-2.5">
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#72B0AB]/20 text-[#053229] dark:text-[#BCDDDC]">
                                      {row.priority}
                                    </span>
                                  </td>
                                  <td className="p-2.5">
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#A78D78]/20 text-[#053229] dark:text-[#E1D4C2]">
                                      {row.status}
                                    </span>
                                  </td>
                                  <td className="p-2.5 text-[#355E58] dark:text-[#BCDDDC]">{row.typology}</td>
                                </>
                              )}
                              {target === 'user_profiles' && (
                                <>
                                  <td className="p-2.5 font-mono font-bold text-[#053229] dark:text-[#E1D4C2]">{row.employee_id}</td>
                                  <td className="p-2.5 font-medium text-[#053229] dark:text-white">{row.full_name}</td>
                                  <td className="p-2.5 font-mono text-[11px] text-[#355E58] dark:text-[#BCDDDC]">{row.email}</td>
                                  <td className="p-2.5 uppercase text-[10px]">{row.department}</td>
                                  <td className="p-2.5 text-[#355E58] dark:text-[#BCDDDC]">{row.designation}</td>
                                </>
                              )}
                              {target === 'attendance_records' && (
                                <>
                                  <td className="p-2.5 font-mono">{row.work_date}</td>
                                  <td className="p-2.5 font-medium">{row.email || row.full_name}</td>
                                  <td className="p-2.5 uppercase font-bold text-[10px]">{row.status}</td>
                                  <td className="p-2.5 font-mono">{row.clock_in}</td>
                                  <td className="p-2.5 font-mono">{row.clock_out}</td>
                                </>
                              )}
                              {target === 'payroll_records' && (
                                <>
                                  <td className="p-2.5 font-mono">{row.month}</td>
                                  <td className="p-2.5 font-medium">{row.email || row.full_name}</td>
                                  <td className="p-2.5 font-mono">₹{row.base_salary?.toLocaleString('en-IN')}</td>
                                  <td className="p-2.5 font-mono">{row.present_days}</td>
                                  <td className="p-2.5 font-mono font-bold text-emerald-600">₹{row.net_payable?.toLocaleString('en-IN')}</td>
                                </>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* Import Result Stats */}
              {importStats && (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <h5 className="font-bold text-sm">Synchronization Successful</h5>
                    <p className="text-xs mt-0.5">{importStats.message}</p>
                    <div className="flex gap-4 mt-2 text-xs font-mono">
                      <span>Total: <strong>{importStats.total}</strong></span>
                      <span>Inserted: <strong>{importStats.inserted}</strong></span>
                      <span>Updated: <strong>{importStats.updated}</strong></span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer Controls */}
        <div className="px-6 py-4 border-t border-[#A78D78]/20 bg-[#F2EDE4]/60 dark:bg-[#071613] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <span className="text-xs text-[#355E58] dark:text-[#BCDDDC] flex items-center gap-1">
              <Info className="w-3.5 h-3.5 text-[#72B0AB]" />
              Mode:
            </span>
            <div className="flex items-center gap-2 text-xs">
              <label className="flex items-center gap-1.5 cursor-pointer text-[#053229] dark:text-[#E1D4C2]">
                <input
                  type="radio"
                  name="importMode"
                  checked={importMode === 'upsert'}
                  onChange={() => setImportMode('upsert')}
                  className="accent-[#053229]"
                />
                Upsert (Update &amp; Add)
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-[#053229] dark:text-[#E1D4C2]">
                <input
                  type="radio"
                  name="importMode"
                  checked={importMode === 'insert_only'}
                  onChange={() => setImportMode('insert_only')}
                  className="accent-[#053229]"
                />
                Insert Missing Only
              </label>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#A78D78]/30 text-xs font-semibold text-[#053229] dark:text-[#E1D4C2] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleExecuteImport}
              disabled={!parseResult || parseResult.totalRows === 0 || isSubmitting}
              className="px-5 py-2 rounded-xl bg-[#053229] hover:bg-[#074337] dark:bg-[#72B0AB] dark:hover:bg-[#5da09b] text-[#FAF8F5] dark:text-[#053229] text-xs font-bold shadow-md hover:shadow transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Synchronizing Database...
                </>
              ) : (
                <>
                  <Database className="w-3.5 h-3.5" />
                  Synchronize &amp; Ingest ({parseResult?.totalRows || 0} Rows)
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
