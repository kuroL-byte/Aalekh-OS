import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import {
  canManageCeoTokens,
  computeEndTimeFromDuration,
  findCeoSlotConflicts,
  formatTime12hLabel,
  isActiveCeoTokenStatus,
  minutesToHHmm,
  timeStrToMinutes,
  type CeoMeetingMode,
} from '@/lib/ceoTokens';
import {
  getJayeshBusySlots,
  listAllCeoTokens,
  resolveJayeshAndHrProfiles,
  updateCeoMeetingTokenRecord,
} from '@/lib/ceoTokensServer';

export const dynamic = 'force-dynamic';

type TokenActionType = 'withdraw' | 'schedule' | 'reschedule' | 'start' | 'complete' | 'decline';

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const actor = await getAuthenticatedActor(req);
  if (!actor) {
    return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const { id: tokenId } = await ctx.params;
    const body = (await req.json()) as {
      action?: TokenActionType;
      scheduledDate?: string;
      scheduledStartTime?: string;
      scheduledEndTime?: string;
      scheduledLocationOrLink?: string;
      meetingMode?: CeoMeetingMode;
      ceoNotes?: string;
      outcomeNotes?: string;
      allowOverlap?: boolean;
    };

    const action = body?.action;
    if (
      !action ||
      !['withdraw', 'schedule', 'reschedule', 'start', 'complete', 'decline'].includes(action)
    ) {
      return NextResponse.json(
        { success: false, error: 'Invalid CEO token workflow action.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { tokens, lastTokenNumber } = await listAllCeoTokens(supabaseAdmin);
    const targetToken = tokens.find((t) => t.id === tokenId);
    if (!targetToken) {
      return NextResponse.json(
        { success: false, error: 'CEO meeting token not found.' },
        { status: 404 }
      );
    }

    const actorName = actor.profile.full_name || actor.profile.email || 'Studio User';
    const isManager = canManageCeoTokens({
      id: actor.user.id,
      email: actor.profile.email || actor.user.email,
      full_name: actor.profile.full_name,
      department: actor.profile.department,
      role_title: actor.profile.role_title,
      designation: actor.profile.designation,
    });
    const isRequester = targetToken.requester_id === actor.user.id;
    const { jayeshIds } = await resolveJayeshAndHrProfiles(supabaseAdmin);

    if (action === 'withdraw') {
      if (!isRequester && !isManager) {
        return NextResponse.json(
          { success: false, error: 'Only the requesting employee or Jayesh Sir / HR can cancel this token.' },
          { status: 403 }
        );
      }
      if (!isActiveCeoTokenStatus(targetToken.status)) {
        return NextResponse.json(
          { success: false, error: `Token ${targetToken.token_code} is already closed (${targetToken.status}).` },
          { status: 400 }
        );
      }

      const nowIso = new Date().toISOString();
      const updated = await updateCeoMeetingTokenRecord(supabaseAdmin, {
        token: targetToken,
        allTokens: tokens,
        lastTokenNumber,
        patch: {
          status: 'CANCELLED',
          cancelled_at: nowIso,
          ceo_notes: body.ceoNotes?.trim() || targetToken.ceo_notes || null,
        },
        notifyRecipientIds: isRequester
          ? jayeshIds.filter((id) => id !== actor.user.id)
          : [targetToken.requester_id],
        notificationTitle: `CEO Token ${targetToken.token_code} Withdrawn`,
        notificationMessage: `${actorName} cancelled CEO Token ${targetToken.token_code} ("${targetToken.title}").`,
        senderName: actorName,
        senderId: actor.user.id,
      });

      return NextResponse.json({
        success: true,
        token: updated,
        message: `Token ${updated.token_code} withdrawn. You may raise a fresh token anytime.`,
      });
    }

    // All remaining actions (schedule, reschedule, start, complete, decline) require Jayesh Sir or HR
    if (!isManager) {
      return NextResponse.json(
        {
          success: false,
          error: 'Only Jayesh Sir (CEO) or HR can assign or update CEO meeting token slots.',
        },
        { status: 403 }
      );
    }

    if (action === 'schedule' || action === 'reschedule') {
      const scheduledDate = String(body.scheduledDate || '').slice(0, 10);
      const startMins = timeStrToMinutes(body.scheduledStartTime);
      if (!scheduledDate || startMins === null) {
        return NextResponse.json(
          { success: false, error: 'Valid scheduled date and start time are required.' },
          { status: 400 }
        );
      }
      const startHHmm = minutesToHHmm(startMins);
      const parsedEndMins = timeStrToMinutes(body.scheduledEndTime);
      const endHHmm =
        parsedEndMins !== null && parsedEndMins > startMins
          ? minutesToHHmm(parsedEndMins)
          : computeEndTimeFromDuration(startHHmm, targetToken.requested_duration_mins || 15);

      const busySlots = await getJayeshBusySlots(supabaseAdmin, {
        tokens,
        requesterId: targetToken.requester_id,
        includeDetails: true,
      });

      const conflicts = findCeoSlotConflicts(busySlots, {
        scheduledDate,
        startTime: startHHmm,
        endTime: endHHmm,
        excludeTokenId: targetToken.id,
      });

      if (conflicts.length > 0 && !body.allowOverlap) {
        return NextResponse.json(
          {
            success: false,
            error: `Jayesh Sir already has a booked slot overlapping ${scheduledDate} (${formatTime12hLabel(startHHmm)}–${formatTime12hLabel(endHHmm)}): ${conflicts[0].label}. Pick another free slot or confirm overlap override.`,
            conflicts,
          },
          { status: 409 }
        );
      }

      const nowIso = new Date().toISOString();
      const recipientIds = Array.from(
        new Set([targetToken.requester_id, ...jayeshIds])
      ).filter((id) => id !== actor.user.id);

      const timeRangeLabel = `${formatTime12hLabel(startHHmm)} – ${formatTime12hLabel(endHHmm)}`;
      const locationInfo = (body.scheduledLocationOrLink || '').trim() || null;

      const updated = await updateCeoMeetingTokenRecord(supabaseAdmin, {
        token: targetToken,
        allTokens: tokens,
        lastTokenNumber,
        patch: {
          status: 'SCHEDULED',
          scheduled_date: scheduledDate,
          scheduled_start_time: startHHmm,
          scheduled_end_time: endHHmm,
          meeting_mode: body.meetingMode || targetToken.meeting_mode,
          scheduled_location_or_link: locationInfo,
          ceo_notes: (body.ceoNotes ?? targetToken.ceo_notes ?? '').trim() || null,
          assigned_by: actor.user.id,
          assigned_by_name: actorName,
          assigned_at: nowIso,
        },
        notifyRecipientIds: recipientIds,
        notificationTitle:
          action === 'reschedule'
            ? `CEO Slot Rescheduled • ${targetToken.token_code}`
            : `CEO Time Slot Allotted • ${targetToken.token_code}`,
        notificationMessage: `${actorName} ${action === 'reschedule' ? 'rescheduled' : 'allotted'} ${scheduledDate} (${timeRangeLabel} IST) with Jayesh Sir for "${targetToken.title}"${locationInfo ? ` • ${locationInfo}` : ''}. Added to Calendar.`,
        senderName: actorName,
        senderId: actor.user.id,
        notificationPriority: 'High',
      });

      return NextResponse.json({
        success: true,
        token: updated,
        message: `Slot confirmed for ${updated.token_code} on ${scheduledDate} (${timeRangeLabel}).`,
      });
    }

    if (action === 'start') {
      if (targetToken.status !== 'SCHEDULED' && targetToken.status !== 'PENDING') {
        return NextResponse.json(
          { success: false, error: 'Only Pending or Scheduled tokens can be started.' },
          { status: 400 }
        );
      }
      const nowIso = new Date().toISOString();
      const updated = await updateCeoMeetingTokenRecord(supabaseAdmin, {
        token: targetToken,
        allTokens: tokens,
        lastTokenNumber,
        patch: {
          status: 'IN_PROGRESS',
          started_at: nowIso,
          assigned_by: targetToken.assigned_by || actor.user.id,
          assigned_by_name: targetToken.assigned_by_name || actorName,
        },
        notifyRecipientIds: [targetToken.requester_id].filter((id) => id !== actor.user.id),
        notificationTitle: `Jayesh Sir Ready Now • ${targetToken.token_code}`,
        notificationMessage: `Please join for your CEO meeting token ${targetToken.token_code} ("${targetToken.title}") — marked IN PROGRESS by ${actorName}.`,
        senderName: actorName,
        senderId: actor.user.id,
        notificationPriority: 'Urgent',
      });

      return NextResponse.json({
        success: true,
        token: updated,
        message: `${updated.token_code} marked In Progress and employee notified.`,
      });
    }

    if (action === 'complete') {
      if (!isActiveCeoTokenStatus(targetToken.status)) {
        return NextResponse.json(
          { success: false, error: `Token ${targetToken.token_code} is already closed.` },
          { status: 400 }
        );
      }
      const nowIso = new Date().toISOString();
      const updated = await updateCeoMeetingTokenRecord(supabaseAdmin, {
        token: targetToken,
        allTokens: tokens,
        lastTokenNumber,
        patch: {
          status: 'COMPLETED',
          completed_at: nowIso,
          outcome_notes: (body.outcomeNotes || body.ceoNotes || '').trim() || null,
        },
        notifyRecipientIds: [targetToken.requester_id].filter((id) => id !== actor.user.id),
        notificationTitle: `CEO Token Completed • ${targetToken.token_code}`,
        notificationMessage: `Your meeting token ${targetToken.token_code} with Jayesh Sir was marked Completed. Your single-token limit is now clear for future requests.`,
        senderName: actorName,
        senderId: actor.user.id,
      });

      return NextResponse.json({
        success: true,
        token: updated,
        message: `${updated.token_code} marked Completed.`,
      });
    }

    // decline
    if (!isActiveCeoTokenStatus(targetToken.status)) {
      return NextResponse.json(
        { success: false, error: `Token ${targetToken.token_code} is already closed.` },
        { status: 400 }
      );
    }
    const reason = (body.ceoNotes || '').trim();
    if (!reason) {
      return NextResponse.json(
        { success: false, error: 'Please include a brief note/reason when declining a token.' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const updated = await updateCeoMeetingTokenRecord(supabaseAdmin, {
      token: targetToken,
      allTokens: tokens,
      lastTokenNumber,
      patch: {
        status: 'DECLINED',
        cancelled_at: nowIso,
        ceo_notes: reason,
        assigned_by: actor.user.id,
        assigned_by_name: actorName,
      },
      notifyRecipientIds: [targetToken.requester_id].filter((id) => id !== actor.user.id),
      notificationTitle: `CEO Token Declined • ${targetToken.token_code}`,
      notificationMessage: `${actorName} closed CEO token ${targetToken.token_code}: "${reason}". You may raise a new token when ready.`,
      senderName: actorName,
      senderId: actor.user.id,
      notificationPriority: 'High',
    });

    return NextResponse.json({
      success: true,
      token: updated,
      message: `${updated.token_code} declined with feedback.`,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update CEO meeting token.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
