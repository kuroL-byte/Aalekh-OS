'use client';

import React, { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import {
  Truck,
  Users,
  PackageCheck,
  Plus,
  Search,
  Edit2,
  Star,
  CheckCircle2,
  XCircle,
  FileText,
  Clock,
  X,
  Phone,
  Mail,
  Loader2,
  AlertTriangle
} from 'lucide-react';

interface Contractor {
  id: string;
  contractor_name: string;
  trade_type: string;
  contact_person: string;
  phone: string;
  email: string;
  gstin: string;
  rating: number;
  is_active: boolean;
  created_at: string;
}

interface Delivery {
  id: string;
  project_id: string;
  material_spec_id?: string;
  contractor_id?: string;
  challan_number: string;
  supplier_name?: string;
  vendor_name?: string;
  material_name?: string;
  material_description?: string;
  quantity_received: number;
  unit: string;
  delivery_date: string;
  challan_photo_url?: string;
  is_qc_passed: boolean;
  project?: { project_code: string; project_name: string };
  contractor?: { contractor_name: string };
}

interface ProjectOption {
  id: string;
  project_code: string;
  project_name: string;
}

export default function ProcurementHub() {
  const { user } = useAuth();
  const supabase = createClient();

  const [contractors, setContractors] = useState<Contractor[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<'vendors' | 'deliveries'>('vendors');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTrade, setSelectedTrade] = useState('all');

  // Vendor Modal State
  const [isVendorModalOpen, setIsVendorModalOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Contractor | null>(null);
  const [vendorModalError, setVendorModalError] = useState<string | null>(null);
  const [vendorSaving, setVendorSaving] = useState(false);
  const [vendorForm, setVendorForm] = useState({
    contractor_name: '',
    trade_type: 'Civil & RCC',
    contact_person: '',
    phone: '',
    email: '',
    gstin: '',
    rating: 5.0,
  });

  // Delivery Modal State
  const [isDeliveryModalOpen, setIsDeliveryModalOpen] = useState(false);
  const [deliveryFile, setDeliveryFile] = useState<File | null>(null);
  const [deliveryUploading, setDeliveryUploading] = useState(false);
  const [deliveryModalError, setDeliveryModalError] = useState<string | null>(null);
  const [deliveryForm, setDeliveryForm] = useState({
    project_id: '',
    contractor_id: '',
    challan_number: '',
    supplier_name: '',
    material_name: '',
    quantity_received: 1,
    unit: 'bags',
    delivery_date: new Date().toISOString().split('T')[0],
    is_qc_passed: true,
  });

  useEffect(() => {
    fetchProcurementData();
  }, []);

  async function fetchProcurementData() {
    setLoading(true);

    const [contractorsRes, deliveriesRes, projectsRes] = await Promise.all([
      supabase.from('contractors').select('*').order('contractor_name', { ascending: true }),
      supabase
        .from('site_deliveries')
        .select(`
          id, project_id, material_spec_id, contractor_id, challan_number, supplier_name,
          vendor_name, material_name, material_description, quantity_received, unit,
          delivery_date, challan_photo_url, is_qc_passed,
          project:projects(project_code, project_name),
          contractor:contractors(contractor_name)
        `)
        .order('delivery_date', { ascending: false }),
      supabase.from('projects').select('id, project_code, project_name').order('created_at', { ascending: false }),
    ]);

    if (contractorsRes.data) setContractors(contractorsRes.data as Contractor[]);
    if (deliveriesRes.data) setDeliveries(deliveriesRes.data as unknown as Delivery[]);
    if (projectsRes.data) {
      const projData = projectsRes.data as ProjectOption[];
      setProjects(projData);
      if (projData.length > 0) {
        setDeliveryForm((prev) => ({
          ...prev,
          project_id: prev.project_id || projData[0].id,
        }));
      }
    }

    setLoading(false);
  }

  // Vendor CRUD Handlers
  const handleOpenCreateVendor = () => {
    setEditingVendor(null);
    setVendorModalError(null);
    setVendorForm({
      contractor_name: '',
      trade_type: 'Civil & RCC',
      contact_person: '',
      phone: '',
      email: '',
      gstin: '',
      rating: 5.0,
    });
    setIsVendorModalOpen(true);
  };

  const handleOpenEditVendor = (vendor: Contractor) => {
    setEditingVendor(vendor);
    setVendorModalError(null);
    setVendorForm({
      contractor_name: vendor.contractor_name,
      trade_type: vendor.trade_type,
      contact_person: vendor.contact_person || '',
      phone: vendor.phone,
      email: vendor.email || '',
      gstin: vendor.gstin || '',
      rating: vendor.rating || 5.0,
    });
    setIsVendorModalOpen(true);
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setVendorModalError(null);
    setVendorSaving(true);

    try {
      if (editingVendor) {
        const { error } = await supabase
          .from('contractors')
          .update({
            contractor_name: vendorForm.contractor_name.trim(),
            trade_type: vendorForm.trade_type,
            contact_person: vendorForm.contact_person.trim() || null,
            phone: vendorForm.phone.trim(),
            email: vendorForm.email.trim() || null,
            gstin: vendorForm.gstin.trim() || null,
            rating: Number(vendorForm.rating),
          })
          .eq('id', editingVendor.id);

        if (error) throw error;
      } else {
        const { error } = await supabase.from('contractors').insert({
          contractor_name: vendorForm.contractor_name.trim(),
          trade_type: vendorForm.trade_type,
          contact_person: vendorForm.contact_person.trim() || null,
          phone: vendorForm.phone.trim(),
          email: vendorForm.email.trim() || null,
          gstin: vendorForm.gstin.trim() || null,
          rating: Number(vendorForm.rating),
          is_active: true,
        });

        if (error) throw error;
      }

      setIsVendorModalOpen(false);
      fetchProcurementData();
    } catch (err: unknown) {
      setVendorModalError(err instanceof Error ? err.message : 'Failed to save vendor record.');
    } finally {
      setVendorSaving(false);
    }
  };

  const handleToggleVendorStatus = async (vendor: Contractor) => {
    const updatedStatus = !vendor.is_active;
    setContractors((prev) =>
      prev.map((c) => (c.id === vendor.id ? { ...c, is_active: updatedStatus } : c))
    );
    await supabase.from('contractors').update({ is_active: updatedStatus }).eq('id', vendor.id);
  };

  // Delivery Submission Handler
  const handleSaveDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeliveryModalError(null);
    setDeliveryUploading(true);

    try {
      const targetProjectId = deliveryForm.project_id || projects[0]?.id;
      if (!targetProjectId) {
        throw new Error('Please select an active project.');
      }

      let challanUrl = '';

      if (deliveryFile) {
        const sanitized = deliveryFile.name.replace(/[^a-zA-Z0-9.-]/g, '_');
        const filePath = `challans/${Date.now()}_${sanitized}`;

        const { error: uploadErr } = await supabase.storage
          .from('site-logs')
          .upload(filePath, deliveryFile, {
            cacheControl: '3600',
            upsert: true,
          });

        if (uploadErr) {
          throw new Error(`File upload rejected: ${uploadErr.message}`);
        }

        const { data: pubData } = supabase.storage.from('site-logs').getPublicUrl(filePath);
        challanUrl = pubData.publicUrl;
      }

      const supplierValue = deliveryForm.supplier_name.trim();
      const materialValue = deliveryForm.material_name.trim();

      const { error: insertErr } = await supabase.from('site_deliveries').insert({
        project_id: targetProjectId,
        contractor_id: deliveryForm.contractor_id || null,
        challan_number: deliveryForm.challan_number.trim(),
        supplier_name: supplierValue,
        vendor_name: supplierValue,
        material_name: materialValue,
        material_description: materialValue,
        quantity_received: Number(deliveryForm.quantity_received),
        unit: deliveryForm.unit,
        delivery_date: deliveryForm.delivery_date,
        challan_photo_url: challanUrl || null,
        is_qc_passed: deliveryForm.is_qc_passed,
        received_by: user?.id || null,
      });

      if (insertErr) {
        throw new Error(`Database error: ${insertErr.message}`);
      }

      setIsDeliveryModalOpen(false);
      setDeliveryFile(null);
      setDeliveryForm({
        project_id: projects[0]?.id || '',
        contractor_id: '',
        challan_number: '',
        supplier_name: '',
        material_name: '',
        quantity_received: 1,
        unit: 'bags',
        delivery_date: new Date().toISOString().split('T')[0],
        is_qc_passed: true,
      });
      fetchProcurementData();
    } catch (err: unknown) {
      setDeliveryModalError(err instanceof Error ? err.message : 'Failed to record inward delivery.');
    } finally {
      setDeliveryUploading(false);
    }
  };

  const filteredContractors = contractors.filter((c) => {
    const matchesSearch =
      c.contractor_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.contact_person?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.phone.includes(searchQuery);
    const matchesTrade = selectedTrade === 'all' || c.trade_type === selectedTrade;
    return matchesSearch && matchesTrade;
  });

  return (
    <div className="min-h-screen bg-[#E1D4C2] text-[#053229] p-4 md:p-6 space-y-6 font-sans selection:bg-[#A78D78] selection:text-white">
      
      {/* Header */}
      <div className="bg-white border border-[#A78D78]/30 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-[#053229] text-[#E1D4C2] rounded-xl shadow-md">
            <Truck className="w-8 h-8 text-[#72B0AB]" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Procurement & Trade Operations</h1>
            <p className="text-xs text-[#355E58] mt-0.5">
              Contractor Database, Material Deliveries, Quality Checks & Site Challans
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          {activeTab === 'vendors' ? (
            <button
              onClick={handleOpenCreateVendor}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#72B0AB]" /> Onboard Vendor
            </button>
          ) : (
            <button
              onClick={() => {
                setDeliveryModalError(null);
                setDeliveryFile(null);
                setIsDeliveryModalOpen(true);
              }}
              className="px-4 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] border border-[#A78D78]/30 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#72B0AB]" /> Record Delivery Challan
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[#A78D78]/30 pb-3">
        <button
          onClick={() => setActiveTab('vendors')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'vendors'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#E1D4C2]/30'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Vendor Directory ({contractors.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('deliveries')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'deliveries'
              ? 'bg-[#053229] text-[#E1D4C2] shadow-xs'
              : 'bg-white border border-[#A78D78]/30 text-[#355E58] hover:bg-[#E1D4C2]/30'
          }`}
        >
          <PackageCheck className="w-3.5 h-3.5" />
          <span>Material Delivery Logs ({deliveries.length})</span>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24 text-xs font-mono font-bold text-[#355E58]">
          <Clock className="w-5 h-5 animate-spin mr-2 text-[#72B0AB]" /> Synchronizing Procurement Engine...
        </div>
      ) : activeTab === 'vendors' ? (
        /* Vendors Directory */
        <div className="bg-white border border-[#A78D78]/30 rounded-2xl shadow-xs overflow-hidden space-y-4 p-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 text-[#355E58] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search vendor name, contact person, or phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-[#E1D4C2]/20 border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
              />
            </div>

            <select
              value={selectedTrade}
              onChange={(e) => setSelectedTrade(e.target.value)}
              className="w-full sm:w-auto px-3 py-1.5 bg-[#E1D4C2]/20 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
            >
              <option value="all">All Trade Disciplines</option>
              <option value="Civil & RCC">Civil & RCC</option>
              <option value="Carpentry & Millwork">Carpentry & Millwork</option>
              <option value="Electrical & Automation">Electrical & Automation</option>
              <option value="Plumbing & Sanitation">Plumbing & Sanitation</option>
              <option value="HVAC">HVAC</option>
              <option value="Stone & Marble">Stone & Marble</option>
              <option value="Finishing & Paint">Finishing & Paint</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#E1D4C2]/40 border-b border-[#A78D78]/30 text-[#355E58] font-mono uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3 px-4">Contractor / Firm</th>
                  <th className="py-3 px-4">Trade Category</th>
                  <th className="py-3 px-4">Contact Info</th>
                  <th className="py-3 px-4">GSTIN</th>
                  <th className="py-3 px-4">Performance Rating</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#A78D78]/15">
                {filteredContractors.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-xs text-[#355E58]">
                      No contractors or vendors found matching your filter.
                    </td>
                  </tr>
                ) : (
                  filteredContractors.map((c) => (
                    <tr key={c.id} className="hover:bg-[#E1D4C2]/15 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#053229] text-sm">{c.contractor_name}</div>
                        <div className="text-[11px] text-[#355E58]">{c.contact_person || 'No representative named'}</div>
                      </td>

                      <td className="py-3 px-4">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#053229] text-[#E1D4C2]">
                          {c.trade_type}
                        </span>
                      </td>

                      <td className="py-3 px-4 space-y-0.5 font-mono text-[11px] text-[#355E58]">
                        <div className="flex items-center gap-1">
                          <Phone className="w-3 h-3 text-[#A78D78]" /> {c.phone}
                        </div>
                        {c.email && (
                          <div className="flex items-center gap-1">
                            <Mail className="w-3 h-3 text-[#A78D78]" /> {c.email}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 font-mono text-[11px] text-[#355E58]">
                        {c.gstin || <span className="text-[#A78D78]/50">Unregistered</span>}
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1 font-bold text-[#053229]">
                          <Star className="w-3.5 h-3.5 fill-[#B89D47] text-[#B89D47]" />
                          <span>{Number(c.rating).toFixed(1)}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-center">
                        <button
                          onClick={() => handleToggleVendorStatus(c)}
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase transition-all cursor-pointer ${
                            c.is_active
                              ? 'bg-[#BCDDDC]/50 text-[#053229] border border-[#72B0AB]'
                              : 'bg-[#FDC1B4] text-[#FE9179] border border-[#FE9179]'
                          }`}
                        >
                          {c.is_active ? 'Active' : 'Suspended'}
                        </button>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => handleOpenEditVendor(c)}
                          className="p-1.5 rounded-lg hover:bg-[#E1D4C2]/50 text-[#355E58] hover:text-[#053229] transition-colors cursor-pointer"
                          title="Edit Contractor"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Material Deliveries */
        <div className="bg-white border border-[#A78D78]/30 rounded-2xl shadow-xs overflow-hidden p-4 space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#E1D4C2]/40 border-b border-[#A78D78]/30 text-[#355E58] font-mono uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3 px-4">Challan Ref</th>
                  <th className="py-3 px-4">Project</th>
                  <th className="py-3 px-4">Supplier / Vendor</th>
                  <th className="py-3 px-4">Material & Qty</th>
                  <th className="py-3 px-4">Delivery Date</th>
                  <th className="py-3 px-4">QC Clearance</th>
                  <th className="py-3 px-4 text-right">Receipt Sheet</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#A78D78]/15">
                {deliveries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-xs text-[#355E58]">
                      No site deliveries logged yet. Click &quot;Record Delivery Challan&quot; to register material arrival.
                    </td>
                  </tr>
                ) : (
                  deliveries.map((del) => (
                    <tr key={del.id} className="hover:bg-[#E1D4C2]/15 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-[#053229]">{del.challan_number}</td>

                      <td className="py-3 px-4">
                        <span className="font-mono text-[10px] font-bold text-[#355E58] bg-[#E1D4C2]/50 px-1.5 py-0.5 rounded">
                          {del.project?.project_code || 'PRJ'}
                        </span>
                        <div className="font-semibold text-zinc-900 mt-0.5">{del.project?.project_name || 'Commission'}</div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-bold text-[#053229]">{del.supplier_name || del.vendor_name}</div>
                        {del.contractor?.contractor_name && (
                          <div className="text-[10px] text-[#355E58]">Via: {del.contractor.contractor_name}</div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#053229]">{del.material_name || del.material_description}</div>
                        <div className="font-mono text-[11px] text-[#A78D78]">
                          {del.quantity_received} {del.unit}
                        </div>
                      </td>

                      <td className="py-3 px-4 font-mono text-[11px] text-[#355E58]">{del.delivery_date}</td>

                      <td className="py-3 px-4">
                        {del.is_qc_passed ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold text-[10px] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3 h-3" /> QC Approved
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-700 font-bold text-[10px] bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                            <XCircle className="w-3 h-3" /> QC Rejected
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right">
                        {del.challan_photo_url ? (
                          <a
                            href={del.challan_photo_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#053229] hover:underline"
                          >
                            <FileText className="w-3.5 h-3.5 text-[#72B0AB]" /> View
                          </a>
                        ) : (
                          <span className="text-[#355E58]/40">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Vendor Create/Edit Modal */}
      {isVendorModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <h3 className="font-bold text-[#053229] text-base">
                {editingVendor ? 'Edit Vendor / Contractor Record' : 'Onboard New Vendor / Contractor'}
              </h3>
              <button onClick={() => setIsVendorModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {vendorModalError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{vendorModalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveVendor} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Firm / Trade Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Paramount Millworks"
                    value={vendorForm.contractor_name}
                    onChange={(e) => setVendorForm({ ...vendorForm, contractor_name: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none focus:ring-1 focus:ring-[#72B0AB]"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Trade Discipline</label>
                  <select
                    value={vendorForm.trade_type}
                    onChange={(e) => setVendorForm({ ...vendorForm, trade_type: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="Civil & RCC">Civil & RCC</option>
                    <option value="Carpentry & Millwork">Carpentry & Millwork</option>
                    <option value="Electrical & Automation">Electrical & Automation</option>
                    <option value="Plumbing & Sanitation">Plumbing & Sanitation</option>
                    <option value="HVAC">HVAC</option>
                    <option value="Stone & Marble">Stone & Marble</option>
                    <option value="Finishing & Paint">Finishing & Paint</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Contact Person</label>
                  <input
                    type="text"
                    placeholder="e.g. Suresh Sharma"
                    value={vendorForm.contact_person}
                    onChange={(e) => setVendorForm({ ...vendorForm, contact_person: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Direct Phone</label>
                  <input
                    type="text"
                    required
                    placeholder="+91 98765 43210"
                    value={vendorForm.phone}
                    onChange={(e) => setVendorForm({ ...vendorForm, phone: e.target.value })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Email</label>
                  <input
                    type="email"
                    placeholder="vendor@firm.com"
                    value={vendorForm.email}
                    onChange={(e) => setVendorForm({ ...vendorForm, email: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">GSTIN (Optional)</label>
                  <input
                    type="text"
                    placeholder="27AAAAA0000A1Z5"
                    value={vendorForm.gstin}
                    onChange={(e) => setVendorForm({ ...vendorForm, gstin: e.target.value })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Internal Rating (1.0 to 5.0)</label>
                <input
                  type="number"
                  step="0.1"
                  min="1"
                  max="5"
                  value={vendorForm.rating}
                  onChange={(e) => setVendorForm({ ...vendorForm, rating: Number(e.target.value) })}
                  className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsVendorModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#E1D4C2]/30 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={vendorSaving}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {vendorSaving && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>{editingVendor ? 'Save Changes' : 'Confirm Registration'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delivery Modal */}
      {isDeliveryModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#053229]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#A78D78]/30 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#A78D78]/20 pb-3">
              <h3 className="font-bold text-[#053229] text-base">Record Inward Delivery Challan</h3>
              <button onClick={() => setIsDeliveryModalOpen(false)} className="text-[#355E58] hover:text-[#053229]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {deliveryModalError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{deliveryModalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveDelivery} className="space-y-3.5">
              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Assign Project</label>
                <select
                  value={deliveryForm.project_id || projects[0]?.id || ''}
                  onChange={(e) => setDeliveryForm({ ...deliveryForm, project_id: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] bg-white focus:outline-none"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.project_code} • {p.project_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Challan Number</label>
                  <input
                    type="text"
                    required
                    placeholder="CH-1221222"
                    value={deliveryForm.challan_number}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, challan_number: e.target.value })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Supplier / Vendor Name</label>
                  <input
                    type="text"
                    required
                    placeholder="croda chemicals 2"
                    value={deliveryForm.supplier_name}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, supplier_name: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Material Name</label>
                  <input
                    type="text"
                    required
                    placeholder="opc 43"
                    value={deliveryForm.material_name}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, material_name: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-semibold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Unit</label>
                  <select
                    value={deliveryForm.unit}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, unit: e.target.value })}
                    className="w-full mt-1 px-2.5 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] bg-white focus:outline-none"
                  >
                    <option value="bags">Bags</option>
                    <option value="sqft">Sq. Ft.</option>
                    <option value="rft">R. Ft.</option>
                    <option value="ton">Ton</option>
                    <option value="nos">Nos</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Quantity Received</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={deliveryForm.quantity_received}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, quantity_received: Number(e.target.value) })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#053229] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">Delivery Date</label>
                  <input
                    type="date"
                    required
                    value={deliveryForm.delivery_date}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, delivery_date: e.target.value })}
                    className="w-full mt-1 px-3 py-2 font-mono border border-[#A78D78]/30 rounded-xl text-xs text-[#053229] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase font-bold text-[#355E58]">
                  Attach Challan Copy / Photo (Uses site-logs storage)
                </label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) setDeliveryFile(e.target.files[0]);
                  }}
                  className="w-full mt-1 text-xs text-[#355E58] file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#053229] file:text-[#E1D4C2] cursor-pointer"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#A78D78]/20">
                <button
                  type="button"
                  onClick={() => setIsDeliveryModalOpen(false)}
                  className="px-4 py-2 border border-[#A78D78]/30 rounded-xl text-xs font-bold text-[#355E58] hover:bg-[#E1D4C2]/30 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deliveryUploading}
                  className="px-5 py-2 bg-[#053229] hover:bg-[#355E58] text-[#E1D4C2] rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50"
                >
                  {deliveryUploading && <Loader2 className="w-4 h-4 animate-spin text-[#72B0AB]" />}
                  <span>Save Delivery</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}