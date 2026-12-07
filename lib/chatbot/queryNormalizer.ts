import fs from 'fs';
import path from 'path';

export interface AbbreviationDictionary {
  multiWord: Record<string, string>;
  singleWord: Record<string, string>;
}

export interface NormalizedQueryResult {
  originalQuery: string;
  normalizedQuery: string;
  appliedReplacements: number;
}

const ABBREVIATIONS_PATH = path.join(
  process.cwd(),
  'data',
  'abbreviations.json'
);
const REFERENCE_MD_PATH = path.join(
  process.cwd(),
  'data',
  'chatbot_abbreviations_slang_training_reference.md'
);

const FALLBACK_DICTIONARY: AbbreviationDictionary = {
  multiWord: {
    'how r u': 'how are you',
    'comp off': 'compensatory off',
    'w/o': 'without',
  },
  singleWord: {
    u: 'you',
    r: 'are',
    pls: 'please',
    thx: 'thanks',
    dsr: 'daily site report',
    gfc: 'good for construction',
    cl: 'casual leave',
    sl: 'sick leave',
    el: 'earned leave',
    wfh: 'work from home',
    po: 'purchase order',
  },
};

const CLOCK_TOKEN_REGEX = /^\d{1,2}(?::\d{2}(?::\d{2})?)?$/;

let cachedDictionary: AbbreviationDictionary | null = null;
let cachedSortedMultiWord: Array<[string, RegExp, string]> | null = null;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseMarkdownAbbreviationReference(
  rawMd: string
): Partial<AbbreviationDictionary> {
  const match = rawMd.match(
    /ABBREVIATION_MAP\s*=\s*(\{[\s\S]*?\})\s*(?:```|$)/
  );
  if (!match) return {};
  try {
    const parsed = JSON.parse(match[1]);
    if (parsed && typeof parsed === 'object') {
      return {
        multiWord:
          parsed.multiWord && typeof parsed.multiWord === 'object'
            ? parsed.multiWord
            : {},
        singleWord:
          parsed.singleWord && typeof parsed.singleWord === 'object'
            ? parsed.singleWord
            : {},
      };
    }
  } catch {
    // Ignore malformed optional markdown snippet
  }
  return {};
}

/**
 * Loads and caches abbreviation mappings once per server lifecycle.
 * Precedence: FALLBACK_DICTIONARY < markdown reference < data/abbreviations.json.
 */
export function loadAbbreviationDictionary(): AbbreviationDictionary {
  if (cachedDictionary) {
    return cachedDictionary;
  }

  const mergedMultiWord: Record<string, string> = {
    ...FALLBACK_DICTIONARY.multiWord,
  };
  const mergedSingleWord: Record<string, string> = {
    ...FALLBACK_DICTIONARY.singleWord,
  };

  if (fs.existsSync(REFERENCE_MD_PATH)) {
    try {
      const mdContent = fs.readFileSync(REFERENCE_MD_PATH, 'utf-8');
      const mdMap = parseMarkdownAbbreviationReference(mdContent);
      Object.assign(mergedMultiWord, mdMap.multiWord || {});
      Object.assign(mergedSingleWord, mdMap.singleWord || {});
    } catch {
      // Optional reference file
    }
  }

  if (fs.existsSync(ABBREVIATIONS_PATH)) {
    try {
      const rawJson = fs.readFileSync(ABBREVIATIONS_PATH, 'utf-8');
      const parsed = JSON.parse(rawJson) as Partial<AbbreviationDictionary>;
      if (parsed.multiWord && typeof parsed.multiWord === 'object') {
        for (const [key, val] of Object.entries(parsed.multiWord)) {
          if (typeof val === 'string' && val.trim()) {
            mergedMultiWord[key.toLowerCase().trim()] = val.toLowerCase().trim();
          }
        }
      }
      if (parsed.singleWord && typeof parsed.singleWord === 'object') {
        for (const [key, val] of Object.entries(parsed.singleWord)) {
          if (typeof val === 'string' && val.trim()) {
            mergedSingleWord[key.toLowerCase().trim()] = val.toLowerCase().trim();
          }
        }
      }
    } catch (error) {
      console.error('Failed to read data/abbreviations.json:', error);
    }
  }

  cachedDictionary = {
    multiWord: mergedMultiWord,
    singleWord: mergedSingleWord,
  };

  cachedSortedMultiWord = Object.entries(mergedMultiWord)
    .sort((a, b) => b[0].length - a[0].length)
    .map(([key, replacement]) => [
      key,
      new RegExp(
        `(?<![a-z0-9_/@+])${escapeRegex(key)}(?![a-z0-9_/@+])`,
        'g'
      ),
      replacement,
    ]);

  return cachedDictionary;
}

/**
 * Step 0: Expands multi-word phrases longest-first and single-word shorthand
 * in O(1) lookup time while protecting /routes, @mentions, keyboard shortcuts,
 * and clock suffixes like "06:30 pm". Guaranteed idempotent.
 */
export function normalizeUserQuery(rawQuery: string): NormalizedQueryResult {
  const originalQuery = typeof rawQuery === 'string' ? rawQuery.trim() : '';
  if (!originalQuery) {
    return {
      originalQuery: '',
      normalizedQuery: '',
      appliedReplacements: 0,
    };
  }

  const dictionary = loadAbbreviationDictionary();
  const multiWordMatchers = cachedSortedMultiWord || [];

  // Preserve domain symbols: @ / + - & : '
  let working = originalQuery
    .toLowerCase()
    .replace(/[^a-z0-9\s@/+\-&:']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip standalone apostrophes while keeping internal contractions intact
  working = working
    .replace(/(^|\s)'+|'+(\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let appliedReplacements = 0;

  for (const [, pattern, replacement] of multiWordMatchers) {
    pattern.lastIndex = 0;
    if (pattern.test(working)) {
      pattern.lastIndex = 0;
      working = working.replace(pattern, () => {
        appliedReplacements += 1;
        return replacement;
      });
    }
  }

  const tokens = working.split(/\s+/).filter(Boolean);
  const expandedTokens: string[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const prevToken = i > 0 ? tokens[i - 1] : '';

    // Protection rules: routes (/hr, /api/...), @mentions, shortcuts (ctrl+k), paths
    if (
      token.startsWith('/') ||
      token.startsWith('@') ||
      token.includes('/') ||
      token.includes('+')
    ) {
      expandedTokens.push(token);
      continue;
    }

    // Protect "06:30 pm" time suffix from expanding into "project manager"
    if (token === 'pm' && CLOCK_TOKEN_REGEX.test(prevToken)) {
      expandedTokens.push(token);
      continue;
    }

    // Strip trailing colons when checking single-word dictionary keys
    const bare = token.replace(/:+$/, '');
    const suffix = token.slice(bare.length);

    if (
      bare &&
      Object.prototype.hasOwnProperty.call(dictionary.singleWord, bare)
    ) {
      const replacement = dictionary.singleWord[bare];
      if (replacement !== bare) {
        appliedReplacements += 1;
      }
      expandedTokens.push(`${replacement}${suffix}`);
    } else {
      expandedTokens.push(token);
    }
  }

  const normalizedQuery = expandedTokens.join(' ').replace(/\s+/g, ' ').trim();

  return {
    originalQuery,
    normalizedQuery,
    appliedReplacements,
  };
}
