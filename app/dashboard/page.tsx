'use client';

import React, { useEffect, useState, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import {
  Table as TableIcon,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  Filter,
  RotateCcw,
  Search,
  X,
  Loader2,
  ChevronDown,
  Calculator,
  GripHorizontal,
  ArrowUpCircle,
  Compass,
  HardHat,
  Truck,
  Users2,
  LayoutDashboard,
  LogOut,
  ExternalLink
} from 'lucide-react';

interface PipelineProject {
  id: string;
  company_name: string;
  project_name: string;
  referred_by: string;
  probability: 'High' | 'Medium' | 'Low';
  priority: 'Critical' | 'Urgent' | 'Important' | 'Other';
  status: 'ENQ' | 'WIP' | 'REF' | 'Lead' | 'Completed' | 'Shelfed';
  typology: 'EPC' | 'Turn-key' | 'PMC' | 'Architectural' | 'Self-Re-Development';
  ticket_size: number;
  project_owner: string;
  team: string;
  team_value: number;
  sr_no?: string;
  created_at: string;
}

type SortField =
  | 'company_name'
  | 'project_name'
  | 'referred_by'
  | 'probability'
  | 'priority'
  | 'status'
  | 'typology'
  | 'ticket_size'
  | 'project_owner'
  | 'team_value';

interface ColumnDef {
  id: SortField;
  label: string;
  minWidth: string;
  align?: 'left' | 'center' | 'right';
}

const DEFAULT_COLUMNS: ColumnDef[] = [
  { id: 'company_name', label: 'Company Name', minWidth: '180px', align: 'left' },
  { id: 'project_name', label: 'Project', minWidth: '270px', align: 'left' },
  { id: 'referred_by', label: 'Referred by', minWidth: '160px', align: 'left' },
  { id: 'probability', label: 'Probability', minWidth: '130px', align: 'center' },
  { id: 'priority', label: 'Priority', minWidth: '130px', align: 'center' },
  { id: 'status', label: 'Status', minWidth: '120px', align: 'center' },
  { id: 'typology', label: 'Typology', minWidth: '150px', align: 'center' },
  { id: 'ticket_size', label: 'Ticket Size', minWidth: '140px', align: 'right' },
  { id: 'project_owner', label: 'Project Owner', minWidth: '130px', align: 'center' },
  { id: 'team_value', label: 'Team', minWidth: '170px', align: 'left' },
];

export default function CEODashboardMaster() {
  const router = useRouter();
  const { user, loading: authLoading, signOut } = useAuth();
  const supabase = createClient();

  const [pipelineData, setPipelineData] = useState<PipelineProject[]>([]);
  const [loading, setLoading] = useState(true);

  // Dynamic Left-side Archemist Studio OS Menu
  const [isStudioMenuOpen, setIsStudioMenuOpen] = useState(false);
  const studioMenuRef = useRef<HTMLDivElement | null>(null);

  // Column Reordering State
  const [columns, setColumns] = useState<ColumnDef[]>(DEFAULT_COLUMNS);
  const [draggedColIndex, setDraggedColIndex] = useState<number | null>(null);
  const [dragOverColIndex, setDragOverColIndex] = useState<number | null>(null);

  // Financial Privacy Controls
  const [isTicketSizeHidden, setIsTicketSizeHidden] = useState(false);
  const [isCashflowUnlocked, setIsCashflowUnlocked] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState(false);

  // Sorting
  const [sortColumn, setSortColumn] = useState<SortField>('company_name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  // Excel-Style Header Filter States
  const [activeHeaderMenu, setActiveHeaderMenu] = useState<string | null>(null);
  const [headerSearchTerm, setHeaderSearchTerm] = useState('');
  const [columnActiveFilters, setColumnActiveFilters] = useState<{ [key: string]: string[] }>({});
  const headerMenuRef = useRef<HTMLDivElement | null>(null);

  // Multi-Row & Multi-Cell Range Selection
  const [selectionAnchor, setSelectionAnchor] = useState<{ r: number; c: number } | null>(null);
  const [selectedCells, setSelectedCells] = useState<{ [key: string]: boolean }>({});
  const [selectedRowIndices, setSelectedRowIndices] = useState<number[]>([]);
  const [isMouseDown, setIsMouseDown] = useState(false);

  // Scroll-to-top Arrow
  const [showScrollTop, setShowScrollTop] = useState(false);

  // Add Commission Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addingProject, setAddingProject] = useState(false);
  const [newProjectForm, setNewProjectForm] = useState({
    company_name: 'Croda',
    project_name: '',
    referred_by: '',
    probability: 'High' as const,
    priority: 'Urgent' as const,
    status: 'Lead' as const,
    typology: 'Turn-key' as const,
    ticket_size: 1500000,
    project_owner: 'Sarang',
    team: '1 Arch, 1 Interior',
    team_value: 2,
    sr_no: '1c',
  });

  // Strict CEO Route Guard
  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        window.location.href = '/login';
        return;
      }
      const dept = (user.department || '').toLowerCase().trim();
      if (dept !== 'ceo') {
        studioToast.error('Access Restricted', 'Executive Cockpit is restricted to CEO.');
        router.replace(getDepartmentHome(dept));
      }
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (user && user.department === 'ceo') {
      fetchPipeline();
    }
  }, [user]);

  // Outside click listener for Left Brand Menu and Filter Popovers
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (studioMenuRef.current && !studioMenuRef.current.contains(event.target as Node)) {
        setIsStudioMenuOpen(false);
      }
      if (headerMenuRef.current && !headerMenuRef.current.contains(event.target as Node)) {
        setActiveHeaderMenu(null);
        setHeaderSearchTerm('');
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Scroll listener for subtle scroll-to-top arrow
  useEffect(() => {
    const handleScroll = () => {
      const scrollPosition = window.scrollY;
      const windowHeight = window.innerHeight;
      const docHeight = document.documentElement.scrollHeight;

      if (scrollPosition > 200 || scrollPosition + windowHeight >= docHeight - 50) {
        setShowScrollTop(true);
      } else {
        setShowScrollTop(false);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Global mouse up for range dragging
  useEffect(() => {
    const handleMouseUp = () => {
      setIsMouseDown(false);
    };
    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, []);

  async function fetchPipeline() {
    setLoading(true);
    const { data } = await supabase
      .from('ceo_pipeline_projects')
      .select('*')
      .order('created_at', { ascending: true });

    if (data) {
      const enriched = data.map((d: any) => ({
        ...d,
        company_name: d.company_name || (d.project_name?.includes('Croda') ? 'Croda' : d.project_name?.includes('MAN') ? 'MAN Group' : 'Direct Enterprise'),
      }));
      setPipelineData(enriched as PipelineProject[]);
    }
    setLoading(false);
  }

  const getUniqueValues = (field: keyof PipelineProject): string[] => {
    const raw = pipelineData.map((item) => String(item[field] ?? '')).filter(Boolean);
    return Array.from(new Set(raw));
  };

  // Dynamic Filtering & Sorting
  const filteredPipeline = useMemo(() => {
    return pipelineData.filter((item) => {
      for (const [colKey, selectedValues] of Object.entries(columnActiveFilters)) {
        if (selectedValues && selectedValues.length > 0) {
          const itemVal = String(item[colKey as keyof PipelineProject] ?? '');
          if (!selectedValues.includes(itemVal)) {
            return false;
          }
        }
      }
      return true;
    });
  }, [pipelineData, columnActiveFilters]);

  const sortedPipeline = useMemo(() => {
    return [...filteredPipeline].sort((a, b) => {
      let valA: string | number = a[sortColumn];
      let valB: string | number = b[sortColumn];

      if (sortColumn === 'ticket_size' || sortColumn === 'team_value') {
        valA = Number(valA) || 0;
        valB = Number(valB) || 0;
      } else {
        valA = String(valA || '').toLowerCase();
        valB = String(valB || '').toLowerCase();
      }

      if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
      if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredPipeline, sortColumn, sortDirection]);

  // Live Projects Count
  const liveProjectsCount = useMemo(() => {
    return filteredPipeline.filter((p) => p.status === 'WIP').length;
  }, [filteredPipeline]);

  // Multi-Row & Multi-Cell Range Selection Handlers
  const handleCellMouseDown = (r: number, c: number, e: React.MouseEvent) => {
    setIsMouseDown(true);
    setSelectionAnchor({ r, c });

    if (e.shiftKey && selectionAnchor) {
      const rMin = Math.min(selectionAnchor.r, r);
      const rMax = Math.max(selectionAnchor.r, r);
      const cMin = Math.min(selectionAnchor.c, c);
      const cMax = Math.max(selectionAnchor.c, c);

      const newMap: { [key: string]: boolean } = {};
      const newRows: number[] = [];
      for (let i = rMin; i <= rMax; i++) {
        newRows.push(i);
        for (let j = cMin; j <= cMax; j++) {
          newMap[`${i}-${j}`] = true;
        }
      }
      setSelectedCells(newMap);
      setSelectedRowIndices(Array.from(new Set(newRows)));
    } else if (e.ctrlKey || e.metaKey) {
      setSelectedCells((prev) => ({
        ...prev,
        [`${r}-${c}`]: !prev[`${r}-${c}`],
      }));
    } else {
      setSelectedCells({ [`${r}-${c}`]: true });
      setSelectedRowIndices([r]);
    }
  };

  const handleCellMouseEnter = (r: number, c: number) => {
    if (!isMouseDown || !selectionAnchor) return;

    const rMin = Math.min(selectionAnchor.r, r);
    const rMax = Math.max(selectionAnchor.r, r);
    const cMin = Math.min(selectionAnchor.c, c);
    const cMax = Math.max(selectionAnchor.c, c);

    const newMap: { [key: string]: boolean } = {};
    const newRows: number[] = [];
    for (let i = rMin; i <= rMax; i++) {
      newRows.push(i);
      for (let j = cMin; j <= cMax; j++) {
        newMap[`${i}-${j}`] = true;
      }
    }
    setSelectedCells(newMap);
    setSelectedRowIndices(Array.from(new Set(newRows)));
  };

  const selectRow = (rIdx: number, e: React.MouseEvent) => {
    if (e.shiftKey && selectedRowIndices.length > 0) {
      const lastSelected = selectedRowIndices[selectedRowIndices.length - 1];
      const rMin = Math.min(lastSelected, rIdx);
      const rMax = Math.max(lastSelected, rIdx);

      const newMap: { [key: string]: boolean } = {};
      const rowList: number[] = [];
      for (let r = rMin; r <= rMax; r++) {
        rowList.push(r);
        columns.forEach((_, cIdx) => {
          newMap[`${r}-${cIdx}`] = true;
        });
      }
      setSelectedCells(newMap);
      setSelectedRowIndices(rowList);
    } else if (e.ctrlKey || e.metaKey) {
      const isAlreadySelected = selectedRowIndices.includes(rIdx);
      const updatedRows = isAlreadySelected
        ? selectedRowIndices.filter((x) => x !== rIdx)
        : [...selectedRowIndices, rIdx];

      const newMap: { [key: string]: boolean } = { ...selectedCells };
      columns.forEach((_, cIdx) => {
        if (isAlreadySelected) {
          delete newMap[`${rIdx}-${cIdx}`];
        } else {
          newMap[`${rIdx}-${cIdx}`] = true;
        }
      });
      setSelectedCells(newMap);
      setSelectedRowIndices(updatedRows);
    } else {
      const newMap: { [key: string]: boolean } = {};
      columns.forEach((_, cIdx) => {
        newMap[`${rIdx}-${cIdx}`] = true;
      });
      setSelectedCells(newMap);
      setSelectedRowIndices([rIdx]);
    }
  };

  const selectedMetrics = useMemo(() => {
    const keys = Object.keys(selectedCells).filter((k) => selectedCells[k]);
    if (keys.length === 0) return null;

    let sum = 0;
    let numCount = 0;
    let minVal = Infinity;
    let maxVal = -Infinity;

    keys.forEach((k) => {
      const [rStr, cStr] = k.split('-');
      const r = parseInt(rStr, 10);
      const c = parseInt(cStr, 10);

      const row = sortedPipeline[r];
      const colDef = columns[c];
      if (row && colDef) {
        const val = row[colDef.id as keyof PipelineProject];
        if (typeof val === 'number') {
          sum += val;
          numCount++;
          if (val < minVal) minVal = val;
          if (val > maxVal) maxVal = val;
        }
      }
    });

    return {
      sum,
      average: numCount > 0 ? sum / numCount : 0,
      min: minVal === Infinity ? 0 : minVal,
      max: maxVal === -Infinity ? 0 : maxVal,
      numCount,
      totalCells: keys.length,
      rowCount: selectedRowIndices.length,
    };
  }, [selectedCells, sortedPipeline, columns, selectedRowIndices]);

  // Column Reorder (Drag & Drop)
  const handleColumnDrop = (targetColIdx: number) => {
    if (draggedColIndex === null || draggedColIndex === targetColIdx) {
      setDraggedColIndex(null);
      setDragOverColIndex(null);
      return;
    }

    const updated = [...columns];
    const [moved] = updated.splice(draggedColIndex, 1);
    updated.splice(targetColIdx, 0, moved);

    setColumns(updated);
    setDraggedColIndex(null);
    setDragOverColIndex(null);
    setSelectedCells({});
    studioToast.success('Column Reordered', `Moved "${moved.label}" to position ${targetColIdx + 1}`);
  };

  // Financial KPIs
  const filteredTotalTicketSize = useMemo(() => {
    return filteredPipeline.reduce((sum, p) => sum + (Number(p.ticket_size) || 0), 0);
  }, [filteredPipeline]);

  const filteredWipRevenue = useMemo(() => {
    return filteredPipeline
      .filter((p) => p.status === 'WIP')
      .reduce((sum, p) => sum + (Number(p.ticket_size) || 0), 0);
  }, [filteredPipeline]);

  const filteredLeadCashflow = useMemo(() => {
    return filteredPipeline
      .filter((p) => p.status === 'Lead')
      .reduce((sum, p) => {
        const factor = p.probability === 'High' ? 0.8 : p.probability === 'Medium' ? 0.4 : 0.1;
        return sum + (Number(p.ticket_size) || 0) * factor;
      }, 0);
  }, [filteredPipeline]);

  const filteredLeadGross = useMemo(() => {
    return filteredPipeline
      .filter((p) => p.status === 'Lead')
      .reduce((sum, p) => sum + (Number(p.ticket_size) || 0), 0);
  }, [filteredPipeline]);

  const hasAnyFilterActive = useMemo(() => {
    return Object.values(columnActiveFilters).some((arr) => arr && arr.length > 0);
  }, [columnActiveFilters]);

  const handleResetAllFilters = () => {
    setColumnActiveFilters({});
    setActiveHeaderMenu(null);
    setHeaderSearchTerm('');
    setSelectedCells({});
    setSelectedRowIndices([]);
    studioToast.info('Filters Reset', 'Displaying all studio master commissions.');
  };

  const toggleColumnValue = (colKey: string, val: string, allVals: string[]) => {
    setColumnActiveFilters((prev) => {
      const currentSelected = prev[colKey] ? [...prev[colKey]] : [...allVals];
      const exists = currentSelected.includes(val);
      let updated: string[];

      if (exists) {
        updated = currentSelected.filter((v) => v !== val);
      } else {
        updated = [...currentSelected, val];
      }

      if (updated.length === allVals.length) {
        const next = { ...prev };
        delete next[colKey];
        return next;
      }

      return { ...prev, [colKey]: updated };
    });
  };

  const handleSelectAllForColumn = (colKey: string) => {
    setColumnActiveFilters((prev) => {
      const next = { ...prev };
      delete next[colKey];
      return next;
    });
  };

  const handleClearAllForColumn = (colKey: string) => {
    setColumnActiveFilters((prev) => ({
      ...prev,
      [colKey]: ['__NONE__'],
    }));
  };

  const handleSortCommand = (field: SortField, dir: 'asc' | 'desc') => {
    setSortColumn(field);
    setSortDirection(dir);
    setActiveHeaderMenu(null);
  };

  // Inline Cell Update
  const handleInlineUpdate = async (id: string, field: keyof PipelineProject, value: any) => {
    setPipelineData((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );

    const { error } = await supabase
      .from('ceo_pipeline_projects')
      .update({ [field]: value, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (error) {
      studioToast.error('Update Failed', error.message);
      fetchPipeline();
    } else {
      studioToast.success('Saved', 'Cell updated successfully.');
    }
  };

  // Delete Row
  const handleDeleteRow = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete commission "${name}"?`)) return;

    setPipelineData((prev) => prev.filter((item) => item.id !== id));

    const { error } = await supabase.from('ceo_pipeline_projects').delete().eq('id', id);
    if (error) {
      studioToast.error('Delete Failed', error.message);
      fetchPipeline();
    } else {
      studioToast.success('Row Removed', `${name} deleted from matrix.`);
    }
  };

  // Add Commission Form Submit
  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingProject(true);

    try {
      const { error } = await supabase.from('ceo_pipeline_projects').insert([
        {
          company_name: newProjectForm.company_name.trim(),
          project_name: newProjectForm.project_name.trim(),
          referred_by: newProjectForm.referred_by.trim() || 'Direct Studio Lead',
          probability: newProjectForm.probability,
          priority: newProjectForm.priority,
          status: newProjectForm.status,
          typology: newProjectForm.typology,
          ticket_size: Number(newProjectForm.ticket_size),
          project_owner: newProjectForm.project_owner,
          team: newProjectForm.team,
          team_value: Number(newProjectForm.team_value),
          sr_no: newProjectForm.sr_no.trim() || '1a',
        },
      ]);

      if (error) throw error;

      studioToast.success('Commission Registered', 'New row created in master matrix.');
      setIsAddModalOpen(false);
      setNewProjectForm({
        company_name: 'Croda',
        project_name: '',
        referred_by: '',
        probability: 'High',
        priority: 'Urgent',
        status: 'Lead',
        typology: 'Turn-key',
        ticket_size: 1500000,
        project_owner: 'Sarang',
        team: '1 Arch, 1 Interior',
        team_value: 2,
        sr_no: '1c',
      });
      fetchPipeline();
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || 'Failed to add project';
      studioToast.error('Registration Failed', msg);
    } finally {
      setAddingProject(false);
    }
  };

  const verifyPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (enteredPin === '2026' || enteredPin === 'Archemist@123') {
      setIsCashflowUnlocked(true);
      setShowPinModal(false);
      setEnteredPin('');
      setPinError(false);
      studioToast.success('Access Granted', 'Executive cashflow metrics decrypted.');
    } else {
      setPinError(true);
    }
  };

  const formatINR = (val: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(val);
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Badges
  const getProbabilityBadge = (prob: string) => {
    switch (prob) {
      case 'High': return 'bg-[#0f6b43] text-white border-transparent';
      case 'Medium': return 'bg-[#1b72e8] text-white border-transparent';
      case 'Low': return 'bg-[#d93025] text-white border-transparent';
      default: return 'bg-zinc-100 text-zinc-700';
    }
  };

  const getPriorityBadge = (prio: string) => {
    switch (prio) {
      case 'Critical': return 'bg-[#a50e0e] text-white';
      case 'Urgent': return 'bg-[#fce8e6] text-[#c5221f] border border-[#ea4335]/30 font-bold';
      case 'Important': return 'bg-[#fef7e0] text-[#b06000] border border-[#f9ab00]/40 font-bold';
      default: return 'bg-zinc-100 text-zinc-700';
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'Lead': return 'bg-[#fef3d6] text-[#b06000] font-bold border border-[#f9ab00]/40';
      case 'WIP': return 'bg-[#e6f4ea] text-[#137333] font-bold border border-[#34a853]/40';
      case 'ENQ': return 'bg-[#f3e8fd] text-[#7627bb] font-bold border border-[#9334e6]/30';
      case 'REF': return 'bg-[#e0f2fe] text-[#0369a1] font-bold border border-[#0284c7]/30';
      case 'Completed': return 'bg-[#053229] text-[#E1D4C2] font-bold';
      case 'Shelfed': return 'bg-zinc-200 text-zinc-600';
      default: return 'bg-zinc-100 text-zinc-700';
    }
  };

  const getTypologyBadge = (typ: string) => {
    switch (typ) {
      case 'Turn-key': return 'bg-[#880e4f] text-white font-bold';
      case 'EPC': return 'bg-[#c2410c] text-white font-bold';
      case 'PMC': return 'bg-[#1e3a8a] text-white font-bold';
      case 'Architectural': return 'bg-[#053229] text-[#E1D4C2] font-bold';
      case 'Self-Re-Development': return 'bg-[#581c87] text-white font-bold';
      default: return 'bg-zinc-800 text-white';
    }
  };

  const getOwnerBadge = (owner: string) => {
    switch (owner) {
      case 'Sarang': return 'bg-[#78350f] text-white font-bold';
      case 'Jayesh': return 'bg-[#1d4ed8] text-white font-bold';
      default: return 'bg-[#053229] text-[#E1D4C2] font-bold';
    }
  };

  const renderHeaderFilter = (colDef: ColumnDef, cIdx: number) => {
    const isSorted = sortColumn === colDef.id;
    const hasFilter = Boolean(columnActiveFilters[colDef.id]);
    const isOpen = activeHeaderMenu === colDef.id;

    const allValues = getUniqueValues(colDef.id as keyof PipelineProject);
    const currentlySelected = columnActiveFilters[colDef.id] ?? allValues;

    const visibleOptions = allValues.filter((v) =>
      v.toLowerCase().includes(headerSearchTerm.toLowerCase())
    );

    return (
      <div className="relative inline-block text-left w-full">
        <div
          draggable
          onDragStart={() => setDraggedColIndex(cIdx)}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOverColIndex(cIdx);
          }}
          onDrop={() => handleColumnDrop(cIdx)}
          onClick={(e) => {
            e.stopPropagation();
            if (isOpen) {
              setActiveHeaderMenu(null);
            } else {
              setActiveHeaderMenu(colDef.id);
              setHeaderSearchTerm('');
            }
          }}
          className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md cursor-grab active:cursor-grabbing select-none transition-all ${
            dragOverColIndex === cIdx ? 'bg-[#72B0AB]/40 border-l-2 border-[#053229]' : ''
          } ${
            hasFilter
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'hover:bg-[#FCEBA2] text-[#053229]'
          }`}
          title="Drag column to reorder • Click to Filter & Sort"
        >
          <div className="flex items-center gap-1.5 truncate">
            <GripHorizontal className="w-3 h-3 text-zinc-400 group-hover:text-[#053229] shrink-0" />
            <span className="font-black text-xs truncate">{colDef.label}</span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {hasFilter ? (
              <Filter className="w-3.5 h-3.5 text-[#72B0AB] fill-[#72B0AB]" />
            ) : isSorted ? (
              sortDirection === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-[#053229]" /> : <ArrowDown className="w-3.5 h-3.5 text-[#053229]" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 opacity-60" />
            )}
          </div>
        </div>

        {isOpen && (
          <div
            ref={headerMenuRef}
            onClick={(e) => e.stopPropagation()}
            className="absolute left-0 mt-2 w-80 max-w-[92vw] max-h-[82vh] overflow-y-auto bg-white border border-[#A78D78]/30 rounded-2xl shadow-2xl z-[70] p-4 space-y-3.5 text-xs text-zinc-900 normal-case font-normal select-none"
            style={{ minWidth: '300px' }}
          >
            <div className="space-y-1.5 pb-2.5 border-b border-[#A78D78]/15">
              <span className="text-[10px] uppercase font-mono font-bold tracking-wider text-[#355E58] block">
                Sort Sequence
              </span>
              <button
                type="button"
                onClick={() => handleSortCommand(colDef.id, 'asc')}
                className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between text-xs font-semibold transition-all cursor-pointer ${
                  isSorted && sortDirection === 'asc'
                    ? 'bg-[#053229] text-[#E1D4C2]'
                    : 'hover:bg-zinc-100 text-zinc-800'
                }`}
              >
                <span>Top to Down (A → Z / Min → Max)</span>
                <ArrowUp className="w-3.5 h-3.5 shrink-0 text-[#72B0AB]" />
              </button>

              <button
                type="button"
                onClick={() => handleSortCommand(colDef.id, 'desc')}
                className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between text-xs font-semibold transition-all cursor-pointer ${
                  isSorted && sortDirection === 'desc'
                    ? 'bg-[#053229] text-[#E1D4C2]'
                    : 'hover:bg-zinc-100 text-zinc-800'
                }`}
              >
                <span>Down to Top (Z → A / Max → Min)</span>
                <ArrowDown className="w-3.5 h-3.5 shrink-0 text-[#72B0AB]" />
              </button>
            </div>

            {allValues.length > 0 && (
              <div className="space-y-2 pt-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] uppercase font-mono font-bold tracking-wider text-[#355E58]">
                    Filter Values ({allValues.length})
                  </span>
                  <div className="flex items-center gap-2 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => handleSelectAllForColumn(colDef.id)}
                      className="text-[#053229] hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    <span className="text-zinc-300">•</span>
                    <button
                      type="button"
                      onClick={() => handleClearAllForColumn(colDef.id)}
                      className="text-red-600 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search values..."
                    value={headerSearchTerm}
                    onChange={(e) => setHeaderSearchTerm(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-[#053229]"
                  />
                </div>

                <div className="max-h-48 overflow-y-auto overscroll-contain space-y-1 border border-zinc-200 rounded-xl p-2 bg-zinc-50/70 shadow-inner">
                  {visibleOptions.length === 0 ? (
                    <div className="text-xs text-zinc-400 p-2 text-center">No matches found</div>
                  ) : (
                    visibleOptions.map((optVal) => {
                      const isChecked = currentlySelected.includes(optVal);

                      return (
                        <label
                          key={optVal}
                          className="flex items-center gap-2.5 px-2 py-1.5 hover:bg-white rounded-lg cursor-pointer text-xs font-medium text-zinc-800 transition-colors"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleColumnValue(colDef.id, optVal, allValues)}
                            className="w-3.5 h-3.5 rounded text-[#053229] focus:ring-0 cursor-pointer"
                          />
                          <span className="truncate">{optVal}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-zinc-100 flex items-center justify-between text-xs">
              {hasFilter ? (
                <button
                  type="button"
                  onClick={() => handleSelectAllForColumn(colDef.id)}
                  className="text-red-600 font-bold hover:underline cursor-pointer text-[11px]"
                >
                  Reset Filter
                </button>
              ) : (
                <span className="text-[11px] text-zinc-400 font-mono">Live Filter</span>
              )}
              <button
                type="button"
                onClick={() => setActiveHeaderMenu(null)}
                className="ml-auto px-4 py-1.5 bg-[#053229] text-[#E1D4C2] rounded-xl font-bold hover:bg-[#355E58] transition-all cursor-pointer text-xs"
              >
                Apply
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderCellContent = (row: PipelineProject, colId: SortField, rIdx: number) => {
    switch (colId) {
      case 'company_name':
        return (
          <input
            type="text"
            defaultValue={row.company_name}
            onBlur={(e) => {
              if (e.target.value !== row.company_name) {
                handleInlineUpdate(row.id, 'company_name', e.target.value);
              }
            }}
            className="w-full bg-transparent font-bold text-[#053229] focus:outline-none focus:bg-amber-50/50 rounded px-1.5 py-0.5 border border-transparent hover:border-zinc-200"
          />
        );

      case 'project_name':
        return (
          <input
            type="text"
            defaultValue={row.project_name}
            onBlur={(e) => {
              if (e.target.value !== row.project_name) {
                handleInlineUpdate(row.id, 'project_name', e.target.value);
              }
            }}
            className="w-full bg-transparent font-semibold text-[#053229] focus:outline-none focus:bg-amber-50/50 rounded px-1.5 py-0.5 border border-transparent hover:border-zinc-200"
          />
        );

      case 'referred_by':
        return (
          <input
            type="text"
            defaultValue={row.referred_by}
            onBlur={(e) => {
              if (e.target.value !== row.referred_by) {
                handleInlineUpdate(row.id, 'referred_by', e.target.value);
              }
            }}
            className="w-full bg-transparent text-[#355E58] focus:outline-none focus:bg-amber-50/50 rounded px-1.5 py-0.5 border border-transparent hover:border-zinc-200"
          />
        );

      case 'probability':
        return (
          <select
            value={row.probability}
            onChange={(e) => handleInlineUpdate(row.id, 'probability', e.target.value)}
            className={`px-3 py-1 rounded-full text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs border ${getProbabilityBadge(
              row.probability
            )}`}
          >
            <option value="High" className="bg-white text-zinc-900">High</option>
            <option value="Medium" className="bg-white text-zinc-900">Medium</option>
            <option value="Low" className="bg-white text-zinc-900">Low</option>
          </select>
        );

      case 'priority':
        return (
          <select
            value={row.priority}
            onChange={(e) => handleInlineUpdate(row.id, 'priority', e.target.value)}
            className={`px-3 py-1 rounded-md text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs ${getPriorityBadge(
              row.priority
            )}`}
          >
            <option value="Critical" className="bg-white text-zinc-900">Critical</option>
            <option value="Urgent" className="bg-white text-zinc-900">Urgent</option>
            <option value="Important" className="bg-white text-zinc-900">Important</option>
            <option value="Other" className="bg-white text-zinc-900">Other</option>
          </select>
        );

      case 'status':
        return (
          <select
            value={row.status}
            onChange={(e) => handleInlineUpdate(row.id, 'status', e.target.value)}
            className={`px-3 py-1 rounded-md text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs ${getStatusBadge(
              row.status
            )}`}
          >
            <option value="Lead" className="bg-white text-zinc-900">LEAD</option>
            <option value="WIP" className="bg-white text-zinc-900">WIP</option>
            <option value="ENQ" className="bg-white text-zinc-900">ENQ</option>
            <option value="REF" className="bg-white text-zinc-900">REF</option>
            <option value="Completed" className="bg-white text-zinc-900">Completed</option>
            <option value="Shelfed" className="bg-white text-zinc-900">Shelfed</option>
          </select>
        );

      case 'typology':
        return (
          <select
            value={row.typology}
            onChange={(e) => handleInlineUpdate(row.id, 'typology', e.target.value)}
            className={`px-3 py-1 rounded-md text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs ${getTypologyBadge(
              row.typology
            )}`}
          >
            <option value="Turn-key" className="bg-white text-zinc-900">Turnkey</option>
            <option value="EPC" className="bg-white text-zinc-900">EPC</option>
            <option value="PMC" className="bg-white text-zinc-900">PMC</option>
            <option value="Architectural" className="bg-white text-zinc-900">Architectural</option>
            <option value="Self-Re-Development" className="bg-white text-zinc-900">Self-Re-Dev</option>
          </select>
        );

      case 'ticket_size':
        return isTicketSizeHidden ? (
          <span className="text-zinc-400 select-none">••••••••</span>
        ) : (
          <input
            type="number"
            defaultValue={row.ticket_size}
            onBlur={(e) => {
              const num = Number(e.target.value);
              if (num !== row.ticket_size) {
                handleInlineUpdate(row.id, 'ticket_size', num);
              }
            }}
            className="w-full text-right bg-transparent focus:outline-none focus:bg-amber-50/50 rounded px-1.5 py-0.5 border border-transparent hover:border-zinc-200"
          />
        );

      case 'project_owner':
        return (
          <select
            value={row.project_owner}
            onChange={(e) => handleInlineUpdate(row.id, 'project_owner', e.target.value)}
            className={`px-3 py-1 rounded-md text-[11px] font-black appearance-none text-center cursor-pointer shadow-2xs ${getOwnerBadge(
              row.project_owner
            )}`}
          >
            <option value="Sarang" className="bg-white text-zinc-900">Sarang</option>
            <option value="Jayesh" className="bg-white text-zinc-900">Jayesh</option>
            <option value="Anagh" className="bg-white text-zinc-900">Anagh</option>
          </select>
        );

      case 'team_value':
        return (
          <div className="flex items-center gap-1.5">
            <span className="w-5 h-5 rounded-full bg-zinc-100 border border-zinc-200 font-mono text-[10px] font-bold flex items-center justify-center text-zinc-700">
              {row.team_value}
            </span>
            <input
              type="text"
              defaultValue={row.team}
              onBlur={(e) => {
                if (e.target.value !== row.team) {
                  handleInlineUpdate(row.id, 'team', e.target.value);
                }
              }}
              className="w-full bg-transparent text-[11px] text-zinc-600 focus:outline-none focus:bg-amber-50/50 rounded px-1 py-0.5 border border-transparent hover:border-zinc-200 truncate"
            />
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1E293B] p-4 md:p-6 space-y-4 font-sans selection:bg-[#A78D78] selection:text-white select-none">
      
      {/* Top Banner with Dynamic Left-Hand "Archemist Studio OS" Dropdown Trigger */}
      <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 md:p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 relative">
        
        {/* Dynamic Left Brand Menu */}
        <div className="flex items-center gap-3.5" ref={studioMenuRef}>
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsStudioMenuOpen(!isStudioMenuOpen)}
              className="p-2.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer border border-[#A78D78]/30 group"
              title="Click to open Studio Operations Menu"
            >
              <div className="w-6 h-6 rounded-lg bg-[#72B0AB] flex items-center justify-center text-[#053229] font-black text-xs shadow-xs">
                A
              </div>
              <div className="text-left hidden sm:block">
                <span className="font-extrabold text-xs tracking-wider uppercase block text-[#E1D4C2] leading-none">
                  Archemist
                </span>
                <span className="text-[8px] font-mono tracking-widest uppercase text-[#BCDDDC]">
                  Studio OS
                </span>
              </div>
              <ChevronDown className={`w-3.5 h-3.5 text-[#72B0AB] transition-transform duration-200 ${isStudioMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {/* Dynamic Dropdown Drawer Menu */}
            {isStudioMenuOpen && (
              <div className="absolute left-0 top-full mt-2 w-72 bg-[#053229] border border-[#A78D78]/40 rounded-2xl shadow-2xl z-[80] p-3 text-[#E1D4C2] space-y-2 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="px-3 py-2 border-b border-[#A78D78]/20 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-extrabold text-[#E1D4C2]">Anagh Kulkarni</div>
                    <div className="text-[10px] font-mono uppercase text-[#BCDDDC]">Executive CEO Cockpit</div>
                  </div>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                </div>

                <div className="space-y-1">
                  <span className="text-[9px] uppercase font-mono tracking-wider text-[#BCDDDC] px-2 block pt-1">
                    Department Hubs
                  </span>
                  
                  <Link
                    href="/dashboard"
                    onClick={() => setIsStudioMenuOpen(false)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 flex items-center gap-2.5 transition-all"
                  >
                    <LayoutDashboard className="w-4 h-4 text-[#72B0AB]" />
                    <span>Executive Cockpit</span>
                  </Link>

                  <Link
                    href="/architecture"
                    onClick={() => setIsStudioMenuOpen(false)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[#355E58]/50 text-[#E1D4C2]/80 hover:text-[#E1D4C2] flex items-center gap-2.5 transition-all"
                  >
                    <Compass className="w-4 h-4 text-[#A78D78]" />
                    <span>Architecture Hub</span>
                  </Link>

                  <Link
                    href="/site"
                    onClick={() => setIsStudioMenuOpen(false)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[#355E58]/50 text-[#E1D4C2]/80 hover:text-[#E1D4C2] flex items-center gap-2.5 transition-all"
                  >
                    <HardHat className="w-4 h-4 text-[#B89D47]" />
                    <span>Civil & Site Operations</span>
                  </Link>

                  <Link
                    href="/procurement"
                    onClick={() => setIsStudioMenuOpen(false)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[#355E58]/50 text-[#E1D4C2]/80 hover:text-[#E1D4C2] flex items-center gap-2.5 transition-all"
                  >
                    <Truck className="w-4 h-4 text-[#72B0AB]" />
                    <span>Procurement & Trades</span>
                  </Link>

                  <Link
                    href="/hr"
                    onClick={() => setIsStudioMenuOpen(false)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[#355E58]/50 text-[#E1D4C2]/80 hover:text-[#E1D4C2] flex items-center gap-2.5 transition-all"
                  >
                    <Users2 className="w-4 h-4 text-[#FE9179]" />
                    <span>People & HR Governance</span>
                  </Link>
                </div>

                <div className="pt-2 border-t border-[#A78D78]/20 flex items-center justify-between px-1">
                  <span className="text-[10px] font-mono text-[#A78D78]">v2.4 Studio OS</span>
                  <button
                    type="button"
                    onClick={() => signOut()}
                    className="px-3 py-1 rounded-xl text-xs font-bold text-[#FE9179] hover:bg-[#355E58]/50 flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider bg-[#053229] text-[#E1D4C2] px-2 py-0.5 rounded">
                CEO Central
              </span>
              <span className="text-xs text-[#355E58] font-mono">Archemist Studio OS</span>
            </div>
            <h1 className="text-lg md:text-xl font-black tracking-tight text-[#053229] mt-0.5">
              Master Project Pipeline & Calculation Canvas
            </h1>
          </div>
        </div>

        {/* Global Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {hasAnyFilterActive && (
            <button
              onClick={handleResetAllFilters}
              className="px-3 py-1.5 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs font-bold hover:bg-red-100 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset All Filters</span>
            </button>
          )}

          <button
            onClick={() => setIsTicketSizeHidden(!isTicketSizeHidden)}
            className="px-3 py-1.5 bg-white border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] hover:bg-[#FAF8F5] transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
            title="Toggle ticket size confidentiality"
          >
            {isTicketSizeHidden ? (
              <>
                <Eye className="w-3.5 h-3.5 text-[#72B0AB]" />
                <span>Show Ticket Size</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5 text-[#A78D78]" />
                <span>Hide Ticket Size</span>
              </>
            )}
          </button>

          <button
            onClick={() => setIsAddModalOpen(true)}
            className="px-3.5 py-1.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#72B0AB]" />
            <span>Add Commission</span>
          </button>
        </div>
      </div>

      {/* 
        COMPACT RECTANGLE STRIP:
        1st: Total Number of Projects
        2nd: Lead Cashflow (This Month)
        3rd: Monthly Project Revenue (WIP)
      */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        
        {/* 1st: Total Number of Projects */}
        <div className="bg-white border border-[#A78D78]/25 rounded-xl p-3.5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                Active Project Pipeline
              </span>
              <span className="px-2 py-0.2 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono">
                {liveProjectsCount} Live in WIP
              </span>
            </div>
            <div className="text-xl md:text-2xl font-black text-[#053229] mt-1">
              {filteredPipeline.length}{' '}
              <span className="text-xs font-semibold text-[#355E58]">Total Projects Tracked</span>
            </div>
          </div>
          <div className="pt-1.5 border-t border-[#A78D78]/15 mt-2 flex items-center justify-between text-[10px] font-mono">
            <span className="text-[#355E58] font-bold">Execution Status:</span>
            <span className="font-extrabold text-[#053229]">
              {liveProjectsCount} WIP • {filteredPipeline.filter(p => p.status === 'Lead').length} Leads
            </span>
          </div>
        </div>

        {/* 2nd: Lead Cashflow (This Month) */}
        <div className="bg-white border border-[#A78D78]/25 rounded-xl p-3.5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                Lead Cashflow 
              </span>
              {isCashflowUnlocked ? (
                <button
                  onClick={() => setIsCashflowUnlocked(false)}
                  className="inline-flex items-center gap-1 text-[9px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200 hover:bg-amber-100 cursor-pointer"
                >
                  <Unlock className="w-2.5 h-2.5" /> Lock
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-[9px] font-bold text-red-700 bg-red-50 px-1.5 py-0.2 rounded border border-red-200">
                  <Lock className="w-2.5 h-2.5" />
                </span>
              )}
            </div>

            <div className="mt-1">
              {isCashflowUnlocked ? (
                <div className="text-xl md:text-2xl font-black text-emerald-800">
                  {formatINR(filteredLeadCashflow)}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xl font-mono text-[#A78D78] tracking-widest font-black">
                    ••••••••••••
                  </span>
                  <button
                    onClick={() => setShowPinModal(true)}
                    className="px-2 py-0.5 bg-[#053229] text-[#E1D4C2] rounded text-[11px] font-bold hover:bg-[#355E58] transition-all cursor-pointer"
                  >
                    Enter PIN
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="pt-1.5 border-t border-[#A78D78]/15 mt-2 flex items-center justify-between text-[10px] font-mono">
            <span className="text-[#355E58] font-bold">Gross Filtered Leads:</span>
            <span className="font-extrabold text-[#053229]">
              {isCashflowUnlocked ? formatINR(filteredLeadGross) : '••••••••'}
            </span>
          </div>
        </div>

        {/* 3rd: Monthly Project Revenue (WIP) */}
        <div className="bg-white border border-[#A78D78]/25 rounded-xl p-3.5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                Monthly Project Revenue 
              </span>
              <span className="px-2 py-0.2 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono">
               
              </span>
            </div>
            <div className="text-xl md:text-2xl font-black text-[#053229] mt-1">
              {isTicketSizeHidden ? '••••••••' : formatINR(filteredWipRevenue)}
            </div>
          </div>
          <div className="pt-1.5 border-t border-[#A78D78]/15 mt-2 flex items-center justify-between text-[10px] font-mono">
            <span className="text-[#355E58] font-bold">Filtered Column Sum:</span>
            <span className="font-extrabold text-[#053229]">
              {isTicketSizeHidden ? '••••••••' : formatINR(filteredTotalTicketSize)}
            </span>
          </div>
        </div>

      </div>

      {/* SPREADSHEET CANVAS */}
      <div className="bg-white border border-[#A78D78]/25 rounded-2xl shadow-xs overflow-hidden relative">
        {loading ? (
          <div className="py-24 flex items-center justify-center text-xs font-mono font-bold text-[#355E58]">
            <Loader2 className="w-5 h-5 animate-spin mr-2 text-[#72B0AB]" />
            Synchronizing Master Commission Sheet...
          </div>
        ) : (
          <div className="overflow-x-auto min-h-[580px] max-h-[75vh] pb-44">
            <table className="w-full text-left text-xs border-collapse">
              {/* Sticky Locked Header Row */}
              <thead className="sticky top-0 z-30 shadow-xs">
                <tr className="bg-[#FFF8D6] border-b-2 border-[#EAD267] text-[#053229] font-mono uppercase text-[11px] tracking-wider select-none">
                  {/* Sticky Row Number Index Column */}
                  <th className="py-2.5 px-3 text-center w-12 border-r border-[#EAD267] text-zinc-500 font-mono sticky left-0 bg-[#FFF8D6] z-40">
                    #
                  </th>

                  {/* Drag-and-Drop Reorderable Columns */}
                  {columns.map((colDef, cIdx) => (
                    <th
                      key={colDef.id}
                      style={{ minWidth: colDef.minWidth }}
                      className={`py-2 px-2 whitespace-nowrap ${
                        colDef.align === 'center'
                          ? 'text-center'
                          : colDef.align === 'right'
                          ? 'text-right'
                          : 'text-left'
                      }`}
                    >
                      {renderHeaderFilter(colDef, cIdx)}
                    </th>
                  ))}

                  <th className="py-2.5 px-2 text-right text-zinc-500 whitespace-nowrap min-w-[40px]"></th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#A78D78]/20 bg-white">
                {sortedPipeline.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length + 2} className="py-16 text-center text-xs text-[#355E58]">
                      No commissions match your active filter criteria.{' '}
                      <button
                        onClick={handleResetAllFilters}
                        className="font-bold underline text-[#053229] ml-1 cursor-pointer"
                      >
                        Reset All Filters
                      </button>
                    </td>
                  </tr>
                ) : (
                  sortedPipeline.map((row, rIdx) => {
                    const isRowSelected = selectedRowIndices.includes(rIdx);

                    return (
                      <tr
                        key={row.id}
                        className={`transition-colors group text-zinc-800 ${
                          isRowSelected ? 'bg-[#72B0AB]/15' : 'hover:bg-[#FAF8F5]'
                        }`}
                      >
                        {/* Numbered Row Index: Click selects row, Shift/Ctrl selects multiple rows */}
                        <td
                          onClick={(e) => selectRow(rIdx, e)}
                          className={`py-2 px-2 text-center border-r border-[#A78D78]/15 font-mono text-[11px] font-bold select-none cursor-pointer sticky left-0 z-20 ${
                            isRowSelected
                              ? 'bg-[#053229] text-[#E1D4C2]'
                              : 'bg-[#FAF8F5]/80 text-[#355E58] hover:bg-[#E1D4C2]/50'
                          }`}
                          title="Click to select row • Shift-Click to select multiple rows"
                        >
                          {rIdx + 1}
                        </td>

                        {/* Dynamic Rendered Columns with Multi-Cell Drag Selection */}
                        {columns.map((colDef, cIdx) => {
                          const isSelected = selectedCells[`${rIdx}-${cIdx}`];

                          return (
                            <td
                              key={colDef.id}
                              onMouseDown={(e) => handleCellMouseDown(rIdx, cIdx, e)}
                              onMouseEnter={() => handleCellMouseEnter(rIdx, cIdx)}
                              className={`py-2 px-3 transition-all ${
                                isSelected
                                  ? 'bg-[#72B0AB]/20 ring-1 ring-inset ring-[#053229]'
                                  : ''
                              } ${
                                colDef.align === 'center'
                                  ? 'text-center'
                                  : colDef.align === 'right'
                                  ? 'text-right'
                                  : 'text-left'
                              }`}
                            >
                              {renderCellContent(row, colDef.id, rIdx)}
                            </td>
                          );
                        })}

                        {/* Delete Row Action */}
                        <td className="py-2 px-2 text-right">
                          <button
                            onClick={() => handleDeleteRow(row.id, row.project_name)}
                            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-50 text-red-600 transition-all cursor-pointer"
                            title="Delete Commission (CEO Only)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>

              {/* Summary Pinned Footer Row */}
              {sortedPipeline.length > 0 && (
                <tfoot>
                  <tr className="bg-[#FAF8F5] border-t-2 border-[#A78D78]/30 font-mono text-xs font-black text-[#053229]">
                    <td className="py-3 px-2 text-center text-zinc-400 border-r border-[#A78D78]/20 sticky left-0 bg-[#FAF8F5]">
                      ∑
                    </td>
                    <td colSpan={columns.length - 2} className="py-3 px-3 uppercase text-[11px] text-[#355E58]">
                      Total Filtered Summary ({sortedPipeline.length} Projects Tracked)
                    </td>
                    <td className="py-3 px-3 text-right">
                      {isTicketSizeHidden ? '••••••••' : formatINR(filteredTotalTicketSize)}
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}

        {/* Dynamic Calculation Strip */}
        {selectedMetrics && (
          <div className="bg-[#053229] text-[#E1D4C2] px-4 py-2 border-t border-[#A78D78]/30 flex flex-wrap items-center justify-between gap-3 text-xs font-mono shadow-inner select-none">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#72B0AB]" />
              <span className="font-bold text-[#BCDDDC]">
                Selection ({selectedMetrics.rowCount} Rows Selected, {selectedMetrics.totalCells} Cells):
              </span>
            </div>

            <div className="flex items-center gap-4 text-[11px]">
              {selectedMetrics.numCount > 0 && (
                <>
                  <div>
                    <span className="text-[#A78D78] uppercase text-[10px] mr-1">Sum:</span>
                    <strong className="text-white text-xs">
                      {isTicketSizeHidden ? '••••••••' : formatINR(selectedMetrics.sum)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#A78D78] uppercase text-[10px] mr-1">Average:</span>
                    <strong className="text-white">
                      {isTicketSizeHidden ? '••••••••' : formatINR(selectedMetrics.average)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#A78D78] uppercase text-[10px] mr-1">Min:</span>
                    <strong className="text-[#BCDDDC]">
                      {isTicketSizeHidden ? '••••••••' : formatINR(selectedMetrics.min)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#A78D78] uppercase text-[10px] mr-1">Max:</span>
                    <strong className="text-[#BCDDDC]">
                      {isTicketSizeHidden ? '••••••••' : formatINR(selectedMetrics.max)}
                    </strong>
                  </div>
                </>
              )}
              <div>
                <span className="text-[#A78D78] uppercase text-[10px] mr-1">Count:</span>
                <strong className="text-[#72B0AB]">{selectedMetrics.totalCells}</strong>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Subtle Scroll to Top Button */}
      {showScrollTop && (
        <button
          onClick={scrollToTop}
          className="fixed bottom-6 right-6 z-50 p-2.5 bg-[#053229]/80 hover:bg-[#053229] text-[#E1D4C2] rounded-full shadow-lg backdrop-blur-xs transition-all hover:scale-105 cursor-pointer border border-[#A78D78]/30"
          title="Scroll to top"
        >
          <ArrowUpCircle className="w-6 h-6 text-[#72B0AB]" />
        </button>
      )}

      {/* Add Commission Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase text-[#355E58]">
                  Commission Registrar
                </span>
                <h3 className="font-bold text-[#053229] text-base">
                  Add New Commission to Master Matrix
                </h3>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-[#355E58] hover:text-[#053229]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddProject} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Company Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Croda / MAN Group"
                    value={newProjectForm.company_name}
                    onChange={(e) =>
                      setNewProjectForm({ ...newProjectForm, company_name: e.target.value })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Project Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. EWB TABLES 1st floor"
                    value={newProjectForm.project_name}
                    onChange={(e) =>
                      setNewProjectForm({ ...newProjectForm, project_name: e.target.value })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Referred By
                  </label>
                  <input
                    type="text"
                    placeholder="Croda Facilities / Direct Client"
                    value={newProjectForm.referred_by}
                    onChange={(e) =>
                      setNewProjectForm({ ...newProjectForm, referred_by: e.target.value })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Reference Sr. No.
                  </label>
                  <input
                    type="text"
                    placeholder="1c, 1b, LD 05"
                    value={newProjectForm.sr_no}
                    onChange={(e) =>
                      setNewProjectForm({ ...newProjectForm, sr_no: e.target.value })
                    }
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Probability
                  </label>
                  <select
                    value={newProjectForm.probability}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        probability: e.target.value as any,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Priority
                  </label>
                  <select
                    value={newProjectForm.priority}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        priority: e.target.value as any,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="Critical">Critical</option>
                    <option value="Urgent">Urgent</option>
                    <option value="Important">Important</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Status
                  </label>
                  <select
                    value={newProjectForm.status}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        status: e.target.value as any,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="Lead">Lead</option>
                    <option value="WIP">WIP</option>
                    <option value="ENQ">ENQ</option>
                    <option value="REF">REF</option>
                    <option value="Completed">Completed</option>
                    <option value="Shelfed">Shelfed</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Typology
                  </label>
                  <select
                    value={newProjectForm.typology}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        typology: e.target.value as any,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="Turn-key">Turnkey</option>
                    <option value="EPC">EPC</option>
                    <option value="PMC">PMC</option>
                    <option value="Architectural">Architectural</option>
                    <option value="Self-Re-Development">Self-Re-Development</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Ticket Size (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={newProjectForm.ticket_size}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        ticket_size: Number(e.target.value),
                      })
                    }
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Project Owner
                  </label>
                  <select
                    value={newProjectForm.project_owner}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        project_owner: e.target.value,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="Sarang">Sarang</option>
                    <option value="Jayesh">Jayesh</option>
                    <option value="Anagh">Anagh</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Team Headcount
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={newProjectForm.team_value}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        team_value: Number(e.target.value),
                      })
                    }
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Team Composition
                  </label>
                  <input
                    type="text"
                    placeholder="2 Arch, 1 Civil"
                    value={newProjectForm.team}
                    onChange={(e) =>
                      setNewProjectForm({
                        ...newProjectForm,
                        team: e.target.value,
                      })
                    }
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingProject}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {addingProject && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Commit to Matrix</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CEO PIN UNLOCK MODAL */}
      {showPinModal && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#053229]" />
                <h3 className="font-bold text-[#053229] text-sm">Executive Security Check</h3>
              </div>
              <button onClick={() => setShowPinModal(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-[#355E58]">
              Enter CEO Security PIN (`2026`) or master password to reveal monthly lead cashflow:
            </p>

            <form onSubmit={verifyPin} className="space-y-3">
              <input
                type="password"
                autoFocus
                placeholder="Enter PIN (e.g. 2026)"
                value={enteredPin}
                onChange={(e) => {
                  setEnteredPin(e.target.value);
                  setPinError(false);
                }}
                className={`w-full px-3 py-2 font-mono text-center tracking-widest text-base border rounded-xl focus:outline-none ${
                  pinError
                    ? 'border-red-500 bg-red-50 text-red-900'
                    : 'border-[#A78D78]/30 text-[#053229]'
                }`}
              />

              {pinError && (
                <div className="text-[11px] font-bold text-red-600 text-center">
                  Invalid PIN. Please try again.
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPinModal(false)}
                  className="px-3 py-1.5 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold cursor-pointer"
                >
                  Authenticate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}