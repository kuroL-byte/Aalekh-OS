import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import {
  formatMilestonesAsBullets,
  MilestoneActivityLog,
  normalizeLegacyNextSteps,
  ProjectMeetingItem,
  ProjectMilestoneItem,
} from '@/lib/projectMilestones';

export interface ProjectExtendedDetails {
  id: string;
  project_name?: string;
  company_name?: string;
  principal_architect?: string;
  team_members?: string[];
  description?: string;
  notes?: string;
  next_steps?: string;
  milestones?: ProjectMilestoneItem[];
  milestone_logs?: MilestoneActivityLog[];
  scheduled_meetings?: ProjectMeetingItem[];
  meeting_notes?: string;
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
    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get('projectId');
    const all = await readAllDetails();

    if (projectId) {
      const existing = all[projectId];
      const normalizedMilestones = normalizeLegacyNextSteps(
        existing?.next_steps,
        existing?.milestones
      );
      const details: ProjectExtendedDetails = existing
        ? {
            ...existing,
            milestones: normalizedMilestones,
            milestone_logs: Array.isArray(existing.milestone_logs) ? existing.milestone_logs : [],
            scheduled_meetings: Array.isArray(existing.scheduled_meetings)
              ? existing.scheduled_meetings
              : [],
          }
        : {
            id: projectId,
            principal_architect: '',
            team_members: [],
            description: '',
            notes: '',
            next_steps: '',
            milestones: [],
            milestone_logs: [],
            scheduled_meetings: [],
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

    const all = await readAllDetails();
    const existing = all[projectId] || { id: projectId };

    const incomingMilestones = Array.isArray(details?.milestones)
      ? (details.milestones as ProjectMilestoneItem[])
      : normalizeLegacyNextSteps(
          details?.next_steps ?? existing.next_steps,
          existing.milestones
        );

    const syncedNextSteps =
      Array.isArray(details?.milestones) || Array.isArray(existing.milestones)
        ? formatMilestonesAsBullets(incomingMilestones)
        : details?.next_steps ?? existing.next_steps ?? '';

    const updated: ProjectExtendedDetails = {
      ...existing,
      ...details,
      id: projectId,
      milestones: incomingMilestones,
      milestone_logs: Array.isArray(details?.milestone_logs)
        ? details.milestone_logs
        : existing.milestone_logs || [],
      scheduled_meetings: Array.isArray(details?.scheduled_meetings)
        ? details.scheduled_meetings
        : existing.scheduled_meetings || [],
      next_steps: syncedNextSteps,
      updated_at: new Date().toISOString(),
      updated_by: updatedBy || existing.updated_by || 'system',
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
