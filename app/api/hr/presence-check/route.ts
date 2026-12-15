import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { verifyDelegatePresence } from '@/lib/presenceVerification';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';

async function handleCheck(params: {
  delegatedPersonId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  colleagueName?: string | null;
}) {
  const delegatedPersonId = (params.delegatedPersonId || '').trim();
  const startDate = (params.startDate || '').trim();
  const endDate = (params.endDate || startDate).trim();
  const colleagueName = params.colleagueName || undefined;

  if (!delegatedPersonId) {
    return NextResponse.json(
      { success: false, valid: false, delegation_verified: false, error: 'delegatedPersonId is required' },
      { status: 400 }
    );
  }

  const supabaseAdmin = getSupabaseAdmin();
  const result = await verifyDelegatePresence({
    supabaseAdmin,
    delegatedPersonId,
    startDate,
    endDate,
    colleagueName,
  });

  return NextResponse.json({
    success: true,
    ...result,
  });
}

// GET /api/hr/presence-check?delegatedPersonId=...&startDate=...&endDate=...
export async function GET(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, valid: false, delegation_verified: false, error: 'Authentication required' }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    return await handleCheck({
      delegatedPersonId: searchParams.get('delegatedPersonId'),
      startDate: searchParams.get('startDate'),
      endDate: searchParams.get('endDate'),
      colleagueName: searchParams.get('colleagueName'),
    });
  } catch (err: unknown) {
    console.error('[API presence-check GET] Error:', err);
    return NextResponse.json(
      { success: false, valid: false, delegation_verified: false, error: (err as Error)?.message || 'Presence check failed' },
      { status: 500 }
    );
  }
}

// POST /api/hr/presence-check
export async function POST(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, valid: false, delegation_verified: false, error: 'Authentication required' }, { status: 401 });
    }
    const body = await req.json();
    return await handleCheck({
      delegatedPersonId: body.delegatedPersonId,
      startDate: body.startDate,
      endDate: body.endDate,
      colleagueName: body.colleagueName,
    });
  } catch (err: unknown) {
    console.error('[API presence-check POST] Error:', err);
    return NextResponse.json(
      { success: false, valid: false, delegation_verified: false, error: (err as Error)?.message || 'Presence check failed' },
      { status: 500 }
    );
  }
}

