import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { isExecutiveRole } from '@/lib/projectAccess';
import { resolveValidProjectsFkId } from '@/lib/projectFk';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';
import type {
  HrNoteComment,
  HrProjectNote,
  ProjectExtendedDetails,
} from '@/app/api/project-details/route';

export const dynamic = 'force-dynamic';

const FILE_NAME = 'project_details.json';

async function readAllDetails(): Promise<Record<string, ProjectExtendedDetails>> {
  return readCloudJson<Record<string, ProjectExtendedDetails>>(FILE_NAME, {});
}

async function writeAllDetails(data: Record<string, ProjectExtendedDetails>): Promise<void> {
  return writeCloudJson(FILE_NAME, data);
}

async function resolveActorProfile(
  userId?: string | null,
  email?: string | null
): Promise<{
  id: string | null;
  full_name: string;
  email: string;
  department: string;
  role_title: string;
  designation: string;
} | null> {
  const supabase = getSupabaseAdmin();
  if (userId) {
    const { data } = await supabase
      .from('user_profiles')
      .select('id, full_name, email, department, role_title, designation')
      .eq('id', userId)
      .maybeSingle();
    if (data) {
      return {
        id: data.id,
        full_name: data.full_name || data.email || 'Studio User',
        email: data.email || '',
        department: data.department || '',
        role_title: data.role_title || '',
        designation: data.designation || '',
      };
    }
  }
  if (email) {
    const { data } = await supabase
      .from('user_profiles')
      .select('id, full_name, email, department, role_title, designation')
      .ilike('email', email.trim())
      .maybeSingle();
    if (data) {
      return {
        id: data.id,
        full_name: data.full_name || data.email || 'Studio User',
        email: data.email || '',
        department: data.department || '',
        role_title: data.role_title || '',
        designation: data.designation || '',
      };
    }
  }
  return null;
}

// GET /api/hr/project-notes?projectId=...
export async function GET(req: NextRequest) {
  try {
    const sessionActor = await getAuthenticatedActor(req);
    if (!sessionActor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get('projectId')?.trim();
    const all = await readAllDetails();

    if (projectId) {
      const notes = Array.isArray(all[projectId]?.hr_notes)
        ? all[projectId].hr_notes!
        : [];
      return NextResponse.json({ success: true, projectId, notes });
    }

    const hrNotesByProject: Record<string, HrProjectNote[]> = {};
    Object.entries(all).forEach(([pid, details]) => {
      if (Array.isArray(details?.hr_notes) && details.hr_notes.length > 0) {
        hrNotesByProject[pid] = details.hr_notes;
      }
    });

    return NextResponse.json({ success: true, hrNotesByProject });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load HR project notes' },
      { status: 500 }
    );
  }
}

// POST /api/hr/project-notes
// - action = 'create_note' (default): HR only
// - action = 'add_comment': CEO / Executive only
export async function POST(req: NextRequest) {
  try {
    const sessionActor = await getAuthenticatedActor(req);
    if (!sessionActor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const {
      action = 'create_note',
      projectId,
      projectName,
      noteId,
      content,
    } = body || {};

    if (!projectId || !String(content || '').trim()) {
      return NextResponse.json(
        { success: false, error: 'projectId and content are required.' },
        { status: 400 }
      );
    }

    const userId = sessionActor.user.id;
    const actor = sessionActor.profile;
    const effectiveDept = (actor.department || '').toLowerCase().trim();
    const effectiveName = actor.full_name || 'Studio Member';
    const isHrActor = effectiveDept === 'hr';
    const isCeoOrExecActor = sessionActor.isExecutive;

    const supabase = getSupabaseAdmin();
    const nowIso = new Date().toISOString();
    const all = await readAllDetails();
    const existingDetails: ProjectExtendedDetails = all[projectId] || { id: projectId };
    const currentNotes: HrProjectNote[] = Array.isArray(existingDetails.hr_notes)
      ? existingDetails.hr_notes
      : [];

    if (action === 'add_comment') {
      if (!isCeoOrExecActor) {
        return NextResponse.json(
          { success: false, error: 'Only CEO / Executive roles can post comments on HR Notes.' },
          { status: 403 }
        );
      }
      if (!noteId) {
        return NextResponse.json(
          { success: false, error: 'noteId is required to add a comment.' },
          { status: 400 }
        );
      }

      const targetIndex = currentNotes.findIndex((n) => n.id === noteId);
      if (targetIndex === -1) {
        return NextResponse.json(
          { success: false, error: 'HR Note not found.' },
          { status: 404 }
        );
      }

      const newComment: HrNoteComment = {
        id: `hr_cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        author_id: actor?.id || userId || null,
        author_name: effectiveName,
        author_role: effectiveDept || 'ceo',
        content: String(content).trim(),
        created_at: nowIso,
      };

      const targetNote = currentNotes[targetIndex];
      const updatedNote: HrProjectNote = {
        ...targetNote,
        comments: [...(targetNote.comments || []), newComment],
      };

      const nextNotes = [...currentNotes];
      nextNotes[targetIndex] = updatedNote;

      all[projectId] = {
        ...existingDetails,
        id: projectId,
        project_name: existingDetails.project_name || projectName || undefined,
        hr_notes: nextNotes,
        updated_at: nowIso,
        updated_by: effectiveName,
      };
      await writeAllDetails(all);

      // Mirror in project_notes for Supabase Realtime sync
      try {
        await supabase.from('project_notes').insert({
          project_id: projectId,
          content: `[CEO Comment on HR Note]: ${newComment.content}`,
          author_name: effectiveName,
          category: 'ceo_hr_comment',
        });
      } catch {
        // non-blocking Realtime signal
      }

      // Notify HR author if known
      if (targetNote.author_id && targetNote.author_id !== (actor?.id || userId)) {
        try {
          await supabase.from('employee_notifications').insert({
            recipient_user_id: targetNote.author_id,
            sender_name: effectiveName,
            type: 'HR_NOTE_COMMENT',
            title: `CEO Comment on HR Note · ${projectName || existingDetails.project_name || 'Project'}`,
            message: `${effectiveName} commented: "${newComment.content}"`,
            link_url: '/hr',
            is_read: false,
          });
        } catch {
          // non-blocking notification insert
        }
      }

      return NextResponse.json({ success: true, note: updatedNote, notes: nextNotes });
    }

    // Default: Create HR Note (HR access only)
    if (!isHrActor) {
      return NextResponse.json(
        { success: false, error: 'Only HR personnel can add or edit HR Notes.' },
        { status: 403 }
      );
    }

    const newNote: HrProjectNote = {
      id: `hr_note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      project_id: projectId,
      content: String(content).trim(),
      author_id: actor?.id || userId || null,
      author_name: effectiveName,
      created_at: nowIso,
      updated_at: nowIso,
      comments: [],
    };

    const nextNotes = [newNote, ...currentNotes];
    all[projectId] = {
      ...existingDetails,
      id: projectId,
      project_name: existingDetails.project_name || projectName || undefined,
      hr_notes: nextNotes,
      updated_at: nowIso,
      updated_by: effectiveName,
    };
    await writeAllDetails(all);

    // Mirror in project_notes to wake up CEO Dashboard / HR View Realtime channels
    try {
      await supabase.from('project_notes').insert({
        project_id: projectId,
        content: `[HR Note]: ${newNote.content}`,
        author_name: effectiveName,
        category: 'hr_note',
      });
    } catch {
      // non-blocking Realtime signal
    }

    // Alert CEO notifications feed if table accepts this projectId (FK-safe)
    try {
      const validProjectId = await resolveValidProjectsFkId(supabase, projectId);
      await supabase.from('ceo_notifications').insert({
        project_id: validProjectId,
        sender_id: actor?.id || userId || null,
        source_module: 'HR_NOTE',
        title: `HR Note · ${projectName || existingDetails.project_name || 'Commission'}`,
        message: `${effectiveName} added an HR Note: ${newNote.content}`,
        priority: 'Normal',
        is_read: false,
      });
    } catch {
      // non-blocking CEO alert
    }

    return NextResponse.json({ success: true, note: newNote, notes: nextNotes });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to save HR project note' },
      { status: 500 }
    );
  }
}

// PATCH /api/hr/project-notes - Edit an existing HR Note (HR only)
export async function PATCH(req: NextRequest) {
  try {
    const sessionActor = await getAuthenticatedActor(req);
    if (!sessionActor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const { projectId, noteId, content } = body || {};

    if (!projectId || !noteId || !String(content || '').trim()) {
      return NextResponse.json(
        { success: false, error: 'projectId, noteId, and content are required.' },
        { status: 400 }
      );
    }

    const effectiveDept = (sessionActor.profile.department || '').toLowerCase().trim();
    const effectiveName = sessionActor.profile.full_name || 'HR Lead';
    if (effectiveDept !== 'hr' && !sessionActor.isExecutive) {
      return NextResponse.json(
        { success: false, error: 'Only HR personnel can edit HR Notes.' },
        { status: 403 }
      );
    }

    const all = await readAllDetails();
    const existingDetails = all[projectId];
    if (!existingDetails || !Array.isArray(existingDetails.hr_notes)) {
      return NextResponse.json({ success: false, error: 'HR Note not found.' }, { status: 404 });
    }

    const nowIso = new Date().toISOString();
    const nextNotes = existingDetails.hr_notes.map((n) =>
      n.id === noteId ? { ...n, content: String(content).trim(), updated_at: nowIso } : n
    );

    all[projectId] = {
      ...existingDetails,
      hr_notes: nextNotes,
      updated_at: nowIso,
      updated_by: effectiveName,
    };
    await writeAllDetails(all);

    try {
      const supabase = getSupabaseAdmin();
      await supabase.from('project_notes').insert({
        project_id: projectId,
        content: `[HR Note Updated]: ${String(content).trim()}`,
        author_name: effectiveName,
        category: 'hr_note',
      });
    } catch {
      // non-blocking Realtime trigger
    }

    return NextResponse.json({ success: true, notes: nextNotes });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to update HR note' },
      { status: 500 }
    );
  }
}

// DELETE /api/hr/project-notes?projectId=...&noteId=...&userId=...&userEmail=...
export async function DELETE(req: NextRequest) {
  try {
    const sessionActor = await getAuthenticatedActor(req);
    if (!sessionActor) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const projectId = searchParams.get('projectId')?.trim();
    const noteId = searchParams.get('noteId')?.trim();

    if (!projectId || !noteId) {
      return NextResponse.json(
        { success: false, error: 'projectId and noteId are required.' },
        { status: 400 }
      );
    }

    const effectiveDept = (sessionActor.profile.department || '').toLowerCase().trim();
    if (effectiveDept !== 'hr' && !sessionActor.isExecutive) {
      return NextResponse.json(
        { success: false, error: 'Only HR personnel can delete HR Notes.' },
        { status: 403 }
      );
    }

    const all = await readAllDetails();
    const existingDetails = all[projectId];
    if (!existingDetails || !Array.isArray(existingDetails.hr_notes)) {
      return NextResponse.json({ success: true, notes: [] });
    }

    const nowIso = new Date().toISOString();
    const nextNotes = existingDetails.hr_notes.filter((n) => n.id !== noteId);
    all[projectId] = {
      ...existingDetails,
      hr_notes: nextNotes,
      updated_at: nowIso,
    };
    await writeAllDetails(all);

    return NextResponse.json({ success: true, notes: nextNotes });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to delete HR note' },
      { status: 500 }
    );
  }
}
