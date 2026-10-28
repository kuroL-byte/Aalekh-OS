import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';

export interface DailyTask {
  id: string;
  user_id: string;
  task_text: string;
  category: 'review' | 'site' | 'drawing' | 'compliance' | 'procurement' | 'general';
  priority: 'urgent' | 'high' | 'normal';
  date_assigned: string; // YYYY-MM-DD
  is_completed: boolean;
  completed_at?: string;
  created_by: 'system' | 'user' | 'hr';
}

const STORAGE_KEY = 'daily_tasks.json';

export async function readAllDailyTasks(): Promise<Record<string, DailyTask[]>> {
  return readCloudJson<Record<string, DailyTask[]>>(STORAGE_KEY, {});
}

export async function writeAllDailyTasks(data: Record<string, DailyTask[]>): Promise<void> {
  return writeCloudJson(STORAGE_KEY, data);
}

export function getDefaultDailyTasks(userId: string, department: string, dateStr: string): DailyTask[] {
  const dept = (department || '').toLowerCase().trim();

  let templates: { text: string; category: DailyTask['category']; priority: DailyTask['priority'] }[] = [];

  switch (dept) {
    case 'architecture':
      templates = [
        { text: 'Review latest drawing revisions (GFC / IFC) & redlines', category: 'drawing', priority: 'high' },
        { text: 'Coordinate with site engineers on active RFIs & technical markups', category: 'site', priority: 'high' },
        { text: 'Update active project design logs & milestone progress notes', category: 'review', priority: 'normal' },
        { text: 'File daily studio timesheet & work log for active commissions', category: 'general', priority: 'normal' },
      ];
      break;

    case 'site_engineering':
      templates = [
        { text: 'File Daily Site Report (DSR) with labour & machinery headcount', category: 'site', priority: 'urgent' },
        { text: 'Verify material inward challans & delivery logistics on site', category: 'site', priority: 'high' },
        { text: 'Conduct daily site safety inspection & defect snag walkthrough', category: 'site', priority: 'high' },
        { text: 'Review contractor progress against weekly execution milestones', category: 'review', priority: 'normal' },
      ];
      break;

    case 'procurement':
      templates = [
        { text: 'Check pending material delivery challans & inward logs', category: 'procurement', priority: 'urgent' },
        { text: 'Review open purchase orders & compare vendor trade quotations', category: 'procurement', priority: 'high' },
        { text: 'Follow up on trade sample approvals with architectural design team', category: 'review', priority: 'normal' },
        { text: 'Update vendor directory & project commission allocations', category: 'procurement', priority: 'normal' },
      ];
      break;

    case 'hr':
      templates = [
        { text: 'Review and process pending employee leave applications', category: 'compliance', priority: 'high' },
        { text: 'Audit studio staff attendance & onboarding documentation pipeline', category: 'compliance', priority: 'high' },
        { text: 'Check statutory records (Aadhar, PAN, PF) for all team members', category: 'compliance', priority: 'normal' },
        { text: 'Coordinate scheduled appraisals & studio personnel check-ins', category: 'general', priority: 'normal' },
      ];
      break;

    case 'super_admin':
    case 'ceo':
      templates = [
        { text: 'Review one-click approvals in Executive Decision Center (Leaves, POs, Snags)', category: 'review', priority: 'urgent' },
        { text: 'Inspect budget utilization & project milestone health across studio', category: 'review', priority: 'high' },
        { text: 'Audit critical site defect snags & contractor escalations', category: 'site', priority: 'high' },
        { text: 'Review master staff roster, department bandwidth & operational pulse', category: 'compliance', priority: 'normal' },
      ];
      break;

    case 'design':
      templates = [
        { text: 'Review interior material finishes, moodboards & client palette selection', category: 'drawing', priority: 'high' },
        { text: 'Coordinate Joinery & millwork details with fabrication team', category: 'site', priority: 'high' },
        { text: 'Inspect mockups and sample swatches on active site commissions', category: 'site', priority: 'normal' },
        { text: 'Update interior drawing packages & milestone documentation', category: 'drawing', priority: 'normal' },
      ];
      break;

    case 'finance':
      templates = [
        { text: 'Reconcile vendor invoices against purchase orders & inward challans', category: 'compliance', priority: 'urgent' },
        { text: 'Audit petty cash requests & daily expense vouchers for studio and sites', category: 'compliance', priority: 'high' },
        { text: 'Update client billing milestones and track pending stage payments', category: 'review', priority: 'high' },
        { text: 'Review tax compliance, GST filings & monthly budget allocations', category: 'general', priority: 'normal' },
      ];
      break;

    case 'admin':
      templates = [
        { text: 'Audit studio inventory, stationery & site safety supplies', category: 'general', priority: 'high' },
        { text: 'Process daily petty cash vouchers & coordinate utility disbursements', category: 'compliance', priority: 'high' },
        { text: 'Review studio facility maintenance, vendor contracts & cleanliness checklists', category: 'general', priority: 'normal' },
        { text: 'Coordinate logistical support for site visits & material dispatch', category: 'site', priority: 'normal' },
      ];
      break;

    default:
      templates = [
        { text: 'Review daily studio announcements & active project notifications', category: 'general', priority: 'high' },
        { text: 'Update task progress and logs for assigned project commissions', category: 'review', priority: 'normal' },
        { text: 'Review and resolve assigned defect snags or operational blockers', category: 'site', priority: 'normal' },
        { text: 'File end-of-day task summary & timesheet entry', category: 'general', priority: 'normal' },
      ];
      break;
  }

  return templates.map((t, idx) => ({
    id: `task_${userId}_${dateStr}_${idx + 1}`,
    user_id: userId,
    task_text: t.text,
    category: t.category,
    priority: t.priority,
    date_assigned: dateStr,
    is_completed: false,
    created_by: 'system',
  }));
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');
    const department = searchParams.get('department') || 'general';
    const date = searchParams.get('date') || new Date().toISOString().split('T')[0];

    if (!userId) {
      return NextResponse.json({ success: false, error: 'User ID is required' }, { status: 400 });
    }

    const allData = await readAllDailyTasks();
    let userTasks = allData[userId] || [];

    // Filter tasks for today's date
    let todayTasks = userTasks.filter((t) => t.date_assigned === date);

    // If no tasks exist for this user for today, auto-provision default daily tasks!
    if (todayTasks.length === 0) {
      const defaultTasks = getDefaultDailyTasks(userId, department, date);
      userTasks = [...todayTasks, ...defaultTasks, ...userTasks.filter((t) => t.date_assigned !== date)];
      allData[userId] = userTasks;
      await writeAllDailyTasks(allData);
      todayTasks = defaultTasks;
    }

    const completedCount = todayTasks.filter((t) => t.is_completed).length;

    return NextResponse.json({
      success: true,
      tasks: todayTasks,
      date,
      totalCount: todayTasks.length,
      completedCount,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch daily tasks';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { userId, task_text, category = 'general', priority = 'normal', date } = body;

    if (!userId || !task_text?.trim()) {
      return NextResponse.json({ success: false, error: 'User ID and task description are required' }, { status: 400 });
    }

    const todayStr = date || new Date().toISOString().split('T')[0];
    const allData = await readAllDailyTasks();
    const userTasks = allData[userId] || [];

    const newTask: DailyTask = {
      id: `task_${userId}_${Date.now()}`,
      user_id: userId,
      task_text: task_text.trim(),
      category: category as DailyTask['category'],
      priority: priority as DailyTask['priority'],
      date_assigned: todayStr,
      is_completed: false,
      created_by: 'user',
    };

    allData[userId] = [newTask, ...userTasks];
    await writeAllDailyTasks(allData);

    return NextResponse.json({ success: true, task: newTask });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to create task';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { userId, taskId, is_completed, task_text } = body;

    if (!userId || !taskId) {
      return NextResponse.json({ success: false, error: 'User ID and Task ID are required' }, { status: 400 });
    }

    const allData = await readAllDailyTasks();
    const userTasks = allData[userId] || [];

    let updatedTask: DailyTask | null = null;
    const nextTasks = userTasks.map((t) => {
      if (t.id === taskId) {
        updatedTask = {
          ...t,
          is_completed: is_completed !== undefined ? is_completed : t.is_completed,
          completed_at: is_completed ? new Date().toISOString() : undefined,
          task_text: task_text !== undefined ? task_text.trim() : t.task_text,
        };
        return updatedTask;
      }
      return t;
    });

    if (!updatedTask) {
      return NextResponse.json({ success: false, error: 'Task not found' }, { status: 404 });
    }

    allData[userId] = nextTasks;
    await writeAllDailyTasks(allData);

    return NextResponse.json({ success: true, task: updatedTask });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update task';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');
    const taskId = searchParams.get('taskId');

    if (!userId || !taskId) {
      return NextResponse.json({ success: false, error: 'User ID and Task ID are required' }, { status: 400 });
    }

    const allData = await readAllDailyTasks();
    const userTasks = allData[userId] || [];

    allData[userId] = userTasks.filter((t) => t.id !== taskId);
    await writeAllDailyTasks(allData);

    return NextResponse.json({ success: true, message: 'Task deleted successfully' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to delete task';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
