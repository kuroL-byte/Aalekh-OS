'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabaseClient';
import { useAuth, getDepartmentHome } from '@/context/AuthContext';
import { studioToast } from '@/lib/toast';
import {
  Truck,
  Building2,
  FileCheck2,
  Clock,
  Plus,
  X,
  Loader2,
  Phone,
  Mail,
  Receipt,
  Layers,
  CheckCircle2,
  AlertCircle,
  Briefcase,
  ChevronRight,
  FolderGit2,
  UserCheck,
  Trash2,
  StickyNote,
  ListTodo,
  CalendarDays,
  Calculator
} from 'lucide-react';
import ProjectNotesModal from '@/components/ProjectNotesModal';
import DailyTasksModal from '@/components/DailyTasksModal';
import EmployeePersonalCalendar from '@/components/EmployeePersonalCalendar';
import BoqRevisionWorkspace from '@/components/site/BoqRevisionWorkspace';
import { dispatchCeoUpdate } from '@/lib/ceoNotifications';
import {
  crossReferenceWithCeoMatrix,
  filterProjectsForUser,
  isExecutiveRole,
} from '@/lib/projectAccess';

interface Project {
  id: string;
  project_code: string;
  project_name: string;
  name?: string;
  company_name?: string;
  status?: string;
}

interface Contractor {
  id: string;
  company_name: string;
  contact_person: string;
  phone: string;
  email: string;
  trade_specialization: string;
  pan_or_gstin?: string;
  rating: number;
}

interface Delivery {
  id: string;
  project_id: string;
  challan_number: string;
  supplier_name: string;
  material_description: string;
  quantity_received: number;
  unit: string;
  received_at: string;
  vehicle_number?: string;
  received_by?: string;
  project?: { project_code: string; project_name: string };
}

interface MaterialSpec {
  id: string;
  project_id: string;
  trade_category: string;
  material_name: string;
  brand_approved: string;
  finish_specification: string;
  status: string;
  project?: { project_code: string; project_name: string };
}

interface ProjectVendorItem {
  id: string;
  project_id: string;
  project_code?: string;
  project_name?: string;
  name: string;
  category: string;
  work: string;
  contact: string;
  email?: string;
}

export default function ProcurementMaster() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<'deliveries' | 'contractors' | 'specs' | 'vendors' | 'attendance' | 'boq'>(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tab') === 'boq') {
      return 'boq';
    }
    return 'deliveries';
  });

  useEffect(() => {
    const handleOpenBoq = () => setActiveTab('boq');
    window.addEventListener('archemist_open_procurement_boq', handleOpenBoq);
    return () => window.removeEventListener('archemist_open_procurement_boq', handleOpenBoq);
  }, []);
  const [projects, setProjects] = useState<Project[]>([]);
  const [contractors, setContractors] = useState<Contractor[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [specs, setSpecs] = useState<MaterialSpec[]>([]);
  const [projectVendors, setProjectVendors] = useState<ProjectVendorItem[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [isDailyTasksOpen, setIsDailyTasksOpen] = useState(false);

  // Delivery Modal
  const [isDeliveryModalOpen, setIsDeliveryModalOpen] = useState(false);
  const [deliverySaving, setDeliverySaving] = useState(false);
  const [deliveryForm, setDeliveryForm] = useState({
    project_id: '',
    challan_number: '',
    supplier_name: '',
    material_description: '',
    quantity_received: 10,
    unit: 'bags',
    vehicle_number: '',
  });

  // Contractor Modal
  const [isContractorModalOpen, setIsContractorModalOpen] = useState(false);
  const [contractorSaving, setContractorSaving] = useState(false);
  const [contractorForm, setContractorForm] = useState({
    company_name: '',
    contact_person: '',
    phone: '',
    email: '',
    trade_specialization: 'Civil & RCC',
    pan_or_gstin: '',
  });

  // Add Vendor Modal
  const [isAddVendorModalOpen, setIsAddVendorModalOpen] = useState(false);
  const [vendorSaving, setVendorSaving] = useState(false);
  const [vendorSourceMode, setVendorSourceMode] = useState<'contractor' | 'new'>('new');
  const [selectedContractorId, setSelectedContractorId] = useState('');
  const [vendorForm, setVendorForm] = useState({
    name: '',
    category: 'Vendor',
    work: '',
    contact: '',
    email: '',
    project_id: '',
    target_project_ids: [] as string[],
  });

  // Cross-departmental Project Notes Modal
  const [notesModalOpen, setNotesModalOpen] = useState(false);
  const [selectedNotesProject, setSelectedNotesProject] = useState<Project | null>(null);

  const handleOpenNotes = (proj: Project) => {
    setSelectedNotesProject(proj);
    setNotesModalOpen(true);
  };

  // Strict Department Route Guard: Only CEO and Procurement are permitted
  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        window.location.href = '/login';
        return;
      }
      const dept = (user.department || '').toLowerCase().trim();
      const canEnter =
        dept === 'procurement' ||
        isExecutiveRole(
          user.department,
          user.role_title,
          user.designation,
          user.email,
          user.full_name
        );
      if (!canEnter) {
        studioToast.error('Access Restricted', 'Procurement hub is restricted to Procurement & Executive leadership.');
        router.replace(getDepartmentHome(dept));
      }
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    const dept = (user?.department || '').toLowerCase().trim();
    const canLoad =
      user &&
      (dept === 'procurement' ||
        isExecutiveRole(
          user.department,
          user.role_title,
          user.designation,
          user.email,
          user.full_name
        ));
    if (canLoad) {
      loadProcurementData();

      const ch = supabase
        .channel('procurement-ceo-sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'ceo_pipeline_projects' }, () => {
          loadProcurementData();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
          loadProcurementData();
        })
        .subscribe();

      return () => {
        supabase.removeChannel(ch);
      };
    }
  }, [user]);

  async function loadProcurementData() {
    setLoading(true);
    const isExec = isExecutiveRole(
      user?.department,
      user?.role_title,
      user?.designation,
      user?.email,
      user?.full_name
    );

    const [projectsRes, pipelineRes, extDetailsRes, contractorsRes, deliveriesRes, specsRes, vendorsApiRes] = await Promise.all([
      supabase
        .from('projects')
        .select('id, project_code, project_name, name, company_name, client_name, status, project_owner, project_manager_id, site_lead_id')
        .order('name', { ascending: true }),
      supabase
        .from('ceo_pipeline_projects')
        .select('id, project_name, company_name, sr_no, status, typology, project_owner, team'),
      fetch('/api/project-details')
        .then((r) => r.json())
        .catch(() => ({ allDetails: {} })),
      supabase.from('contractors').select('*').order('created_at', { ascending: false }),
      supabase
        .from('site_deliveries')
        .select('*, project:projects(project_code, project_name)')
        .order('created_at', { ascending: false }),
      supabase
        .from('material_specifications')
        .select('*, project:projects(project_code, project_name)')
        .order('material_name', { ascending: true }),
      fetch('/api/procurement/vendors').then((r) => r.json()).catch(() => null),
    ]);

    const crossReferenced = crossReferenceWithCeoMatrix(
      projectsRes.data || [],
      pipelineRes.data || []
    ) as Project[];

    const allowedProjects = filterProjectsForUser(
      crossReferenced,
      user,
      pipelineRes.data || [],
      extDetailsRes?.allDetails || {}
    );

    const projectMap: Record<string, Project> = {};
    setProjects(allowedProjects);
    allowedProjects.forEach((p) => {
      projectMap[p.id] = p;
    });

    const allowedIds = new Set(allowedProjects.map((p) => p.id));
    const urlProjectId =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('project') || ''
        : '';

    if (allowedProjects.length > 0) {
      if (urlProjectId && allowedIds.has(urlProjectId)) {
        setSelectedProjectId(urlProjectId);
      } else if (selectedProjectId !== 'all' && !allowedIds.has(selectedProjectId)) {
        setSelectedProjectId('all');
      }
      const preferredId =
        urlProjectId && allowedIds.has(urlProjectId) ? urlProjectId : allowedProjects[0].id;
      if (!deliveryForm.project_id) {
        setDeliveryForm((prev) => ({ ...prev, project_id: preferredId }));
      }
      if (!vendorForm.project_id) {
        setVendorForm((prev) => ({ ...prev, project_id: preferredId }));
      }
    }

    if (contractorsRes.data) {
      const normalizedContractors = (contractorsRes.data as Array<Record<string, unknown>>)
        .map((c) => ({
          id: String(c.id || ''),
          company_name: String(c.company_name || c.name || 'Vendor'),
          contact_person: String(c.contact_person || c.contact_name || ''),
          phone: String(c.phone || ''),
          email: String(c.email || ''),
          trade_specialization: String(c.trade_specialization || c.trade || c.category || 'General'),
          pan_or_gstin: c.pan_or_gstin ? String(c.pan_or_gstin) : undefined,
          rating: Number(c.rating || 5),
        }))
        .sort((a, b) => a.company_name.localeCompare(b.company_name));
      setContractors(normalizedContractors);
    }
    if (deliveriesRes.data) {
      const rawDel = (deliveriesRes.data as Array<Record<string, unknown>>).map((d) => ({
        id: String(d.id || ''),
        project_id: String(d.project_id || ''),
        challan_number: String(d.challan_number || ''),
        supplier_name: String(d.supplier_name || ''),
        material_description: String(d.material_description || ''),
        quantity_received: Number(d.quantity_received || 0),
        unit: String(d.unit || ''),
        received_at: String(d.received_at || d.created_at || new Date().toISOString()),
        vehicle_number: d.vehicle_number ? String(d.vehicle_number) : undefined,
        received_by: d.received_by ? String(d.received_by) : undefined,
        project: d.project as Delivery['project'],
      }));
      setDeliveries(isExec ? rawDel : rawDel.filter((d) => allowedIds.has(d.project_id)));
    }
    if (specsRes.data) {
      const rawSpecs = (specsRes.data as Array<Record<string, unknown>>).map((s) => ({
        id: String(s.id || ''),
        project_id: String(s.project_id || ''),
        trade_category: String(s.trade_category || s.category || 'General'),
        material_name: String(s.material_name || ''),
        brand_approved: String(s.brand_approved || ''),
        finish_specification: String(s.finish_specification || ''),
        status: String(s.status || 'pending'),
        project: s.project as MaterialSpec['project'],
      }));
      setSpecs(isExec ? rawSpecs : rawSpecs.filter((s) => allowedIds.has(s.project_id)));
    }

    if (vendorsApiRes?.success && Array.isArray(vendorsApiRes.allVendors) && vendorsApiRes.allVendors.length > 0) {
      const mapped: ProjectVendorItem[] = vendorsApiRes.allVendors
        .filter((v: any) => isExec || allowedIds.has(v.project_id))
        .map((v: any) => ({
          ...v,
          project_code: v.project_code || projectMap[v.project_id]?.project_code || 'PRJ',
          project_name: v.project_name || projectMap[v.project_id]?.project_name || 'Commission',
        }));
      setProjectVendors(mapped);
    } else if (deliveriesRes.data) {
      // Fallback mapping if project_vendors is empty
      const generatedVendors: ProjectVendorItem[] = deliveriesRes.data
        .filter((d: any) => isExec || allowedIds.has(d.project_id))
        .map((d: any, idx: number) => ({
        id: d.id || String(idx),
        project_id: d.project_id,
        project_code: d.project?.project_code || projectMap[d.project_id]?.project_code || 'PRJ',
        project_name: d.project?.project_name || projectMap[d.project_id]?.project_name || 'Commission',
        name: d.supplier_name || 'Vendor',
        category: 'Supplier',
        work: d.material_description || 'Material Logistics',
        contact: d.vehicle_number ? `Transport: ${d.vehicle_number}` : 'On File',
      }));
      setProjectVendors(generatedVendors);
    }

    setLoading(false);
  }

  // --- SUBMIT DELIVERY ---
  const handleDeliverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetProjId = deliveryForm.project_id || projects[0]?.id;
    if (!targetProjId) return;

    setDeliverySaving(true);
    try {
      const { error } = await supabase.from('site_deliveries').insert({
        project_id: targetProjId,
        challan_number: deliveryForm.challan_number.trim(),
        supplier_name: deliveryForm.supplier_name.trim(),
        material_description: deliveryForm.material_description.trim(),
        quantity_received: Number(deliveryForm.quantity_received),
        unit: deliveryForm.unit,
        vehicle_number: deliveryForm.vehicle_number.trim() || null,
        received_by: user?.id || null,
      });

      if (error) throw error;

      await dispatchCeoUpdate({
        projectId: targetProjId,
        senderId: user?.id || null,
        sourceModule: 'PROCUREMENT',
        title: `Material Delivery · Challan ${deliveryForm.challan_number.trim()}`,
        message: `${user?.full_name || 'Procurement'} logged delivery of ${deliveryForm.quantity_received} ${deliveryForm.unit} of ${deliveryForm.material_description.trim()} from ${deliveryForm.supplier_name.trim()}.`,
        priority: 'Normal',
      });

      studioToast.success('Challan Recorded', `Logged delivery ${deliveryForm.challan_number}`);
      setIsDeliveryModalOpen(false);
      setDeliveryForm({
        project_id: projects[0]?.id || '',
        challan_number: '',
        supplier_name: '',
        material_description: '',
        quantity_received: 10,
        unit: 'bags',
        vehicle_number: '',
      });
      loadProcurementData();
    } catch (err: unknown) {
      studioToast.error('Delivery Logging Failed', err instanceof Error ? err.message : 'Database error');
    } finally {
      setDeliverySaving(false);
    }
  };

  // --- SUBMIT CONTRACTOR ---
  const handleContractorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContractorSaving(true);

    try {
      const { error } = await supabase.from('contractors').insert({
        company_name: contractorForm.company_name.trim(),
        contact_person: contractorForm.contact_person.trim(),
        phone: contractorForm.phone.trim(),
        email: contractorForm.email.trim(),
        trade_specialization: contractorForm.trade_specialization,
        pan_or_gstin: contractorForm.pan_or_gstin.trim() || null,
        rating: 5,
      });

      if (error) throw error;

      studioToast.success('Contractor Onboarded', `Added ${contractorForm.company_name} to trade directory`);
      setIsContractorModalOpen(false);
      setContractorForm({
        company_name: '',
        contact_person: '',
        phone: '',
        email: '',
        trade_specialization: 'Civil & RCC',
        pan_or_gstin: '',
      });
      loadProcurementData();
    } catch (err: unknown) {
      studioToast.error('Onboarding Failed', err instanceof Error ? err.message : 'Database error');
    } finally {
      setContractorSaving(false);
    }
  };

  // --- SUBMIT NEW VENDOR / SUPPLIER ---
  const handleAddVendorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetProjectIds = vendorForm.target_project_ids.length > 0
      ? vendorForm.target_project_ids
      : [vendorForm.project_id || (selectedProjectId !== 'all' ? selectedProjectId : projects[0]?.id)];

    if (!targetProjectIds || targetProjectIds.length === 0 || !targetProjectIds[0]) {
      studioToast.error('Selection Missing', 'Please select at least one project commission.');
      return;
    }

    if (!vendorForm.name.trim()) {
      studioToast.error('Name Missing', 'Please provide the vendor or supplier company name.');
      return;
    }

    setVendorSaving(true);
    try {
      const res = await fetch('/api/procurement/vendors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_ids: targetProjectIds,
          name: vendorForm.name.trim(),
          category: vendorForm.category,
          work: vendorForm.work.trim(),
          contact: vendorForm.contact.trim(),
          email: vendorForm.email.trim(),
          contractor_id: selectedContractorId || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to add vendor to projects');
      }

      await Promise.all(
        targetProjectIds.map((pid) =>
          dispatchCeoUpdate({
            projectId: pid,
            senderId: user?.id || null,
            sourceModule: 'PROCUREMENT',
            title: `Vendor Assigned · ${vendorForm.name.trim()} (${vendorForm.category})`,
            message: `${user?.full_name || 'Procurement'} onboarded vendor ${vendorForm.name.trim()} for scope: ${vendorForm.work.trim() || vendorForm.category}.`,
            priority: 'Normal',
          })
        )
      );

      studioToast.success(
        'Vendor Assigned to Projects',
        `Successfully registered ${vendorForm.name} for ${targetProjectIds.length} project commission(s).`
      );

      setIsAddVendorModalOpen(false);
      setVendorForm({
        name: '',
        category: 'Vendor',
        work: '',
        contact: '',
        email: '',
        project_id: selectedProjectId !== 'all' ? selectedProjectId : projects[0]?.id || '',
        target_project_ids: [],
      });
      setSelectedContractorId('');
      loadProcurementData();
    } catch (err: unknown) {
      studioToast.error('Action Failed', err instanceof Error ? err.message : 'Database error');
    } finally {
      setVendorSaving(false);
    }
  };

  const handleDeleteVendor = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to remove "${name}" from this project assignment?`)) return;
    try {
      const res = await fetch(`/api/procurement/vendors?id=${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to remove vendor');
      }
      studioToast.info('Vendor Removed', `${name} unassigned from project roster.`);
      loadProcurementData();
    } catch (err: unknown) {
      studioToast.error('Remove Failed', err instanceof Error ? err.message : 'Database error');
    }
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#053229]" />
      </div>
    );
  }

  const userDept = (user.department || '').toLowerCase().trim();
  if (userDept !== 'procurement' && userDept !== 'ceo') {
    return null;
  }

  const filteredProjectVendors = selectedProjectId === 'all'
    ? projectVendors
    : projectVendors.filter((v) => v.project_id === selectedProjectId);
  const activeSelectedProject = projects.find((p) => p.id === selectedProjectId);

  return (
    <div className="min-h-[100dvh] overflow-x-hidden bg-[#FAF8F5] text-[#053229] p-4 md:p-6 space-y-6 font-sans selection:bg-[#A78D78] selection:text-white">
      {/* Header Banner */}
      <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#053229] text-[#E1D4C2] rounded-xl shadow-md">
            <Truck className="w-8 h-8 text-[#72B0AB]" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#053229]">Procurement & Trade Operations</h1>
            <p className="text-xs text-[#355E58] mt-0.5">
              Material Inward Challans, Approved Trade Vendors & Architecture Brand Specifications
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto flex-wrap">
          <button
            type="button"
            onClick={() => setIsDailyTasksOpen(true)}
            className="px-3.5 py-2 bg-white hover:bg-[#FAF8F5] text-[#053229] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
            title="Daily tasks and execution checklist"
          >
            <ListTodo className="w-3.5 h-3.5 text-[#72B0AB]" />
            <span>Daily Tasks</span>
          </button>

          {activeTab === 'deliveries' && (
            <button
              onClick={() => setIsDeliveryModalOpen(true)}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#72B0AB]" /> Log Inward Delivery
            </button>
          )}

          {activeTab === 'contractors' && (
            <button
              onClick={() => setIsContractorModalOpen(true)}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#72B0AB]" /> Onboard Vendor
            </button>
          )}

          {/* ADD VENDOR BUTTON IN TOP BANNER */}
          {activeTab === 'vendors' && (
            <button
              onClick={() => {
                setVendorForm((prev) => ({
                  ...prev,
                  project_id: selectedProjectId !== 'all' ? selectedProjectId : projects[0]?.id || '',
                }));
                setIsAddVendorModalOpen(true);
              }}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#72B0AB]" /> Add Vendor
            </button>
          )}

          <button
            onClick={() => {
              const target = selectedProjectId !== 'all'
                ? projects.find((p) => p.id === selectedProjectId) || projects[0]
                : projects[0];
              if (target) handleOpenNotes(target);
            }}
            className="px-4 py-2 bg-[#0284c7]/15 hover:bg-[#0284c7]/25 text-[#053229] border border-[#0284c7]/40 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            title="Procurement Notes"
          >
            <StickyNote className="w-4 h-4 text-[#0284c7]" />
            <span>Procurement Notes</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[#A78D78]/30 pb-3 overflow-x-auto">
        <button
          onClick={() => setActiveTab('deliveries')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${activeTab === 'deliveries'
            ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
            : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
            }`}
        >
          <Receipt className="w-3.5 h-3.5" />
          <span>Inward Material Deliveries ({deliveries.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('contractors')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${activeTab === 'contractors'
            ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
            : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
            }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Trade Contractors & Vendors ({contractors.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('specs')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${activeTab === 'specs'
            ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
            : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
            }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Approved Material Specs ({specs.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('vendors')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${activeTab === 'vendors'
            ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
            : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
            }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>Vendors ({projectVendors.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('attendance')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${activeTab === 'attendance'
            ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
            : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
            }`}
        >
          <CalendarDays className="w-3.5 h-3.5" />
          <span>My Attendance &amp; Duty Calendar</span>
        </button>
        <button
          onClick={() => setActiveTab('boq')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${activeTab === 'boq'
            ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
            : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#FAF8F5]'
            }`}
        >
          <Calculator className="w-3.5 h-3.5" />
          <span>BOQ &amp; ARC Rates</span>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24 text-xs font-mono font-bold text-[#355E58]">
          <Clock className="w-5 h-5 animate-spin mr-2 text-[#72B0AB]" /> Synchronizing Procurement Registers...
        </div>
      ) : activeTab === 'boq' ? (
        <BoqRevisionWorkspace
          studioProjects={projects}
          activeStudioProjectId={selectedProjectId !== 'all' ? selectedProjectId : undefined}
          preparedByName={user?.full_name || 'Procurement Lead'}
        />
      ) : activeTab === 'attendance' ? (
        <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-6 shadow-xs">
          <div className="mb-4 pb-3 border-b border-[#A78D78]/20 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#053229]">Procurement Desk &bull; Personal Attendance &amp; Coverage</h2>
              <p className="text-xs text-[#355E58]">Monthly check-in/checkout hours, absent colleague coverage, and task warnings</p>
            </div>
          </div>
          <EmployeePersonalCalendar
            onOpenDailyTasks={() => setIsDailyTasksOpen(true)}
          />
        </div>
      ) : (
        <>
          {/* TAB 1: DELIVERIES */}
          {activeTab === 'deliveries' && (
            <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF8F5] border-b border-[#A78D78]/20 text-[#355E58] font-mono uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-3">Challan No.</th>
                    <th className="py-3 px-3">Commission</th>
                    <th className="py-3 px-3">Supplier Name</th>
                    <th className="py-3 px-3">Material Inward</th>
                    <th className="py-3 px-3">Quantity</th>
                    <th className="py-3 px-3">Vehicle No.</th>
                    <th className="py-3 px-3 text-right">Inward Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#A78D78]/15">
                  {deliveries.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-xs text-[#355E58]">
                        No material deliveries recorded yet. Click &quot;Log Inward Delivery&quot; to add delivery receipts.
                      </td>
                    </tr>
                  ) : (
                    deliveries.map((del) => (
                      <tr key={del.id} className="hover:bg-[#FAF8F5] transition-colors">
                        <td className="py-3 px-3 font-mono font-bold text-[#053229]">{del.challan_number}</td>
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => {
                              const target = projects.find((p) => p.id === del.project_id) || {
                                id: del.project_id,
                                project_code: del.project?.project_code || 'PRJ',
                                project_name: del.project?.project_name || 'Commission',
                                name: del.project?.project_name || 'Commission',
                              };
                              handleOpenNotes(target);
                            }}
                            className="font-mono text-[10px] font-bold text-[#355E58] bg-[#E1D4C2]/50 hover:bg-[#0284c7]/20 hover:text-[#0284c7] px-1.5 py-0.5 rounded flex items-center gap-1 transition-colors cursor-pointer"
                            title="Open Project Notes"
                          >
                            <span>{del.project?.project_code || 'PRJ'}</span>
                            <StickyNote className="w-2.5 h-2.5 text-[#0284c7]" />
                          </button>
                        </td>
                        <td className="py-3 px-3 font-bold text-[#053229]">{del.supplier_name}</td>
                        <td className="py-3 px-3 text-[#355E58] max-w-xs">{del.material_description}</td>
                        <td className="py-3 px-3 font-mono font-black text-[#053229]">
                          {del.quantity_received} {del.unit}
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-[#355E58]">{del.vehicle_number || '—'}</td>
                        <td className="py-3 px-3 text-right font-mono text-[11px] text-[#355E58]">
                          {new Date(del.received_at).toLocaleDateString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 2: TRADE CONTRACTORS & VENDORS */}
          {activeTab === 'contractors' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {contractors.length === 0 ? (
                <div className="col-span-3 py-16 text-center text-xs text-[#355E58] border border-dashed border-[#A78D78]/30 rounded-xl">
                  No contractors in the directory. Click &quot;Onboard Vendor&quot; to add trades.
                </div>
              ) : (
                contractors.map((c) => (
                  <div key={c.id} className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#053229] text-[#E1D4C2]">
                        {c.trade_specialization}
                      </span>
                      <span className="text-[10px] font-mono text-[#B89D47] font-bold">★ {c.rating}.0 / 5.0</span>
                    </div>

                    <div>
                      <h3 className="font-bold text-sm text-[#053229]">{c.company_name}</h3>
                      <p className="text-xs text-[#355E58] mt-0.5">Contact: {c.contact_person}</p>
                    </div>

                    <div className="space-y-1 text-xs text-[#355E58] border-t border-[#A78D78]/15 pt-2">
                      <div className="flex items-center gap-1.5 font-mono text-[11px]">
                        <Phone className="w-3.5 h-3.5 text-[#A78D78]" /> {c.phone}
                      </div>
                      <div className="flex items-center gap-1.5 font-mono text-[11px]">
                        <Mail className="w-3.5 h-3.5 text-[#A78D78]" /> {c.email}
                      </div>
                      {c.pan_or_gstin && (
                        <div className="text-[10px] font-mono text-[#A78D78] mt-1">
                          GSTIN: {c.pan_or_gstin}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: MATERIAL SPECS */}
          {activeTab === 'specs' && (
            <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF8F5] border-b border-[#A78D78]/20 text-[#355E58] font-mono uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-3">Material Name</th>
                    <th className="py-3 px-3">Trade Category</th>
                    <th className="py-3 px-3">Approved Brand / Code</th>
                    <th className="py-3 px-3">Finish & Architectural Specification</th>
                    <th className="py-3 px-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#A78D78]/15">
                  {specs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-xs text-[#355E58]">
                        No material specifications pulled from Architecture yet.
                      </td>
                    </tr>
                  ) : (
                    specs.map((s) => (
                      <tr key={s.id} className="hover:bg-[#FAF8F5] transition-colors">
                        <td className="py-3 px-3 font-bold text-[#053229]">{s.material_name}</td>
                        <td className="py-3 px-3 uppercase text-[10px] font-mono text-[#355E58]">{s.trade_category}</td>
                        <td className="py-3 px-3 font-bold text-[#053229]">{s.brand_approved}</td>
                        <td className="py-3 px-3 text-[#355E58] max-w-sm">{s.finish_specification}</td>
                        <td className="py-3 px-3 text-right">
                          <span className="px-2 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                            {s.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 4: VENDORS */}
          {activeTab === 'vendors' && (
            <div className="space-y-4">
              {/* Layer 1: Project Selection Header & Controls */}
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <FolderGit2 className="w-5 h-5 text-[#355E58]" />
                  <div>
                    <h2 className="text-sm font-bold text-[#053229]">Trade &amp; Supplier Project Allocations</h2>
                    <p className="text-[11px] text-[#355E58]">
                      View and assign trade contractors &amp; material vendors to active architectural commissions
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <label className="text-[10px] font-mono font-bold text-[#355E58] uppercase">
                      Filter Project:
                    </label>
                    <select
                      value={selectedProjectId}
                      onChange={(e) => setSelectedProjectId(e.target.value)}
                      className="px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none cursor-pointer"
                    >
                      <option value="all">🌐 All Projects (Master Directory)</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.project_code} • {p.project_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    onClick={() => {
                      const target = selectedProjectId !== 'all'
                        ? projects.find((p) => p.id === selectedProjectId) || projects[0]
                        : projects[0];
                      if (target) handleOpenNotes(target);
                    }}
                    className="px-3 py-2 bg-[#0284c7]/10 hover:bg-[#0284c7]/20 text-[#0284c7] border border-[#0284c7]/30 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                    title="Procurement Notes"
                  >
                    <StickyNote className="w-3.5 h-3.5 text-[#0284c7]" />
                    <span>Procurement Notes</span>
                  </button>

                  <button
                    onClick={() => {
                      setVendorForm({
                        name: '',
                        category: 'Vendor',
                        work: '',
                        contact: '',
                        email: '',
                        project_id: selectedProjectId !== 'all' ? selectedProjectId : projects[0]?.id || '',
                        target_project_ids: selectedProjectId !== 'all' ? [selectedProjectId] : (projects[0]?.id ? [projects[0].id] : []),
                      });
                      setSelectedContractorId('');
                      setVendorSourceMode('new');
                      setIsAddVendorModalOpen(true);
                    }}
                    className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#72B0AB]" /> Add Vendor to Projects
                  </button>
                </div>
              </div>

              {/* Layer 2: Vendor Data Table */}
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs overflow-x-auto">
                <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3 mb-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold bg-[#053229] text-[#E1D4C2] px-2 py-0.5 rounded">
                      {selectedProjectId === 'all' ? 'ALL' : activeSelectedProject?.project_code || 'PRJ'}
                    </span>
                    <h3 className="font-bold text-sm text-[#053229]">
                      {selectedProjectId === 'all'
                        ? 'Master Trade & Supplier Allocations'
                        : activeSelectedProject?.project_name || 'Commission Directory'}
                    </h3>
                  </div>
                  <span className="text-xs font-mono text-[#355E58]">
                    Showing {filteredProjectVendors.length} Partner(s)
                  </span>
                </div>

                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF8F5] border-b border-[#A78D78]/20 text-[#355E58] font-mono uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-3 w-14">#</th>
                      <th className="py-3 px-3">Vendor / Trade Partner</th>
                      <th className="py-3 px-3">Assigned Commission</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3">Scope / Materials</th>
                      <th className="py-3 px-3">Contact</th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#A78D78]/15">
                    {filteredProjectVendors.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-xs text-[#355E58]">
                          No vendors assigned to this project yet. Click &quot;Add Vendor to Projects&quot; to assign a partner.
                        </td>
                      </tr>
                    ) : (
                      filteredProjectVendors.map((vendor, index) => (
                        <tr key={vendor.id || index} className="hover:bg-[#FAF8F5] transition-colors">
                          <td className="py-3 px-3 font-mono font-bold text-[#053229]">
                            {String(index + 1).padStart(2, '0')}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-bold text-[#053229]">{vendor.name}</div>
                            {vendor.email && (
                              <div className="text-[10px] text-[#A78D78] font-mono">{vendor.email}</div>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => {
                                const target = projects.find((p) => p.id === vendor.project_id) || {
                                  id: vendor.project_id,
                                  project_code: vendor.project_code || 'PRJ',
                                  project_name: vendor.project_name || 'Commission',
                                  name: vendor.project_name || 'Commission',
                                };
                                handleOpenNotes(target);
                              }}
                              className="px-2 py-1 rounded-lg text-[10px] font-mono font-bold bg-[#053229]/10 hover:bg-[#0284c7]/20 text-[#053229] hover:text-[#0284c7] border border-[#053229]/20 inline-flex items-center gap-1 transition-colors cursor-pointer"
                              title="Open Project Notes"
                            >
                              <span className="font-extrabold">{vendor.project_code || 'PRJ'}:</span>
                              <span className="truncate max-w-[120px]">{vendor.project_name || 'Commission'}</span>
                              <StickyNote className="w-2.5 h-2.5 text-[#0284c7] ml-0.5 shrink-0" />
                            </button>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                vendor.category === 'Supplier'
                                  ? 'bg-[#E1D4C2] text-[#053229]'
                                  : vendor.category === 'Contractor' || vendor.category === 'Trade Contractor'
                                  ? 'bg-[#72B0AB]/20 text-[#053229] border border-[#72B0AB]/40'
                                  : 'bg-[#053229]/10 text-[#053229]'
                              }`}
                            >
                              {vendor.category}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-[#355E58] max-w-xs">{vendor.work}</td>
                          <td className="py-3 px-3 font-mono text-[11px] text-[#355E58]">
                            {vendor.contact}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteVendor(vendor.id, vendor.name)}
                              className="p-1.5 rounded-lg text-[#A78D78] hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                              title="Unassign vendor from this project"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* FLASH CARD MODAL: ONBOARD / ASSIGN VENDOR TO CERTAIN PROJECTS */}
      {isAddVendorModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden transition-all animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="bg-[#053229] text-white p-5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-white/10 rounded-xl text-[#72B0AB] border border-white/10">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-base text-[#FAF8F5] tracking-tight">
                      Add &amp; Assign Vendor to Projects
                    </h3>
                    <span className="text-[9px] font-mono font-bold uppercase tracking-wider bg-[#355E58] text-[#E1D4C2] px-2 py-0.5 rounded">
                      Procurement
                    </span>
                  </div>
                  <p className="text-[11px] text-[#A78D78] mt-0.5">
                    Assign trade contractors, fabricators &amp; suppliers to one or multiple studio projects
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsAddVendorModalOpen(false)}
                className="text-white/60 hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Source Toggle Tabs */}
            <div className="px-6 pt-4 pb-2 bg-[#FAF8F5] border-b border-[#A78D78]/20 flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setVendorSourceMode('contractor')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  vendorSourceMode === 'contractor'
                    ? 'bg-[#053229] text-[#E1D4C2] shadow-2xs'
                    : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-zinc-100'
                }`}
              >
                Pick from Approved Contractors ({contractors.length})
              </button>
              <button
                type="button"
                onClick={() => setVendorSourceMode('new')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  vendorSourceMode === 'new'
                    ? 'bg-[#053229] text-[#E1D4C2] shadow-2xs'
                    : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-zinc-100'
                }`}
              >
                New Vendor / Supplier
              </button>
            </div>

            {/* Form Body */}
            <form onSubmit={handleAddVendorSubmit} className="flex-1 overflow-y-auto p-6 space-y-4 text-[#053229]">
              {/* Pick Contractor Dropdown if in contractor mode */}
              {vendorSourceMode === 'contractor' && (
                <div className="p-3.5 rounded-2xl bg-[#72B0AB]/10 border border-[#72B0AB]/30 space-y-2">
                  <label className="text-[10px] font-mono uppercase font-bold text-[#053229]">
                    Select Approved Contractor
                  </label>
                  <select
                    value={selectedContractorId}
                    onChange={(e) => {
                      const cId = e.target.value;
                      setSelectedContractorId(cId);
                      const c = contractors.find((item) => item.id === cId);
                      if (c) {
                        setVendorForm((prev) => ({
                          ...prev,
                          name: c.company_name,
                          category: 'Contractor',
                          work: c.trade_specialization,
                          contact: c.contact_person ? `${c.contact_person} (${c.phone})` : c.phone,
                          email: c.email || '',
                        }));
                      }
                    }}
                    className="w-full px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none cursor-pointer"
                  >
                    <option value="">-- Choose a Contractor to Auto-Fill --</option>
                    {contractors.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.company_name} • {c.trade_specialization} ({c.contact_person})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Vendor Demographics */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Vendor / Supplier Company Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Apex Stone Supplies / Ultratech"
                    value={vendorForm.name}
                    onChange={(e) => setVendorForm({ ...vendorForm, name: e.target.value })}
                    className="w-full mt-1 px-3.5 py-2.5 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:border-[#053229] bg-[#FAF8F5]/50"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Category <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={vendorForm.category}
                    onChange={(e) => setVendorForm({ ...vendorForm, category: e.target.value })}
                    className="w-full mt-1 px-3.5 py-2.5 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none focus:border-[#053229] cursor-pointer"
                  >
                    <option value="Vendor">Vendor</option>
                    <option value="Supplier">Material Supplier</option>
                    <option value="Contractor">Trade Contractor</option>
                    <option value="Sub-Contractor">Sub-Contractor</option>
                    <option value="Turnkey Fabricator">Turnkey Fabricator</option>
                    <option value="Consultant">Specialized Consultant</option>
                  </select>
                </div>
              </div>

              {/* Multi-Project Assignment Section */}
              <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#A78D78]/30 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-[10px] font-mono uppercase font-bold text-[#053229]">
                      Assign to Certain Projects <span className="text-red-500">*</span>
                    </label>
                    <p className="text-[11px] text-[#355E58]">
                      Select which project commissions this vendor will supply or service
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setVendorForm((prev) => ({
                          ...prev,
                          target_project_ids: projects.map((p) => p.id),
                        }))
                      }
                      className="text-[10px] font-bold text-[#053229] hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    <span className="text-zinc-300">|</span>
                    <button
                      type="button"
                      onClick={() =>
                        setVendorForm((prev) => ({
                          ...prev,
                          target_project_ids: [],
                        }))
                      }
                      className="text-[10px] font-bold text-[#A78D78] hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto p-1">
                  {projects.map((p) => {
                    const isChecked = vendorForm.target_project_ids.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-all cursor-pointer ${
                          isChecked
                            ? 'bg-[#053229] text-[#E1D4C2] border-[#053229] shadow-2xs'
                            : 'bg-white border-[#A78D78]/30 text-[#053229] hover:border-[#053229]/40'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setVendorForm((prev) => ({
                              ...prev,
                              target_project_ids: checked
                                ? [...prev.target_project_ids, p.id]
                                : prev.target_project_ids.filter((id) => id !== p.id),
                            }));
                          }}
                          className="mt-0.5 rounded text-[#72B0AB] focus:ring-0 cursor-pointer"
                        />
                        <div className="text-xs">
                          <span className={`font-mono font-bold ${isChecked ? 'text-[#72B0AB]' : 'text-[#355E58]'}`}>
                            {p.project_code}
                          </span>
                          <p className="font-semibold truncate max-w-[190px]">{p.project_name}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
                {vendorForm.target_project_ids.length > 0 && (
                  <p className="text-[10px] font-mono text-emerald-700 font-bold">
                    ✓ Vendor will be assigned to {vendorForm.target_project_ids.length} selected project(s).
                  </p>
                )}
              </div>

              {/* Work Scope */}
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                  Work / Material Scope <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Italian Marble Supply, HVAC Ducts, or RCC Works"
                  value={vendorForm.work}
                  onChange={(e) => setVendorForm({ ...vendorForm, work: e.target.value })}
                  className="w-full mt-1 px-3.5 py-2.5 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:border-[#053229] bg-[#FAF8F5]/50"
                />
              </div>

              {/* Contact and Email */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Phone / Contact Person <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="+91 98200 54321 / Ramesh Patel"
                    value={vendorForm.contact}
                    onChange={(e) => setVendorForm({ ...vendorForm, contact: e.target.value })}
                    className="w-full mt-1 px-3.5 py-2.5 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:border-[#053229] bg-[#FAF8F5]/50"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                    Email Address (Optional)
                  </label>
                  <input
                    type="email"
                    placeholder="sales@vendor.com"
                    value={vendorForm.email}
                    onChange={(e) => setVendorForm({ ...vendorForm, email: e.target.value })}
                    className="w-full mt-1 px-3.5 py-2.5 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:border-[#053229] bg-[#FAF8F5]/50"
                  />
                </div>
              </div>

              {/* Modal Footer */}
              <div className="pt-4 flex items-center justify-between border-t border-[#A78D78]/20 shrink-0">
                <span className="text-[10px] text-[#355E58]">
                  Persists across cloud and project tracking sheets
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddVendorModalOpen(false)}
                    className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={vendorSaving}
                    className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                  >
                    {vendorSaving && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                    <span>Assign to Selected Project(s)</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LOG INWARD DELIVERY MODAL */}
      {isDeliveryModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <h3 className="font-bold text-[#053229] text-base">Record Inward Material Delivery</h3>
              <button onClick={() => setIsDeliveryModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleDeliverySubmit} className="space-y-3.5">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Commission</label>
                <select
                  value={deliveryForm.project_id || projects[0]?.id || ''}
                  onChange={(e) => setDeliveryForm({ ...deliveryForm, project_id: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.project_code} • {p.project_name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Challan Number</label>
                  <input
                    type="text"
                    required
                    placeholder="CH-2026-881"
                    value={deliveryForm.challan_number}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, challan_number: e.target.value })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Supplier / Vendor</label>
                  <input
                    type="text"
                    required
                    placeholder="UltraTech RMC / Tata Steel"
                    value={deliveryForm.supplier_name}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, supplier_name: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Material Description</label>
                <input
                  type="text"
                  required
                  placeholder="53 Grade OPC Cement Bags / Fe550D TMT Rebars 12mm"
                  value={deliveryForm.material_description}
                  onChange={(e) => setDeliveryForm({ ...deliveryForm, material_description: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Quantity Inward</label>
                  <input
                    type="number"
                    min={0.1}
                    step="0.01"
                    required
                    value={deliveryForm.quantity_received}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, quantity_received: Number(e.target.value) })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Unit</label>
                  <select
                    value={deliveryForm.unit}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, unit: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="bags">bags</option>
                    <option value="MT">MT (Tons)</option>
                    <option value="cum">cum</option>
                    <option value="sqft">sqft</option>
                    <option value="nos">nos</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Vehicle Number (Optional)</label>
                <input
                  type="text"
                  placeholder="MH-46-CL-8910"
                  value={deliveryForm.vehicle_number}
                  onChange={(e) => setDeliveryForm({ ...deliveryForm, vehicle_number: e.target.value })}
                  className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsDeliveryModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deliverySaving}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {deliverySaving && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Commit Challan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ONBOARD CONTRACTOR MODAL */}
      {isContractorModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <h3 className="font-bold text-[#053229] text-base">Onboard Vendor / Trade Contractor</h3>
              <button onClick={() => setIsContractorModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleContractorSubmit} className="space-y-3.5">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Company / Entity Name</label>
                <input
                  type="text"
                  required
                  placeholder="Apex Infra Concrete Solutions LLP"
                  value={contractorForm.company_name}
                  onChange={(e) => setContractorForm({ ...contractorForm, company_name: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Contact Person</label>
                  <input
                    type="text"
                    required
                    placeholder="Rajesh Verma"
                    value={contractorForm.contact_person}
                    onChange={(e) => setContractorForm({ ...contractorForm, contact_person: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Phone Number</label>
                  <input
                    type="tel"
                    required
                    placeholder="+91 98200 12345"
                    value={contractorForm.phone}
                    onChange={(e) => setContractorForm({ ...contractorForm, phone: e.target.value })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Email Address</label>
                  <input
                    type="email"
                    required
                    placeholder="sales@apexinfra.com"
                    value={contractorForm.email}
                    onChange={(e) => setContractorForm({ ...contractorForm, email: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Trade Category</label>
                  <select
                    value={contractorForm.trade_specialization}
                    onChange={(e) => setContractorForm({ ...contractorForm, trade_specialization: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="Civil & RCC">Civil & RCC</option>
                    <option value="Carpentry & Millwork">Carpentry & Millwork</option>
                    <option value="Plumbing & Sanitary">Plumbing & Sanitary</option>
                    <option value="Electrical & Automation">Electrical & Automation</option>
                    <option value="Façade & Glazing">Façade & Glazing</option>
                    <option value="HVAC & Fire Safety">HVAC & Fire Safety</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">GSTIN / PAN</label>
                <input
                  type="text"
                  placeholder="27AAACA1234A1Z5"
                  value={contractorForm.pan_or_gstin}
                  onChange={(e) => setContractorForm({ ...contractorForm, pan_or_gstin: e.target.value })}
                  className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsContractorModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#FAF8F5] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={contractorSaving}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {contractorSaving && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Onboard Contractor</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cross-Departmental Project Notes Modal */}
      <ProjectNotesModal
        isOpen={notesModalOpen}
        onClose={() => setNotesModalOpen(false)}
        project={selectedNotesProject}
        currentDepartment="procurement"
      />
      <DailyTasksModal
        isOpen={isDailyTasksOpen}
        onClose={() => setIsDailyTasksOpen(false)}
        userName={user?.full_name || 'Procurement Lead'}
        department="procurement"
        userId={user?.id || ''}
      />
    </div>
  );
}