'use client';

import React, { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  Activity,
  Check,
  CheckSquare,
  Download,
  History,
  Link2,
  Loader2,
  Paperclip,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  LinkableEntityOption,
  NoteActionItemRecord,
  NoteActivityLogRecord,
  NoteAttachmentRecord,
  NoteLinkEntityType,
  NoteLinkRecord,
  NoteListItem,
  NoteVersionRecord,
  StudioStaffOption,
} from '@/lib/notes/types';
import {
  fetchLinkableEntitiesByType,
  formatRelativeMonoTime,
} from '@/lib/notes/clientData';

interface NotesContextPanelProps {
  supabase: SupabaseClient;
  noteId: string;
  links: NoteLinkRecord[];
  actionItems: NoteActionItemRecord[];
  attachments: NoteAttachmentRecord[];
  backlinks: NoteListItem[];
  versions: NoteVersionRecord[];
  activityLogs: NoteActivityLogRecord[];
  staff: StudioStaffOption[];
  onAddLink: (entity: LinkableEntityOption) => Promise<void>;
  onRemoveLink: (linkId: string) => Promise<void>;
  onUpdateActionItem: (
    itemId: string,
    patch: {
      assignee_id?: string | null;
      assignee_name?: string | null;
      due_date?: string | null;
      is_completed?: boolean;
    }
  ) => Promise<void>;
  onCreateTaskFromActionItem: (item: NoteActionItemRecord) => Promise<void>;
  onRestoreVersion: (versionId: string) => Promise<void>;
  onSelectBacklink: (noteId: string) => void;
  onCloseMobile?: () => void;
}

const ENTITY_TYPE_OPTIONS: Array<{ value: NoteLinkEntityType; label: string }> = [
  { value: 'project', label: 'Project' },
  { value: 'vendor', label: 'Vendor' },
  { value: 'client', label: 'Client' },
  { value: 'task', label: 'Task' },
  { value: 'gfc_revision', label: 'GFC Revision' },
  { value: 'note', label: 'Note' },
];

export default function NotesContextPanel({
  supabase,
  links,
  actionItems,
  attachments,
  backlinks,
  versions,
  activityLogs,
  staff,
  onAddLink,
  onRemoveLink,
  onUpdateActionItem,
  onCreateTaskFromActionItem,
  onRestoreVersion,
  onSelectBacklink,
  onCloseMobile,
}: NotesContextPanelProps) {
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [selectedEntityType, setSelectedEntityType] =
    useState<NoteLinkEntityType>('project');
  const [linkOptions, setLinkOptions] = useState<LinkableEntityOption[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [linkSearch, setLinkSearch] = useState('');
  const [creatingTaskId, setCreatingTaskId] = useState<string | null>(null);
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<
    'context' | 'versions' | 'activity'
  >('context');

  const openLinkPicker = async (entityType: NoteLinkEntityType) => {
    setSelectedEntityType(entityType);
    setLinkModalOpen(true);
    setLoadingLinks(true);
    try {
      const rows = await fetchLinkableEntitiesByType(supabase, entityType);
      setLinkOptions(rows);
    } finally {
      setLoadingLinks(false);
    }
  };

  const filteredOptions = linkOptions.filter(
    (o) =>
      !linkSearch.trim() ||
      o.entity_label.toLowerCase().includes(linkSearch.toLowerCase()) ||
      (o.sublabel || '').toLowerCase().includes(linkSearch.toLowerCase())
  );

  return (
    <div className="h-full flex flex-col bg-[#F2F7FC] dark:bg-[#0B1726] border-l border-[#D8E4F0] dark:border-[#1E3A5F] text-[#0F2742] dark:text-[#E6EFEC]">
      {/* Sub-navigation Tabs */}
      <div className="px-3 py-2 border-b border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#FFFFFF] dark:bg-[#102236] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'context', label: 'Context' },
              { id: 'versions', label: `Versions (${versions.length})` },
              { id: 'activity', label: 'Activity' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveSubTab(t.id)}
              className={`min-h-[38px] md:min-h-[28px] px-2.5 py-1 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-colors ${
                activeSubTab === t.id
                  ? 'bg-[#3B82C4] text-white'
                  : 'text-[#476582] hover:text-[#0F2742] dark:hover:text-[#E6EFEC]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden min-h-[44px] min-w-[44px] p-1.5 rounded-[8px] text-[#476582] hover:text-[#0F2742] dark:hover:text-[#E6EFEC] cursor-pointer flex items-center justify-center"
            aria-label="Close context panel"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {activeSubTab === 'context' && (
          <>
            {/* 1. LINKED ENTITIES */}
            <section className="rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#FFFFFF] dark:bg-[#102236] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#476582] flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[#3B82C4]" />
                  Linked Entities ({links.length})
                </span>
                <button
                  type="button"
                  onClick={() => void openLinkPicker(selectedEntityType)}
                  className="min-h-[36px] md:min-h-[24px] px-2 py-0.5 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] hover:border-[#3B82C4] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Link
                </button>
              </div>

              {links.length === 0 ? (
                <p className="text-[11px] text-[#476582]">
                  Link projects, vendors, clients, tasks, or GFC drawings.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {links.map((lk) => (
                    <div
                      key={lk.id}
                      className="px-2.5 py-1.5 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-[9px] uppercase text-[#3B82C4] font-bold block">
                          {lk.entity_type.replace('_', ' ')}
                        </span>
                        <span className="font-medium truncate block">
                          {lk.entity_label}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onRemoveLink(lk.id)}
                        className="p-1 text-[#476582] hover:text-[#D64545] cursor-pointer shrink-0"
                        title="Unlink"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {linkModalOpen && (
                <div className="pt-2 border-t border-[#D8E4F0] dark:border-[#1E3A5F] space-y-2">
                  <div className="flex items-center justify-between gap-1.5">
                    <select
                      value={selectedEntityType}
                      onChange={(e) =>
                        void openLinkPicker(e.target.value as NoteLinkEntityType)
                      }
                      className="px-2 py-1 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] text-base md:text-[11px] font-semibold"
                    >
                      {ENTITY_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setLinkModalOpen(false)}
                      className="text-[11px] text-[#476582] hover:text-[#0F2742] cursor-pointer"
                    >
                      Done
                    </button>
                  </div>

                  <input
                    type="text"
                    value={linkSearch}
                    onChange={(e) => setLinkSearch(e.target.value)}
                    placeholder={`Search ${selectedEntityType}...`}
                    className="w-full px-2.5 py-1.5 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] text-base md:text-xs focus:outline-none"
                  />

                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {loadingLinks ? (
                      <div className="py-2 text-center text-[11px] font-mono text-[#476582]">
                        Loading records...
                      </div>
                    ) : filteredOptions.length === 0 ? (
                      <div className="py-2 text-center text-[11px] text-[#476582]">
                        No matching records.
                      </div>
                    ) : (
                      filteredOptions.slice(0, 20).map((opt) => (
                        <button
                          key={`${opt.entity_type}-${opt.entity_id}`}
                          type="button"
                          onClick={() => {
                            void onAddLink(opt);
                            setLinkModalOpen(false);
                          }}
                          className="w-full px-2 py-1.5 rounded-[6px] text-left text-xs hover:bg-[#3B82C4] hover:text-white cursor-pointer"
                        >
                          <div className="font-medium truncate">{opt.entity_label}</div>
                          {opt.sublabel && (
                            <div className="text-[10px] opacity-70 font-mono truncate">
                              {opt.sublabel}
                            </div>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* 2. ACTION ITEMS */}
            <section className="rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#FFFFFF] dark:bg-[#102236] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#476582] flex items-center gap-1.5">
                  <CheckSquare className="w-3.5 h-3.5 text-[#3B82C4]" />
                  Action Items ({actionItems.length})
                </span>
              </div>

              {actionItems.length === 0 ? (
                <p className="text-[11px] text-[#476582]">
                  Add a <code className="font-mono">/checklist</code> inside the note to extract actionable tasks automatically.
                </p>
              ) : (
                <div className="space-y-2">
                  {actionItems.map((item) => {
                    const isCreating = creatingTaskId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] space-y-2"
                      >
                        <div className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            checked={item.is_completed}
                            onChange={(e) =>
                              void onUpdateActionItem(item.id, {
                                is_completed: e.target.checked,
                              })
                            }
                            className="mt-0.5 rounded border-[#D8E4F0] cursor-pointer"
                          />
                          <span
                            className={`text-xs font-medium leading-snug ${
                              item.is_completed ? 'line-through text-[#476582]' : ''
                            }`}
                          >
                            {item.title}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <select
                            value={item.assignee_id || ''}
                            onChange={(e) => {
                              const picked = staff.find((s) => s.id === e.target.value);
                              void onUpdateActionItem(item.id, {
                                assignee_id: picked ? picked.id : null,
                                assignee_name: picked ? picked.full_name : null,
                              });
                            }}
                            aria-label="Assignee"
                            className="px-2 py-1 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] text-base md:text-[11px]"
                          >
                            <option value="">Assign staff...</option>
                            {staff.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.full_name}
                              </option>
                            ))}
                          </select>

                          <input
                            type="date"
                            value={item.due_date || ''}
                            onChange={(e) =>
                              void onUpdateActionItem(item.id, {
                                due_date: e.target.value || null,
                              })
                            }
                            aria-label="Due date"
                            className="px-2 py-1 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] font-mono text-base md:text-[11px]"
                          />
                        </div>

                        <div className="flex items-center justify-between pt-0.5">
                          {item.task_id ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[#3B82C4]/15 text-[#1E4E79] dark:text-[#60A5FA] font-mono text-[10px] font-bold">
                              <Check className="w-3 h-3" /> Task Created
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={isCreating}
                              onClick={async () => {
                                setCreatingTaskId(item.id);
                                try {
                                  await onCreateTaskFromActionItem(item);
                                } finally {
                                  setCreatingTaskId(null);
                                }
                              }}
                              className="min-h-[38px] md:min-h-[26px] px-2.5 py-1 rounded-[6px] bg-[#3B82C4] hover:bg-[#2E6DA4] text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              {isCreating ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Plus className="w-3 h-3 text-[#3B82C4]" />
                              )}
                              <span>Create task</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 3. ATTACHMENTS */}
            <section className="rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#FFFFFF] dark:bg-[#102236] p-3 space-y-2.5">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#476582] flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5 text-[#C8A15A]" />
                Attachments ({attachments.length})
              </span>

              {attachments.length === 0 ? (
                <p className="text-[11px] text-[#476582]">
                  Use <code className="font-mono">/photo</code> or{' '}
                  <code className="font-mono">/voice</code> to attach field media.
                </p>
              ) : (
                <div className="space-y-2">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="p-2 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] space-y-1.5"
                    >
                      {att.kind === 'photo' && att.public_url && (
                        <a
                          href={att.public_url}
                          target="_blank"
                          rel="noreferrer"
                          className="block rounded-[6px] overflow-hidden border border-[#D8E4F0] dark:border-[#1E3A5F] max-h-32"
                        >
                          <img
                            src={att.public_url}
                            alt={att.file_name}
                            loading="lazy"
                            className="w-full h-28 object-cover"
                          />
                        </a>
                      )}
                      {att.kind === 'voice' && att.public_url && (
                        <audio controls src={att.public_url} className="w-full h-8" />
                      )}
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-medium">{att.file_name}</span>
                        {att.public_url && (
                          <a
                            href={att.public_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[10px] text-[#1E4E79] dark:text-[#60A5FA] hover:underline shrink-0"
                          >
                            <Download className="w-3 h-3" /> Open
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 4. BACKLINKS */}
            <section className="rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#FFFFFF] dark:bg-[#102236] p-3 space-y-2">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#476582]">
                Backlinks &amp; Related Notes ({backlinks.length})
              </span>
              {backlinks.length === 0 ? (
                <p className="text-[11px] text-[#476582]">
                  No related notes linked to this project or document yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {backlinks.map((bl) => (
                    <button
                      key={bl.id}
                      type="button"
                      onClick={() => onSelectBacklink(bl.id)}
                      className="w-full px-2.5 py-2 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-[#F2F7FC] dark:bg-[#0B1726] hover:border-[#3B82C4] text-left cursor-pointer"
                    >
                      <div className="text-xs font-semibold truncate">{bl.title}</div>
                      <div className="text-[10px] font-mono text-[#476582]">
                        {bl.note_type} · {formatRelativeMonoTime(bl.updated_at)}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {activeSubTab === 'versions' && (
          <section className="space-y-2">
            <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#476582] flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-[#3B82C4]" />
              Version Snapshots ({versions.length})
            </div>
            {versions.length === 0 ? (
              <div className="p-4 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] text-xs text-[#476582]">
                Snapshots are saved automatically as edits accumulate.
              </div>
            ) : (
              versions.map((ver) => (
                <div
                  key={ver.id}
                  className="p-3 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">
                      {ver.editor_name || 'Editor'}
                    </span>
                    <span className="font-mono text-[10px] text-[#476582]">
                      {new Date(ver.created_at).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#476582] line-clamp-2">
                    {ver.content_text || ver.title}
                  </p>
                  <button
                    type="button"
                    disabled={restoringVersionId === ver.id}
                    onClick={async () => {
                      setRestoringVersionId(ver.id);
                      try {
                        await onRestoreVersion(ver.id);
                      } finally {
                        setRestoringVersionId(null);
                      }
                    }}
                    className="min-h-[36px] md:min-h-[26px] px-2.5 py-1 rounded-[6px] border border-[#D8E4F0] dark:border-[#1E3A5F] hover:bg-[#3B82C4] hover:text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>
                      {restoringVersionId === ver.id ? 'Restoring...' : 'Restore Snapshot'}
                    </span>
                  </button>
                </div>
              ))
            )}
          </section>
        )}

        {activeSubTab === 'activity' && (
          <section className="space-y-2">
            <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#476582] flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-[#3B82C4]" />
              Activity Log ({activityLogs.length})
            </div>
            {activityLogs.length === 0 ? (
              <div className="p-4 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] text-xs text-[#476582]">
                No recorded events yet.
              </div>
            ) : (
              activityLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-2.5 rounded-[8px] border border-[#D8E4F0] dark:border-[#1E3A5F] bg-white dark:bg-[#102236] text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{log.actor_name || 'Studio User'}</span>
                    <span className="font-mono text-[10px] text-[#476582]">
                      {formatRelativeMonoTime(log.created_at)}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#476582] font-mono">
                    {log.action.replace(/_/g, ' ')}
                  </div>
                </div>
              ))
            )}
          </section>
        )}
      </div>
    </div>
  );
}
