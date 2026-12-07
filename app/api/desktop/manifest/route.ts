import { NextRequest, NextResponse } from 'next/server';
import { readCloudJson } from '@/lib/cloudStorage';

export interface DesktopReleaseManifest {
  version: string;
  platform: 'win32' | 'darwin' | string;
  sha256: string;
  url: string;
  releasedAt: string;
  signature: string;
}

export const dynamic = 'force-dynamic';

/**
 * Returns the latest signed desktop release manifest for the requested platform.
 * The Electron wrapper verifies `signature` using its embedded Ed25519 public key.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const platform = (searchParams.get('platform') || 'win32').toLowerCase().trim();

    let manifestsByPlatform: Record<string, DesktopReleaseManifest> | null = null;

    if (process.env.DESKTOP_RELEASE_MANIFEST_JSON) {
      try {
        const parsed = JSON.parse(process.env.DESKTOP_RELEASE_MANIFEST_JSON) as
          | DesktopReleaseManifest
          | Record<string, DesktopReleaseManifest>;
        if ('version' in parsed && 'signature' in parsed) {
          const single = parsed as DesktopReleaseManifest;
          manifestsByPlatform = { [single.platform || platform]: single };
        } else {
          manifestsByPlatform = parsed as Record<string, DesktopReleaseManifest>;
        }
      } catch {
        manifestsByPlatform = null;
      }
    }

    if (!manifestsByPlatform) {
      manifestsByPlatform = await readCloudJson<Record<string, DesktopReleaseManifest> | null>(
        'desktop_release_manifest.json',
        null
      );
    }

    const latest = manifestsByPlatform?.[platform] || null;
    return NextResponse.json(
      {
        success: true,
        platform,
        latest,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to load desktop manifest',
      },
      { status: 500 }
    );
  }
}
