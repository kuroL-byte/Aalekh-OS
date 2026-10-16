import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export interface ProjectExtendedDetails {
  id: string;
  principal_architect?: string;
  team_members?: string[];
  description?: string;
  notes?: string;
  next_steps?: string;
  meeting_notes?: string;
  permissions?: {
    can_edit_users?: string[];
    can_view_users?: string[];
  };
  updated_at?: string;
  updated_by?: string;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'project_details.json');

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({}, null, 2), 'utf8');
  }
}

function readAllDetails(): Record<string, ProjectExtendedDetails> {
  ensureDataFile();
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(raw || '{}');
  } catch (e) {
    console.error('Error reading project_details.json:', e);
    return {};
  }
}

function writeAllDetails(data: Record<string, ProjectExtendedDetails>) {
  ensureDataFile();
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get('projectId');
    const all = readAllDetails();

    if (projectId) {
      const details = all[projectId] || {
        id: projectId,
        principal_architect: '',
        team_members: [],
        description: '',
        notes: '',
        next_steps: '',
        meeting_notes: '',
        permissions: {
          can_edit_users: [],
          can_view_users: [],
        },
        updated_at: new Date().toISOString(),
      };
      return NextResponse.json({ success: true, details });
    }

    return NextResponse.json({ success: true, allDetails: all });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch project details' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { projectId, details, updatedBy } = body;

    if (!projectId) {
      return NextResponse.json(
        { success: false, error: 'Project ID is required' },
        { status: 400 }
      );
    }

    const all = readAllDetails();
    const existing = all[projectId] || { id: projectId };

    const updated: ProjectExtendedDetails = {
      ...existing,
      ...details,
      id: projectId,
      updated_at: new Date().toISOString(),
      updated_by: updatedBy || existing.updated_by || 'system',
    };

    all[projectId] = updated;
    writeAllDetails(all);

    return NextResponse.json({ success: true, details: updated });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to save project details' },
      { status: 500 }
    );
  }
}
