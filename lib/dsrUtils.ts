import { CeoPriority, normalizeCeoPriority } from '@/lib/ceoNotifications';

export interface ParsedDsrMetadata {
  priority: CeoPriority;
  weather_conditions: string;
  labor_count_civil: number;
  labor_count_carpentry: number;
  labor_count_electrical: number;
  machinery_active: string;
  delays_or_impediments: string;
  general_remarks?: string;
}

const META_PREFIX = '/*ARCHEMIST_DSR_META*/';

export function encodeDsrGeneralNotes(meta: ParsedDsrMetadata): string {
  return `${META_PREFIX}${JSON.stringify({
    ...meta,
    priority: normalizeCeoPriority(meta.priority),
  })}`;
}

export function decodeDsrGeneralNotes(
  generalNotes?: string | null,
  fallbackLabor?: number | null
): ParsedDsrMetadata {
  const defaults: ParsedDsrMetadata = {
    priority: 'Normal',
    weather_conditions: 'Clear / Sunny',
    labor_count_civil: Number(fallbackLabor) || 0,
    labor_count_carpentry: 0,
    labor_count_electrical: 0,
    machinery_active: 'Standard Site Tools',
    delays_or_impediments: '',
  };

  if (!generalNotes || !generalNotes.trim()) {
    return defaults;
  }

  const trimmed = generalNotes.trim();
  if (trimmed.startsWith(META_PREFIX)) {
    try {
      const parsed = JSON.parse(trimmed.slice(META_PREFIX.length));
      return {
        ...defaults,
        ...parsed,
        priority: normalizeCeoPriority(parsed.priority),
        labor_count_civil: Number(parsed.labor_count_civil) || 0,
        labor_count_carpentry: Number(parsed.labor_count_carpentry) || 0,
        labor_count_electrical: Number(parsed.labor_count_electrical) || 0,
      };
    } catch {
      return { ...defaults, general_remarks: trimmed };
    }
  }

  const prioMatch = trimmed.match(/\[PRIORITY:\s*(Low|Normal|High|Urgent|Critical)\]/i);
  return {
    ...defaults,
    priority: normalizeCeoPriority(prioMatch?.[1]),
    general_remarks: trimmed,
  };
}

export function extractDsrPhotoUrls(row: {
  photo_urls?: string[] | null;
  site_photos?: string[] | null;
}): string[] {
  const merged = [...(row.photo_urls || []), ...(row.site_photos || [])]
    .filter((u): u is string => typeof u === 'string' && u.trim().length > 0);
  return Array.from(new Set(merged));
}

