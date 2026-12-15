import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedActor } from '@/lib/serverSessionAuth';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import {
  ARC_META,
  ARC_RESOURCE_RATES,
  ARC_SCHEDULE_ITEMS,
  buildArcBoqCatalogEntries,
} from '@/lib/site/arcRateCatalog';
import { isBoqPricingAuthorizedRole } from '@/lib/site/boqPricingSecurity';
import {
  getOrRotateMonthlyBoqPasskey,
  verifyBoqUnlockCookie,
} from '@/lib/site/boqPasskeyServer';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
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
        error: 'ARC rate data is strictly restricted to CEO, Executive, and Procurement logins.',
      },
      { status: 403 }
    );
  }

  try {
    const supabaseAdmin = getSupabaseAdmin();
    const { record } = await getOrRotateMonthlyBoqPasskey(supabaseAdmin);
    const unlocked = verifyBoqUnlockCookie(req, actor.user.id, record);

    if (!unlocked) {
      return NextResponse.json(
        {
          success: false,
          error: 'Unlock this month’s BOQ Passkey first to access ARC prices and build-up rates.',
        },
        { status: 403 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        meta: ARC_META,
        items: ARC_SCHEDULE_ITEMS,
        resources: ARC_RESOURCE_RATES,
        catalogEntries: buildArcBoqCatalogEntries(),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load ARC schedule rates.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
