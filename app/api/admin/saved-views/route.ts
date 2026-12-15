import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson, writeCloudJson } from '@/lib/cloudStorage';
import { SavedMatrixView } from '@/lib/savedViews';
import { getAuthenticatedActor, requireAuthorizedActor } from '@/lib/serverSessionAuth';

const STORAGE_FILE = 'saved_matrix_views.json';

async function getStoredViews(): Promise<SavedMatrixView[]> {
  return readCloudJson<SavedMatrixView[]>(STORAGE_FILE, []);
}

async function saveStoredViews(views: SavedMatrixView[]): Promise<void> {
  return writeCloudJson(STORAGE_FILE, views);
}

export async function GET(req: NextRequest) {
  try {
    const actor = await getAuthenticatedActor(req);
    if (!actor) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }
    const views = await getStoredViews();
    return NextResponse.json({ success: true, views });
  } catch (err: any) {
    console.error('[Saved Views API] GET error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['hr', 'it', 'admin', 'office_admin'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json();
    const { view, views: bulkViews } = body as {
      view?: SavedMatrixView;
      views?: SavedMatrixView[];
    };

    let existingViews = await getStoredViews();

    if (bulkViews && Array.isArray(bulkViews)) {
      existingViews = bulkViews;
    } else if (view && view.id && view.name) {
      // If marked as default, clear isDefault from other views
      if (view.isDefault) {
        existingViews = existingViews.map((v) => ({ ...v, isDefault: false }));
      }

      const existingIndex = existingViews.findIndex((v) => v.id === view.id);
      if (existingIndex !== -1) {
        existingViews[existingIndex] = {
          ...existingViews[existingIndex],
          ...view,
          updatedAt: new Date().toISOString(),
        };
      } else {
        existingViews.push({
          ...view,
          createdAt: view.createdAt || new Date().toISOString(),
        });
      }
    } else {
      return NextResponse.json(
        { success: false, error: 'Invalid view payload: id and name are required.' },
        { status: 400 }
      );
    }

    await saveStoredViews(existingViews);

    return NextResponse.json({
      success: true,
      views: existingViews,
      message: 'Saved views synchronized successfully.',
    });
  } catch (err: any) {
    console.error('[Saved Views API] POST error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAuthorizedActor(req, {
      allowedDepartments: ['hr', 'it', 'admin', 'office_admin'],
      allowExecutive: true,
    });
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'View ID is required.' }, { status: 400 });
    }

    const existingViews = await getStoredViews();
    const updatedViews = existingViews.filter((v) => v.id !== id);

    await saveStoredViews(updatedViews);

    return NextResponse.json({
      success: true,
      views: updatedViews,
      message: 'View deleted successfully.',
    });
  } catch (err: any) {
    console.error('[Saved Views API] DELETE error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

