import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { createClient } from '@supabase/supabase-js';

export interface ScrumSubtask {
  id: string;
  title: string;
  is_completed: boolean;
  assigneeId?: string | null;
  assigneeName?: string | null;
  createdAt: string;
}

export interface ScrumTask {
  id: string;
  projectId: string;
  title: string;
  description?: string;
  category: 'architecture' | 'site' | 'procurement' | 'approvals' | 'commercials' | 'snag';
  status: 'backlog' | 'in_progress' | 'review' | 'blocked' | 'done';
  priority: 'Critical' | 'Urgent' | 'High' | 'Normal' | 'Low';
  storyPoints: number; // 1, 2, 3, 5, 8
  assigneeName: string;
  assigneeRole?: string;
  startDate?: string;
  dueDate?: string;
  startTime?: string;
  endTime?: string;
  blockerReason?: string;
  completedAt?: string;
  createdAt: string;
  subtasks?: ScrumSubtask[];
}

export interface ScrumBlocker {
  id: string;
  projectId: string;
  title: string;
  description?: string;
  severity: 'L1 Critical' | 'High' | 'Medium';
  status: 'active' | 'resolved';
  loggedBy: string;
  loggedAt: string;
  resolvedAt?: string;
  resolutionNotes?: string;
}

export interface ProjectSprintInfo {
  sprintNumber: number;
  sprintName: string;
  sprintGoal: string;
  startDate: string;
  endDate: string;
  status: 'active' | 'completed' | 'planned';
}

export interface ProjectScrumPayload {
  projectId: string;
  sprint: ProjectSprintInfo;
  tasks: ScrumTask[];
  blockers: ScrumBlocker[];
  updatedAt: string;
}

const FILE_NAME = 'project_scrum_data.json';

const getSupabaseAdmin = () => {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://mock.supabase.co',
    process.env.SUPABASE_SERVICE_ROLE_KEY || 'mock-service-key',
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
};

function generateDefaultScrumData(projectId: string, projectName: string = 'Project'): ProjectScrumPayload {
  const now = new Date();
  const startDate = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const endDate = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  return {
    projectId,
    sprint: {
      sprintNumber: 4,
      sprintName: 'Sprint 4: GFC Drawing Release & Structural Execution',
      sprintGoal: `Deliver 100% GFC structural drawings, resolve site MEP snags, and execute turnkey procurement approvals for ${projectName}.`,
      startDate,
      endDate,
      status: 'active',
    },
    tasks: [
      {
        id: `task_${projectId}_1`,
        projectId,
        title: 'Finalize Structural GFC Working Drawings (Floor 1-3)',
        description: 'Coordinated structural details with MEP routing and civil engineering team.',
        category: 'architecture',
        status: 'in_progress',
        priority: 'Critical',
        storyPoints: 5,
        assigneeName: 'Sarang Pramodrao Alandkar',
        assigneeRole: 'Lead Architect',
        dueDate: endDate,
        createdAt: new Date(now.getTime() - 4 * 86400000).toISOString(),
      },
      {
        id: `task_${projectId}_2`,
        projectId,
        title: 'Daily Site Soil Compaction & Reinforcement Audit',
        description: 'Conduct on-site inspection for concrete slab pour readiness.',
        category: 'site',
        status: 'in_progress',
        priority: 'High',
        storyPoints: 3,
        assigneeName: 'Pranil (Site Lead)',
        assigneeRole: 'Site Engineer',
        dueDate: endDate,
        createdAt: new Date(now.getTime() - 3 * 86400000).toISOString(),
      },
      {
        id: `task_${projectId}_3`,
        projectId,
        title: 'Municipal HVAC Ventilation NOC Clearance',
        description: 'Awaiting revised fire safety endorsement from consultant.',
        category: 'approvals',
        status: 'blocked',
        priority: 'Critical',
        storyPoints: 5,
        assigneeName: 'Jayesh (Operations)',
        assigneeRole: 'MD / Operations',
        dueDate: endDate,
        blockerReason: 'Consultant review pending on fire-rated duct dampers',
        createdAt: new Date(now.getTime() - 5 * 86400000).toISOString(),
      },
      {
        id: `task_${projectId}_4`,
        projectId,
        title: 'VRF Air Conditioning Vendor Comparison & BOQ Signoff',
        description: 'Evaluate vendor comparative bids for high-efficiency inverter units.',
        category: 'procurement',
        status: 'review',
        priority: 'High',
        storyPoints: 3,
        assigneeName: 'Minit (Commercials)',
        assigneeRole: 'Procurement Specialist',
        dueDate: endDate,
        createdAt: new Date(now.getTime() - 2 * 86400000).toISOString(),
      },
      {
        id: `task_${projectId}_5`,
        projectId,
        title: 'Architectural Concept Renderings & Material Moodboard',
        description: 'Complete 3D visual renders approved by client executive committee.',
        category: 'architecture',
        status: 'done',
        priority: 'Normal',
        storyPoints: 5,
        assigneeName: 'Sarang Pramodrao Alandkar',
        assigneeRole: 'Lead Architect',
        dueDate: startDate,
        completedAt: new Date(now.getTime() - 2 * 86400000).toISOString(),
        createdAt: new Date(now.getTime() - 7 * 86400000).toISOString(),
      },
      {
        id: `task_${projectId}_6`,
        projectId,
        title: 'Preliminary Site Survey & Topographical Mapping',
        description: 'Verified site boundary lines, benchmark datum, and municipal setbacks.',
        category: 'site',
        status: 'done',
        priority: 'Normal',
        storyPoints: 3,
        assigneeName: 'Pranil (Site Lead)',
        assigneeRole: 'Site Engineer',
        dueDate: startDate,
        completedAt: new Date(now.getTime() - 3 * 86400000).toISOString(),
        createdAt: new Date(now.getTime() - 8 * 86400000).toISOString(),
      },
      {
        id: `task_${projectId}_7`,
        projectId,
        title: 'Custom Millwork & Carpentry Shop Drawings Review',
        description: 'Detailed veneer and joinery drawings for boardroom and executive cabins.',
        category: 'architecture',
        status: 'backlog',
        priority: 'Normal',
        storyPoints: 3,
        assigneeName: 'Sakshi / Akash',
        assigneeRole: 'Junior Architect',
        dueDate: endDate,
        createdAt: new Date().toISOString(),
      },
      {
        id: `task_${projectId}_8`,
        projectId,
        title: 'Lighting Automation & Electrical Single-Line Diagram',
        description: 'Electrical engineer load calculations for DG backup and solar tie-in.',
        category: 'procurement',
        status: 'backlog',
        priority: 'High',
        storyPoints: 2,
        assigneeName: 'Vinay (Engineering)',
        assigneeRole: 'MEP Engineer',
        dueDate: endDate,
        createdAt: new Date().toISOString(),
      },
    ],
    blockers: [
      {
        id: `blocker_${projectId}_1`,
        projectId,
        title: 'Municipal HVAC Ventilation Fire Safety Endorsement Delayed',
        description: 'External consultant delayed fire damper compliance drawing signoff. Basements 1 & 2 ceiling works on temporary hold.',
        severity: 'L1 Critical',
        status: 'active',
        loggedBy: 'Jayesh (MD/CEO)',
        loggedAt: new Date(now.getTime() - 3 * 86400000).toISOString(),
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

async function readAllScrumData(): Promise<Record<string, ProjectScrumPayload>> {
  return readCloudJson<Record<string, ProjectScrumPayload>>(FILE_NAME, {});
}

async function writeAllScrumData(data: Record<string, ProjectScrumPayload>): Promise<void> {
  return writeCloudJson(FILE_NAME, data);
}

function computeScrumMetrics(projectData: ProjectScrumPayload) {
  const totalPoints = projectData.tasks.reduce((sum, t) => sum + (t.storyPoints || 0), 0);
  const completedPoints = projectData.tasks
    .filter((t) => t.status === 'done')
    .reduce((sum, t) => sum + (t.storyPoints || 0), 0);
  const inProgressPoints = projectData.tasks
    .filter((t) => t.status === 'in_progress' || t.status === 'review')
    .reduce((sum, t) => sum + (t.storyPoints || 0), 0);
  const blockedPoints = projectData.tasks
    .filter((t) => t.status === 'blocked')
    .reduce((sum, t) => sum + (t.storyPoints || 0), 0);

  const activeBlockersCount = projectData.blockers.filter((b) => b.status === 'active').length;

  return {
    totalPoints,
    completedPoints,
    inProgressPoints,
    blockedPoints,
    completionPercent: totalPoints > 0 ? Math.round((completedPoints / totalPoints) * 100) : 0,
    activeBlockersCount,
    sprintHealth:
      activeBlockersCount > 0 || blockedPoints > 0
        ? 'At Risk'
        : totalPoints > 0 && completedPoints / totalPoints >= 0.6
        ? 'On Track'
        : 'Needs Focus',
  };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(context.params);
    const projectId = decodeURIComponent(resolvedParams.id);
    const { searchParams } = new URL(req.url);
    const projectName = searchParams.get('projectName') || 'Project';

    const allData = await readAllScrumData();
    let projectData = allData[projectId];

    if (!projectData) {
      projectData = generateDefaultScrumData(projectId, projectName);
      allData[projectId] = projectData;
      await writeAllScrumData(allData);
    }

    // Attempt to merge live Supabase blocker alerts if available
    try {
      const supabase = getSupabaseAdmin();
      const { data: dbBlockers } = await supabase
        .from('blocker_alerts')
        .select('*')
        .eq('project_id', projectId);

      if (dbBlockers && dbBlockers.length > 0) {
        dbBlockers.forEach((dbB: Record<string, unknown>) => {
          const dbId = String(dbB.id || '');
          const dbTitle = String(dbB.title || 'Site Blocker');
          const exists = projectData.blockers.some((b) => b.id === dbId || b.title === dbTitle);
          if (!exists) {
            const rawPriority = String(dbB.priority || '');
            projectData.blockers.unshift({
              id: dbId,
              projectId,
              title: dbTitle,
              description: String(dbB.description || ''),
              severity: rawPriority === 'CRITICAL' || rawPriority === 'Critical' ? 'L1 Critical' : 'High',
              status: dbB.status === 'resolved' ? 'resolved' : 'active',
              loggedBy: String(dbB.created_by || 'Site Team'),
              loggedAt: String(dbB.created_at || new Date().toISOString()),
            });
          }
        });
      }
    } catch {
      // Graceful fallback to cached/stored scrum data
    }

    const metrics = computeScrumMetrics(projectData);

    return NextResponse.json({
      success: true,
      scrumData: projectData,
      metrics,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch project scrum data';
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(context.params);
    const projectId = decodeURIComponent(resolvedParams.id);
    const body = await req.json();
    const { action, task, blocker, sprint, taskUpdate } = body;

    const allData = await readAllScrumData();
    const projectData = allData[projectId] || generateDefaultScrumData(projectId);

    if (action === 'create_task' && task) {
      const rawSubtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
      const normalizedSubtasks: ScrumSubtask[] = rawSubtasks
        .map((st: unknown, idx: number) => {
          if (typeof st === 'string') {
            const title = st.trim();
            return title
              ? {
                  id: `sub_${Date.now()}_${idx}`,
                  title,
                  is_completed: false,
                  createdAt: new Date().toISOString(),
                }
              : null;
          }
          if (st && typeof st === 'object') {
            const obj = st as Record<string, unknown>;
            const title = String(obj.title || '').trim();
            if (!title) return null;
            return {
              id: typeof obj.id === 'string' && obj.id ? obj.id : `sub_${Date.now()}_${idx}`,
              title,
              is_completed: Boolean(obj.is_completed),
              assigneeId: typeof obj.assigneeId === 'string' && obj.assigneeId ? obj.assigneeId : null,
              assigneeName:
                typeof obj.assigneeName === 'string' && obj.assigneeName.trim()
                  ? obj.assigneeName.trim()
                  : null,
              createdAt: new Date().toISOString(),
            };
          }
          return null;
        })
        .filter(Boolean) as ScrumSubtask[];

      const newTask: ScrumTask = {
        id: `task_${projectId}_${Date.now()}`,
        projectId,
        title: task.title,
        description: task.description || '',
        category: task.category || 'architecture',
        status: task.status || 'backlog',
        priority: task.priority || 'Normal',
        storyPoints: Number(task.storyPoints) || 3,
        assigneeName: task.assigneeName || 'Unassigned',
        assigneeRole: task.assigneeRole || '',
        dueDate: task.dueDate || projectData.sprint.endDate,
        createdAt: new Date().toISOString(),
        subtasks: normalizedSubtasks,
      };
      projectData.tasks.unshift(newTask);
    } else if (action === 'update_task_subtasks' && taskUpdate?.taskId) {
      const { taskId, subtaskAction, subtaskTitle, subtaskId, subtaskAssigneeId, subtaskAssigneeName } =
        taskUpdate;
      const cleanAssigneeId =
        typeof subtaskAssigneeId === 'string' && subtaskAssigneeId.trim()
          ? subtaskAssigneeId.trim()
          : null;
      const cleanAssigneeName =
        typeof subtaskAssigneeName === 'string' && subtaskAssigneeName.trim()
          ? subtaskAssigneeName.trim()
          : null;
      projectData.tasks = projectData.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const current = Array.isArray(t.subtasks) ? [...t.subtasks] : [];
        let next = current;
        if (subtaskAction === 'add' && String(subtaskTitle || '').trim()) {
          next = [
            ...current,
            {
              id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              title: String(subtaskTitle).trim(),
              is_completed: false,
              assigneeId: cleanAssigneeId,
              assigneeName: cleanAssigneeName,
              createdAt: new Date().toISOString(),
            },
          ];
        } else if (subtaskAction === 'toggle' && subtaskId) {
          next = current.map((s) =>
            s.id === subtaskId ? { ...s, is_completed: !s.is_completed } : s
          );
        } else if (subtaskAction === 'edit' && subtaskId && String(subtaskTitle || '').trim()) {
          next = current.map((s) =>
            s.id === subtaskId
              ? {
                  ...s,
                  title: String(subtaskTitle).trim(),
                  ...(subtaskAssigneeId !== undefined ? { assigneeId: cleanAssigneeId } : {}),
                  ...(subtaskAssigneeName !== undefined ? { assigneeName: cleanAssigneeName } : {}),
                }
              : s
          );
        } else if (subtaskAction === 'assign' && subtaskId) {
          next = current.map((s) =>
            s.id === subtaskId
              ? { ...s, assigneeId: cleanAssigneeId, assigneeName: cleanAssigneeName }
              : s
          );
        } else if (subtaskAction === 'delete' && subtaskId) {
          next = current.filter((s) => s.id !== subtaskId);
        }
        return { ...t, subtasks: next };
      });
    } else if (action === 'update_task' && taskUpdate?.taskId) {
      const {
        taskId,
        title,
        description,
        priority,
        dueDate,
        startDate,
        startTime,
        endTime,
        assigneeName,
        category,
        storyPoints,
      } = taskUpdate;
      projectData.tasks = projectData.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              title: title ? String(title).trim() : t.title,
              description: description !== undefined ? String(description) : t.description,
              priority: priority || t.priority,
              dueDate: dueDate !== undefined ? String(dueDate) : t.dueDate,
              startDate: startDate !== undefined ? String(startDate) : t.startDate,
              startTime: startTime !== undefined ? String(startTime) : t.startTime,
              endTime: endTime !== undefined ? String(endTime) : t.endTime,
              assigneeName: assigneeName !== undefined ? String(assigneeName).trim() || t.assigneeName : t.assigneeName,
              category: category || t.category,
              storyPoints: storyPoints !== undefined ? Number(storyPoints) || t.storyPoints : t.storyPoints,
            }
          : t
      );
    } else if (action === 'update_task_status' && taskUpdate) {
      const { taskId, newStatus, blockerReason } = taskUpdate;
      projectData.tasks = projectData.tasks.map((t) => {
        if (t.id === taskId) {
          return {
            ...t,
            status: newStatus,
            blockerReason: newStatus === 'blocked' ? blockerReason || t.blockerReason : undefined,
            completedAt: newStatus === 'done' ? new Date().toISOString() : undefined,
          };
        }
        return t;
      });
    } else if (action === 'delete_task' && taskUpdate?.taskId) {
      projectData.tasks = projectData.tasks.filter((t) => t.id !== taskUpdate.taskId);
    } else if (action === 'log_blocker' && blocker) {
      const newBlocker: ScrumBlocker = {
        id: `blocker_${projectId}_${Date.now()}`,
        projectId,
        title: blocker.title,
        description: blocker.description || '',
        severity: blocker.severity || 'High',
        status: 'active',
        loggedBy: blocker.loggedBy || 'Executive Leadership',
        loggedAt: new Date().toISOString(),
      };
      projectData.blockers.unshift(newBlocker);

      // Attempt to also insert into Supabase blocker_alerts for studio visibility
      try {
        const supabase = getSupabaseAdmin();
        await supabase.from('blocker_alerts').insert({
          project_id: projectId,
          title: blocker.title,
          description: blocker.description || '',
          priority: blocker.severity === 'L1 Critical' ? 'CRITICAL' : 'HIGH',
        });
      } catch {
        // Silently continue if Supabase write fails
      }
    } else if (action === 'resolve_blocker' && blocker?.id) {
      let foundInJson = false;
      projectData.blockers = projectData.blockers.map((b) => {
        if (b.id === blocker.id) {
          foundInJson = true;
          return {
            ...b,
            status: 'resolved',
            resolvedAt: new Date().toISOString(),
            resolutionNotes: blocker.resolutionNotes || 'Resolved by Executive Scrum Master',
          };
        }
        return b;
      });
      if (!foundInJson) {
        projectData.blockers.unshift({
          id: blocker.id,
          projectId,
          title: blocker.title || 'Resolved Impediment',
          description: blocker.description || '',
          severity: blocker.severity || 'High',
          status: 'resolved',
          loggedBy: 'Site Team',
          loggedAt: new Date().toISOString(),
          resolvedAt: new Date().toISOString(),
          resolutionNotes: blocker.resolutionNotes || 'Resolved by Executive Scrum Master',
        });
      }
      try {
        const supabase = getSupabaseAdmin();
        await supabase
          .from('blocker_alerts')
          .update({ status: 'resolved' })
          .eq('id', blocker.id);
      } catch {
        // Non-blocking Supabase update
      }
    } else if (action === 'update_sprint' && sprint) {
      projectData.sprint = {
        ...projectData.sprint,
        ...sprint,
      };
    } else {
      return NextResponse.json(
        { success: false, error: `Unsupported or incomplete scrum action: ${String(action || 'unknown')}` },
        { status: 400 }
      );
    }

    projectData.updatedAt = new Date().toISOString();
    allData[projectId] = projectData;
    await writeAllScrumData(allData);

    return NextResponse.json({
      success: true,
      scrumData: projectData,
      metrics: computeScrumMetrics(projectData),
      message: 'Scrum data updated successfully',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update project scrum data';
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}

