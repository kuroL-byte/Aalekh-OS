import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import {
  canEmployeeRaiseCeoToken,
  canManageCeoTokens,
  isJayeshCeoActor,
  type CeoMeetingMode,
  type CeoTokenPriority,
} from '@/lib/ceoTokens';
import {
  createCeoMeetingToken,
  getJayeshBusySlots,
  getQueuePositionForToken,
  listAllCeoTokens,
} from '@/lib/ceoTokensServer';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const actor = await getAuthenticatedActor(req);
  if (!actor) {
    return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const supabaseAdmin = getSupabaseAdmin();
    const { tokens } = await listAllCeoTokens(supabaseAdmin);

    const isJayeshCeo = isJayeshCeoActor({
      id: actor.user.id,
      email: actor.profile.email || actor.user.email,
      full_name: actor.profile.full_name,
      department: actor.profile.department,
      role_title: actor.profile.role_title,
      designation: actor.profile.designation,
    });

    const isCeoManager = canManageCeoTokens({
      id: actor.user.id,
      email: actor.profile.email || actor.user.email,
      full_name: actor.profile.full_name,
      department: actor.profile.department,
      role_title: actor.profile.role_title,
      designation: actor.profile.designation,
    });

    const myTokens = tokens.filter((t) => t.requester_id === actor.user.id);
    const gate = canEmployeeRaiseCeoToken(tokens, actor.user.id);
    const activeToken = gate.activeToken;
    const queuePosition = getQueuePositionForToken(tokens, activeToken);

    const pendingCount = tokens.filter((t) => t.status === 'PENDING').length;
    const scheduledCount = tokens.filter(
      (t) => t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS'
    ).length;

    const busySlots = await getJayeshBusySlots(supabaseAdmin, {
      tokens,
      requesterId: actor.user.id,
      includeDetails: isCeoManager,
    });

    return NextResponse.json(
      {
        success: true,
        isCeoManager,
        isJayeshCeo,
        canRaiseToken: gate.allowed && !isJayeshCeo,
        activeToken,
        queuePosition,
        myTokens,
        pendingCount,
        scheduledCount,
        busySlots,
        ...(isCeoManager ? { allTokens: tokens } : {}),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load CEO meeting tokens.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const actor = await getAuthenticatedActor(req);
  if (!actor) {
    return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const isJayesh = isJayeshCeoActor({
      id: actor.user.id,
      email: actor.profile.email || actor.user.email,
      full_name: actor.profile.full_name,
      department: actor.profile.department,
      role_title: actor.profile.role_title,
      designation: actor.profile.designation,
    });

    if (isJayesh) {
      return NextResponse.json(
        {
          success: false,
          error: 'Jayesh Sir is the CEO receiving tokens — schedule directly on your calendar or manage incoming queue items.',
        },
        { status: 400 }
      );
    }

    const body = (await req.json()) as {
      title?: string;
      agenda?: string;
      projectId?: string | null;
      projectName?: string | null;
      priority?: CeoTokenPriority;
      requestedDurationMins?: number;
      preferredDate?: string | null;
      preferredWindow?: string | null;
      meetingMode?: CeoMeetingMode;
    };

    const title = String(body?.title || '').trim();
    if (!title) {
      return NextResponse.json(
        { success: false, error: 'Meeting topic / agenda title is required.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const result = await createCeoMeetingToken(supabaseAdmin, {
      requesterId: actor.user.id,
      requesterName: actor.profile.full_name || actor.profile.email || 'Studio Employee',
      requesterEmail: actor.profile.email || actor.user.email || null,
      requesterDepartment: actor.profile.department || null,
      title,
      agenda: body.agenda || null,
      projectId: body.projectId || null,
      projectName: body.projectName || null,
      priority: body.priority,
      requestedDurationMins: body.requestedDurationMins,
      preferredDate: body.preferredDate || null,
      preferredWindow: body.preferredWindow || null,
      meetingMode: body.meetingMode,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          success: false,
          error: result.error,
          activeToken: result.activeToken || null,
        },
        { status: result.status }
      );
    }

    return NextResponse.json({
      success: true,
      token: result.token,
      message: `Raised Token ${result.token.token_code} for Jayesh Sir (CEO). HR & Jayesh Sir have been notified.`,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to raise CEO meeting token.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
