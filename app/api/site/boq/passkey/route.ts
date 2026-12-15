import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import {
  formatPasskeyMonthLabel,
  getCurrentPasskeyMonth,
  isBoqPasskeyRotatorRole,
  isBoqPricingAuthorizedRole,
} from '@/lib/site/boqPricingSecurity';
import {
  BOQ_PASSKEY_COOKIE_NAME,
  dispatchMonthlyBoqPasskeyReminders,
  getOrRotateMonthlyBoqPasskey,
  rotateCurrentMonthBoqPasskey,
  signBoqUnlockToken,
  verifyBoqUnlockCookie,
  verifySubmittedBoqPasskey,
} from '@/lib/site/boqPasskeyServer';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const actor = await getAuthenticatedActor(req);
  if (!actor) {
    return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const supabaseAdmin = getSupabaseAdmin();
    const { record } = await getOrRotateMonthlyBoqPasskey(supabaseAdmin);

    const actorIdentity = {
      id: actor.user.id,
      email: actor.profile.email || actor.user.email,
      full_name: actor.profile.full_name,
      department: actor.profile.department,
      role_title: actor.profile.role_title,
      designation: actor.profile.designation,
    };

    const authorized = isBoqPricingAuthorizedRole(actorIdentity);
    if (!authorized) {
      return NextResponse.json(
        {
          success: true,
          authorized: false,
          canRotate: false,
          unlocked: false,
          monthKey: getCurrentPasskeyMonth(),
          monthLabel: formatPasskeyMonthLabel(getCurrentPasskeyMonth()),
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const unlocked = verifyBoqUnlockCookie(req, actor.user.id, record);
    const canRotate = isBoqPasskeyRotatorRole(actorIdentity);

    return NextResponse.json(
      {
        success: true,
        authorized: true,
        canRotate,
        unlocked,
        monthKey: record.month_key,
        monthLabel: formatPasskeyMonthLabel(record.month_key),
        version: record.version,
        rotatedAt: record.rotated_at,
        rotatedByName: record.rotated_by_name || 'Monthly Auto-Rotation',
        currentPasskey: record.passkey,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to inspect BOQ passkey status.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const actor = await getAuthenticatedActor(req);
  if (!actor) {
    return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
  }

  const actorIdentity = {
    id: actor.user.id,
    email: actor.profile.email || actor.user.email,
    full_name: actor.profile.full_name,
    department: actor.profile.department,
    role_title: actor.profile.role_title,
    designation: actor.profile.designation,
  };

  if (!isBoqPricingAuthorizedRole(actorIdentity)) {
    return NextResponse.json(
      {
        success: false,
        error: 'BOQ passkey access & ARC rate unlock is restricted to CEO, Executive, and Procurement logins.',
      },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as {
      action?: 'unlock' | 'lock' | 'rotate' | 'remind';
      passkey?: string;
      customPasskey?: string;
    };

    const action = body?.action || 'unlock';
    const supabaseAdmin = getSupabaseAdmin();

    if (action === 'lock') {
      const res = NextResponse.json({
        success: true,
        unlocked: false,
        message: 'BOQ actual prices locked & hidden.',
      });
      res.cookies.set(BOQ_PASSKEY_COOKIE_NAME, '', {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 0,
      });
      return res;
    }

    if (action === 'rotate') {
      if (!isBoqPasskeyRotatorRole(actorIdentity)) {
        return NextResponse.json(
          { success: false, error: 'Only CEO / Super Admin can rotate the monthly BOQ passkey.' },
          { status: 403 }
        );
      }

      const rotated = await rotateCurrentMonthBoqPasskey(supabaseAdmin, {
        actorId: actor.user.id,
        actorName: actor.profile.full_name || actor.profile.email || 'CEO',
        customPasskey: body.customPasskey,
      });

      const signedToken = signBoqUnlockToken(
        actor.user.id,
        rotated.month_key,
        rotated.version
      );
      const res = NextResponse.json({
        success: true,
        unlocked: true,
        monthKey: rotated.month_key,
        monthLabel: formatPasskeyMonthLabel(rotated.month_key),
        version: rotated.version,
        currentPasskey: rotated.passkey,
        message: `Monthly BOQ Passkey rotated to ${rotated.passkey}. CEO, Executive, and Procurement logins have been notified.`,
      });
      res.cookies.set(BOQ_PASSKEY_COOKIE_NAME, signedToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24 * 32,
      });
      return res;
    }

    if (action === 'remind') {
      const { record, store } = await getOrRotateMonthlyBoqPasskey(supabaseAdmin);
      await dispatchMonthlyBoqPasskeyReminders(supabaseAdmin, store, record, {
        forceAll: true,
        senderName: actor.profile.full_name || actor.profile.email || 'BOQ Security Desk',
        senderId: actor.user.id,
      });
      return NextResponse.json({
        success: true,
        message: `Reminder dispatched to CEO, Executive, and Procurement logins for ${formatPasskeyMonthLabel(record.month_key)}.`,
      });
    }

    // action === 'unlock'
    const { record } = await getOrRotateMonthlyBoqPasskey(supabaseAdmin);
    if (!verifySubmittedBoqPasskey(body?.passkey, record.passkey)) {
      return NextResponse.json(
        {
          success: false,
          error: `Invalid monthly BOQ passkey for ${formatPasskeyMonthLabel(record.month_key)}. Check your notification inbox for this month's rotated passkey.`,
        },
        { status: 403 }
      );
    }

    const signedToken = signBoqUnlockToken(actor.user.id, record.month_key, record.version);
    const res = NextResponse.json({
      success: true,
      unlocked: true,
      monthKey: record.month_key,
      monthLabel: formatPasskeyMonthLabel(record.month_key),
      version: record.version,
      message: `BOQ rates unlocked for ${formatPasskeyMonthLabel(record.month_key)}.`,
    });
    res.cookies.set(BOQ_PASSKEY_COOKIE_NAME, signedToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 32,
    });
    return res;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to process BOQ passkey action.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
