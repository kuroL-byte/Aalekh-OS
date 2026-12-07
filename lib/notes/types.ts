export type NoteType =
  | 'MOM'
  | 'Site'
  | 'Client'
  | 'Vendor'
  | 'Design'
  | 'Finance'
  | 'Blocker';

export type NoteVisibility = 'private' | 'team' | 'project';

export type NoteSmartView = 'all' | 'pinned' | 'mine' | 'shared';

export type NoteColorKey =
  | 'default'
  | 'coral'
  | 'peach'
  | 'sand'
  | 'mint'
  | 'powder'
  | 'lavender'
  | 'mist';

export const NOTE_COLORS: NoteColorKey[] = [
  'default',
  'coral',
  'peach',
  'sand',
  'mint',
  'powder',
  'lavender',
  'mist',
];

export const NOTE_COLOR_CONFIG: Record<
  NoteColorKey,
  {
    label: string;
    swatch: string;
    lightBg: string;
    darkBg: string;
    borderLight: string;
    borderDark: string;
  }
> = {
  default: {
    label: 'Default White',
    swatch: '#FFFFFF',
    lightBg: '#FFFFFF',
    darkBg: '#102236',
    borderLight: '#D8E4F0',
    borderDark: '#1E3A5F',
  },
  coral: {
    label: 'Coral',
    swatch: '#F9D6D2',
    lightBg: '#FDF0EE',
    darkBg: '#3A1E20',
    borderLight: '#F1C1BC',
    borderDark: '#5E3033',
  },
  peach: {
    label: 'Peach',
    swatch: '#FDE4C4',
    lightBg: '#FEF5E8',
    darkBg: '#3A2816',
    borderLight: '#F3CFA0',
    borderDark: '#5E4224',
  },
  sand: {
    label: 'Sand',
    swatch: '#FBF1B8',
    lightBg: '#FEFBE6',
    darkBg: '#373114',
    borderLight: '#EFE092',
    borderDark: '#5A4F22',
  },
  mint: {
    label: 'Mint',
    swatch: '#D2F2DF',
    lightBg: '#EEFAF2',
    darkBg: '#153328',
    borderLight: '#ADE2C3',
    borderDark: '#235643',
  },
  powder: {
    label: 'Powder Blue',
    swatch: '#D5E9FA',
    lightBg: '#EDF6FD',
    darkBg: '#162C46',
    borderLight: '#B0D2F2',
    borderDark: '#264B73',
  },
  lavender: {
    label: 'Lavender',
    swatch: '#E7DCFA',
    lightBg: '#F6F1FD',
    darkBg: '#291E40',
    borderLight: '#CEB9F2',
    borderDark: '#44326B',
  },
  mist: {
    label: 'Mist',
    swatch: '#E2E9F0',
    lightBg: '#F3F6FA',
    darkBg: '#1D2733',
    borderLight: '#C5D3E0',
    borderDark: '#304154',
  },
};

export type NoteLinkEntityType =
  | 'project'
  | 'vendor'
  | 'client'
  | 'task'
  | 'gfc_revision'
  | 'note';

export interface TipTapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  text?: string;
}

export interface NoteRecord {
  id: string;
  owner_id: string;
  owner_name: string;
  title: string;
  note_type: NoteType;
  visibility: NoteVisibility;
  is_pinned: boolean;
  is_archived: boolean;
  project_id: string | null;
  project_name: string | null;
  content_json: TipTapNode;
  content_text: string;
  created_at: string;
  updated_at: string;
  tags?: string[];
  color?: NoteColorKey;
}

export interface NoteListItem {
  id: string;
  owner_id: string;
  owner_name: string;
  title: string;
  note_type: NoteType;
  visibility: NoteVisibility;
  is_pinned: boolean;
  project_id: string | null;
  project_name: string | null;
  content_text: string;
  created_at: string;
  updated_at: string;
  tags: string[];
  color?: NoteColorKey;
}

export interface NoteLinkRecord {
  id: string;
  note_id: string;
  entity_type: NoteLinkEntityType;
  entity_id: string;
  entity_label: string;
  entity_meta?: Record<string, unknown>;
  created_at: string;
}

export interface NoteActionItemRecord {
  id: string;
  note_id: string;
  item_key: string;
  title: string;
  is_completed: boolean;
  assignee_id: string | null;
  assignee_name: string | null;
  due_date: string | null;
  task_id: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface NoteAttachmentRecord {
  id: string;
  note_id: string;
  uploaded_by: string;
  kind: 'photo' | 'voice' | 'file';
  file_name: string;
  mime_type: string;
  byte_size: number;
  storage_path: string;
  public_url: string | null;
  created_at: string;
}

export interface NoteVersionRecord {
  id: string;
  note_id: string;
  editor_id: string;
  editor_name: string;
  title: string;
  content_json: TipTapNode;
  content_text: string;
  created_at: string;
}

export interface NoteActivityLogRecord {
  id: string;
  note_id: string;
  actor_id: string | null;
  actor_name: string;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface NotesCountsSummary {
  all: number;
  pinned: number;
  mine: number;
  shared: number;
  byType: Record<NoteType, number>;
}

export interface StudioStaffOption {
  id: string;
  full_name: string;
  email: string;
  department: string;
}

export interface ProjectReferenceOption {
  id: string;
  project_code: string;
  project_name: string;
  company_name: string;
  status: string;
}

export interface LinkableEntityOption {
  entity_type: NoteLinkEntityType;
  entity_id: string;
  entity_label: string;
  sublabel?: string;
}

export const NOTE_TYPE_CONFIG: Record<
  NoteType,
  { label: string; color: string; bgSoft: string; textHex: string; description: string }
> = {
  MOM: {
    label: 'MOM',
    color: 'var(--cat-mom, #0284C7)',
    bgSoft: 'rgba(2, 132, 199, 0.12)',
    textHex: '#0284C7',
    description: 'Minutes of Meeting & review sign-offs',
  },
  Site: {
    label: 'Site',
    color: 'var(--cat-site, #D97706)',
    bgSoft: 'rgba(217, 119, 6, 0.14)',
    textHex: '#D97706',
    description: 'Site inspection, measurements & snag walks',
  },
  Client: {
    label: 'Client',
    color: 'var(--cat-client, #7C3AED)',
    bgSoft: 'rgba(124, 58, 237, 0.12)',
    textHex: '#7C3AED',
    description: 'Client briefs, approvals & scope changes',
  },
  Vendor: {
    label: 'Vendor',
    color: 'var(--cat-vendor, #DB2777)',
    bgSoft: 'rgba(219, 39, 119, 0.14)',
    textHex: '#DB2777',
    description: 'Contractor quotes, mockups & lead times',
  },
  Design: {
    label: 'Design',
    color: 'var(--cat-design, #16A34A)',
    bgSoft: 'rgba(22, 163, 74, 0.14)',
    textHex: '#16A34A',
    description: 'Concept, GFC coordination & finishes',
  },
  Finance: {
    label: 'Finance',
    color: 'var(--cat-finance, #0D9488)',
    bgSoft: 'rgba(13, 148, 136, 0.14)',
    textHex: '#0D9488',
    description: 'BOQ deltas, RA bills & variation notes',
  },
  Blocker: {
    label: 'Blocker',
    color: 'var(--cat-blocker, #DC2626)',
    bgSoft: 'rgba(220, 38, 38, 0.12)',
    textHex: '#DC2626',
    description: 'Escalations, RFIs & stop-work risks',
  },
};

export const NOTE_TYPES: NoteType[] = [
  'MOM',
  'Site',
  'Client',
  'Vendor',
  'Design',
  'Finance',
  'Blocker',
];

export const EMPTY_COUNTS: NotesCountsSummary = {
  all: 0,
  pinned: 0,
  mine: 0,
  shared: 0,
  byType: {
    MOM: 0,
    Site: 0,
    Client: 0,
    Vendor: 0,
    Design: 0,
    Finance: 0,
    Blocker: 0,
  },
};

export function extractActionItemsFromTipTap(doc: TipTapNode | null | undefined): Array<{
  item_key: string;
  title: string;
  is_completed: boolean;
  sort_order: number;
}> {
  const results: Array<{
    item_key: string;
    title: string;
    is_completed: boolean;
    sort_order: number;
  }> = [];
  if (!doc || !Array.isArray(doc.content)) return results;

  const extractText = (node: TipTapNode): string => {
    if (node.type === 'mention') {
      const label = String(node.attrs?.label || node.attrs?.id || '');
      return label ? `@${label}` : '';
    }
    if (typeof node.text === 'string') return node.text;
    if (!Array.isArray(node.content)) return '';
    return node.content.map(extractText).join('');
  };

  const slugCounts = new Map<string, number>();

  const walk = (node: TipTapNode) => {
    if (node.type === 'taskItem') {
      const textParts: string[] = [];
      (node.content || []).forEach((child) => {
        if (child.type !== 'taskList') {
          const line = extractText(child).trim();
          if (line) textParts.push(line);
        }
      });
      const title = textParts.join(' ').trim();
      if (title) {
        const baseSlug = title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 48) || 'task';
        const seen = (slugCounts.get(baseSlug) || 0) + 1;
        slugCounts.set(baseSlug, seen);
        results.push({
          item_key: `${baseSlug}-${seen}`,
          title,
          is_completed: Boolean(node.attrs?.checked),
          sort_order: results.length,
        });
      }
    }
    if (Array.isArray(node.content)) {
      node.content.forEach(walk);
    }
  };

  walk(doc);
  return results;
}

export function extractPlainTextFromTipTap(doc: TipTapNode | null | undefined): string {
  if (!doc) return '';
  const chunks: string[] = [];
  const walk = (node: TipTapNode) => {
    if (node.type === 'mention') {
      const label = String(node.attrs?.label || node.attrs?.id || '');
      if (label) chunks.push(`@${label}`);
      return;
    }
    if (node.type === 'audioAttachment') {
      const title = String(node.attrs?.title || '').trim();
      const transcript = String(node.attrs?.transcript || '').trim();
      if (title) chunks.push(title);
      if (transcript) chunks.push(transcript);
      chunks.push(' ');
      return;
    }
    if (typeof node.text === 'string') {
      chunks.push(node.text);
      return;
    }
    if (Array.isArray(node.content)) {
      node.content.forEach(walk);
      if (['paragraph', 'heading', 'taskItem', 'listItem', 'tableRow'].includes(node.type)) {
        chunks.push(' ');
      }
    }
  };
  walk(doc);
  return chunks.join('').replace(/\s+/g, ' ').trim();
}
