import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';
import type {
  MilestoneActivityLog,
  ProjectMeetingItem,
  ProjectMilestoneItem,
  ProjectPlannedTaskItem,
} from '@/lib/projectMilestones';

export interface HrNoteComment {
  id: string;
  author_id?: string | null;
  author_name: string;
  author_role: string;
  content: string;
  created_at: string;
}

export interface HrProjectNote {
  id: string;
  project_id: string;
  content: string;
  author_id?: string | null;
  author_name: string;
  created_at: string;
  updated_at?: string;
  comments: HrNoteComment[];
}

export interface ProjectExtendedDetails {
  id: string;
  project_name?: string;
  company_name?: string;
  principal_architect?: string;
  team_members?: string[];
  description?: string;
  notes?: string;
  next_steps?: string;
  meeting_notes?: string;
  project_start_date?: string | null;
  project_deadline?: string | null;
  highlight_theme?: string | null;
  planned_tasks?: ProjectPlannedTaskItem[];
  milestones?: ProjectMilestoneItem[];
  milestone_logs?: MilestoneActivityLog[];
  scheduled_meetings?: ProjectMeetingItem[];
  hr_notes?: HrProjectNote[];
  segregation?: string;
  permissions?: {
    can_edit_users?: string[];
    can_view_users?: string[];
  };
  updated_at?: string;
  updated_by?: string;
}

const FILE_NAME = 'project_details.json';

async function readAllDetails(): Promise<Record<string, ProjectExtendedDetails>> {
  return readCloudJson<Record<string, ProjectExtendedDetails>>(FILE_NAME, {});
}

async function writeAllDetails(data: Record<string, ProjectExtendedDetails>): Promise<void> {
  return writeCloudJson(FILE_NAME, data);
}

export async function GET(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get('projectId');
    const all = await readAllDetails();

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
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const { projectId, details, updatedBy, appendNote } = body;

    if (!projectId) {
      return NextResponse.json(
        { success: false, error: 'Project ID is required' },
        { status: 400 }
      );
    }

    const all = await readAllDetails();
    const existing = all[projectId] || { id: projectId };
    const safeDetails = details && typeof details === 'object' ? { ...details } : {};

    if (typeof appendNote === 'string' && appendNote.trim()) {
      const prevNotes = typeof existing.notes === 'string' ? existing.notes.trim() : '';
      safeDetails.notes = prevNotes ? `${prevNotes}\n\n${appendNote.trim()}` : appendNote.trim();
    }

    const updated: ProjectExtendedDetails = {
      ...existing,
      ...safeDetails,
      id: projectId,
      updated_at: new Date().toISOString(),
      updated_by: actor.profile.full_name || updatedBy || existing.updated_by || 'system',
    };

    all[projectId] = updated;
    await writeAllDetails(all);

    return NextResponse.json({ success: true, details: updated });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to save project details' },
      { status: 500 }
    );
  }
}
