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
  FolderGit2
} from 'lucide-react';

interface Project {
  id: string;
  project_code: string;
  project_name: string;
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

  const [activeTab, setActiveTab] = useState<'deliveries' | 'contractors' | 'specs' | 'vendors'>('deliveries');
  const [projects, setProjects] = useState<Project[]>([]);
  const [contractors, setContractors] = useState<Contractor[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [specs, setSpecs] = useState<MaterialSpec[]>([]);
  const [projectVendors, setProjectVendors] = useState<ProjectVendorItem[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [loading, setLoading] = useState(true);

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

  // Strict Department Route Guard: Only CEO and Procurement are permitted
  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        window.location.href = '/login';
        return;
      }
      const dept = (user.department || '').toLowerCase().trim();
      if (dept !== 'procurement' && dept !== 'ceo' && dept !== 'super_admin') {
        studioToast.error('Access Restricted', 'Procurement hub is restricted to Procurement, CEO, and Super Admin.');
        router.replace(getDepartmentHome(dept));
      }
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    const dept = (user?.department || '').toLowerCase().trim();
    if (user && (dept === 'procurement' || dept === 'ceo' || dept === 'super_admin')) {
      loadProcurementData();
    }
  }, [user]);

  async function loadProcurementData() {
    setLoading(true);

    const [projectsRes, contractorsRes, deliveriesRes, specsRes, projectVendorsRes] = await Promise.all([
      supabase.from('projects').select('id, project_code, project_name').order('created_at', { ascending: false }),
      supabase.from('contractors').select('*').order('company_name', { ascending: true }),
      supabase
        .from('site_deliveries')
        .select(`
          id, project_id, challan_number, supplier_name, material_description,
          quantity_received, unit, received_at, vehicle_number,
          project:projects(project_code, project_name)
        `)
        .order('received_at', { ascending: false }),
      supabase
        .from('material_specifications')
        .select(`
          id, project_id, trade_category, material_name, brand_approved,
          finish_specification, status,
          project:projects(project_code, project_name)
        `)
        .order('material_name', { ascending: true }),
      supabase.from('project_vendors').select('*').order('created_at', { ascending: false }),
    ]);

    if (projectsRes.data) {
      const pData = projectsRes.data as Project[];
      setProjects(pData);
      if (pData.length > 0) {
        if (!deliveryForm.project_id) {
          setDeliveryForm((prev) => ({ ...prev, project_id: pData[0].id }));
        }
        if (!selectedProjectId) {
          setSelectedProjectId(pData[0].id);
        }
      }
    }

    if (contractorsRes.data) setContractors(contractorsRes.data as Contractor[]);
    if (deliveriesRes.data) setDeliveries(deliveriesRes.data as unknown as Delivery[]);
    if (specsRes.data) setSpecs(specsRes.data as unknown as MaterialSpec[]);

    if (projectVendorsRes.data && projectVendorsRes.data.length > 0) {
      setProjectVendors(projectVendorsRes.data as ProjectVendorItem[]);
    } else if (deliveriesRes.data) {
      // Automatic fallback mapping from delivery records if a separate project_vendors table does not exist
      const generatedVendors: ProjectVendorItem[] = deliveriesRes.data.map((d: any, idx: number) => ({
        id: d.id || String(idx),
        project_id: d.project_id,
        name: d.supplier_name || 'Vendor',
        category: 'Material Supply',
        work: d.material_description || 'Site Supply',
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

  if (authLoading || !user) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#053229]" />
      </div>
    );
  }

  const userDept = (user.department || '').toLowerCase().trim();
  if (userDept !== 'procurement' && userDept !== 'ceo' && userDept !== 'super_admin') {
    return null;
  }

  const filteredProjectVendors = projectVendors.filter((v) => v.project_id === selectedProjectId);
  const activeSelectedProject = projects.find((p) => p.id === selectedProjectId);

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#053229] p-4 md:p-6 space-y-6 font-sans selection:bg-[#A78D78] selection:text-white">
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

        <div className="flex items-center gap-2 self-start md:self-auto">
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

        {/* NEW VENDORS TAB */}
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
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24 text-xs font-mono font-bold text-[#355E58]">
          <Clock className="w-5 h-5 animate-spin mr-2 text-[#72B0AB]" /> Synchronizing Procurement Registers...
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
                          <span className="font-mono text-[10px] font-bold text-[#355E58] bg-[#E1D4C2]/50 px-1.5 py-0.5 rounded">
                            {del.project?.project_code}
                          </span>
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

          {/* TAB 4: VENDORS (2 LAYERS: PROJECT -> PRJ_NAME -> VENDOR_DATA) */}
          {activeTab === 'vendors' && (
            <div className="space-y-4">
              {/* Layer 1: Project Selection Header & Dropdown */}
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <FolderGit2 className="w-5 h-5 text-[#355E58]" />
                  <div>
                    <h2 className="text-sm font-bold text-[#053229]">Select Project</h2>
                    <p className="text-[11px] text-[#355E58]">
                      Filter vendor directory by specific architectural commission
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label className="text-[10px] font-mono font-bold text-[#355E58] uppercase">
                    Active Project:
                  </label>
                  <select
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                    className="px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none cursor-pointer"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.project_code} • {p.project_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Layer 2: Vendor Data Table (Sr_no, Name, Category, Work, Contact) */}
              <div className="bg-white border border-[#A78D78]/25 rounded-2xl p-5 shadow-xs overflow-x-auto">
                <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3 mb-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold bg-[#053229] text-[#E1D4C2] px-2 py-0.5 rounded">
                      {activeSelectedProject?.project_code || 'PRJ'}
                    </span>
                    <h3 className="font-bold text-sm text-[#053229]">
                      {activeSelectedProject?.project_name || 'Select a Project'}
                    </h3>
                  </div>
                  <span className="text-xs font-mono text-[#355E58]">
                    Total Vendors: {filteredProjectVendors.length}
                  </span>
                </div>

                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF8F5] border-b border-[#A78D78]/20 text-[#355E58] font-mono uppercase text-[10px]">
                    <tr>
                      <th className="py-3 px-3 w-16">Sr_no</th>
                      <th className="py-3 px-3">Name</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3">Work</th>
                      <th className="py-3 px-3 text-right">Contact</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#A78D78]/15">
                    {filteredProjectVendors.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-xs text-[#355E58]">
                          No vendors assigned to this project yet.
                        </td>
                      </tr>
                    ) : (
                      filteredProjectVendors.map((vendor, index) => (
                        <tr key={vendor.id || index} className="hover:bg-[#FAF8F5] transition-colors">
                          <td className="py-3 px-3 font-mono font-bold text-[#053229]">
                            {String(index + 1).padStart(2, '0')}
                          </td>
                          <td className="py-3 px-3 font-bold text-[#053229]">{vendor.name}</td>
                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#053229]/10 text-[#053229]">
                              {vendor.category}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-[#355E58] max-w-xs">{vendor.work}</td>
                          <td className="py-3 px-3 text-right font-mono text-[11px] text-[#355E58]">
                            {vendor.contact}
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

      {/* ONBOARD VENDOR MODAL */}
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
    </div>
  );
}