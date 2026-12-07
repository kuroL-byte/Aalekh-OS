import fs from 'fs';
import path from 'path';
import natural from 'natural';
import { GoogleGenAI } from '@google/genai';
import { computeNlpKeywordBonus, extractStems } from '@/lib/chatbot/nlpPipeline';
import { normalizeUserQuery } from '@/lib/chatbot/queryNormalizer';
import { resolveSourceDocumentForChunk } from '@/lib/chatbot/knowledgeSources';

export type PolicyCategory =
  | 'overview'
  | 'navigation_attendance'
  | 'hr_admin'
  | 'site_dsr'
  | 'architecture_design'
  | 'procurement_vendor'
  | 'troubleshooting_faq'
  | 'hr_policies'
  | 'late_sitting'
  | 'exit_policy'
  | 'disciplinary_policy'
  | 'posh_policy';

export type OperationalCategory = Exclude<PolicyCategory, 'overview'>;

export interface ChunkMetadata {
  category: PolicyCategory;
  sectionTitle: string;
  docVersion: string;
  sourceFile?: string;
}

export interface VectorStoreRecord {
  id: string;
  chunkIndex?: number;
  section?: string;
  text: string;
  embedding: number[];
  totalPages?: number;
  metadata?: ChunkMetadata;
  stems?: string[];
}

export interface PolicyChunkMatch {
  id: string;
  chunkIndex?: number;
  section: string;
  text: string;
  metadata?: ChunkMetadata;
  sourceFile?: string;
  documentTitle?: string;
  documentUrl?: string;
  cosineScore: number;
  keywordBonus: number;
  score: number;
  matchPercent: number;
}

export interface PolicySearchDetails {
  matches: PolicyChunkMatch[];
  detectedCategory: OperationalCategory | null;
  effectiveCategory: OperationalCategory | null;
  usedFallback: boolean;
  candidatePoolSize: number;
  normalizedQuery: string;
}

const VECTOR_STORE_PATH = path.join(process.cwd(), 'data', 'vector-store.json');

let cachedChunks: VectorStoreRecord[] | null = null;
const queryEmbeddingCache = new Map<string, number[]>();

const CATEGORY_KEYWORDS: Record<OperationalCategory, string[]> = {
  navigation_attendance: [
    'login',
    'log in',
    'logout',
    'log out',
    'clock in',
    'shift',
    'timing',
    'timings',
    'late in',
    'late arrival',
    'late threshold',
    'late entry',
    'grace',
    'tab close',
    'close tab',
    'browser tab',
    'refresh',
    'session',
    'presence',
    'ctrl+k',
    'cmd+k',
    'command palette',
    'navigation',
    'shortcut',
  ],
  hr_admin: [
    'human resources',
    'onboard',
    'onboarding',
    'offboard',
    'offboarding',
    'create user',
    'delete user',
    '/api/hr/',
    'dossier',
    'shutdown audit',
    'attendance calendar',
    'leave',
    'leaves',
    'casual leave',
    'sick leave',
    'earned leave',
    'delegate',
    'delegation',
    'pending_hr',
    'leave approval',
    'bulk import',
    'csv',
    'comma separated values',
    '/admin',
    '/hr',
  ],
  site_dsr: [
    'daily site report',
    'dsr',
    '/dsr',
    '/site',
    'site engineer',
    'site photo',
    'photos',
    'multi-photo',
    'lightbox',
    'blocker',
    'blockers',
    '/api/webhooks/blocker',
    'webhook',
    'escalation',
    'severity',
  ],
  architecture_design: [
    'good for construction',
    'gfc',
    'cad',
    'computer aided design',
    'three dimensional',
    'drawing',
    'drawings',
    'revision',
    'revisions',
    'architect',
    'designer',
    'architecture',
    'interior design',
    '/architecture',
    '/design',
    'handover',
    '@mention',
  ],
  procurement_vendor: [
    'procurement',
    '/procurement',
    'indent',
    'purchase order',
    'vendor',
    'vendors',
    'rate management',
    'material rate',
    'quotation',
    'delivery',
    'supplier',
    'goods receipt',
  ],
  troubleshooting_faq: [
    'troubleshoot',
    'troubleshooting',
    'faq',
    'frequently asked questions',
    'error',
    'errors',
    'not working',
    'issue',
    'issues',
    'bug',
    'problem',
    'failed',
    'expire',
    'stuck',
  ],
  hr_policies: [
    'monsoon',
    'non-monsoon',
    'sandwich leave',
    'carry forward',
    'encashed',
    'public holiday',
    'public holidays',
    'republic day',
    'maharashtra day',
    'independence day',
    'gandhi jayanti',
    'business casual',
    'business casuals',
    'attire',
    'dress code',
    'lunch break',
    'personal protective equipment',
    'non disclosure agreement',
    'non-solicitation',
    'salary',
    'payslip',
    '7th of each month',
    'reimbursed',
    'reimbursement',
    'financial year',
    '10,000',
  ],
  late_sitting: [
    'late sitting',
    'late-sitting',
    'compensatory off',
    'comp-off',
    'beyond 9:00 pm',
    'after 9 pm',
    'dinner allowance',
    'food allowance',
    'travel allowance',
    'safe transport',
    'ratified',
    'standing approval',
    'crunch period',
    'crunch periods',
    'per km',
    'occurrence',
  ],
  exit_policy: [
    'exit policy',
    'resign',
    'resignation',
    'notice period',
    'full and final settlement',
    'relieving letter',
    'abscond',
    'absconding',
    'handover',
    'exit interview',
    'loss of pay',
    'appraisal process',
    'confirmed employee',
    'separation',
  ],
  disciplinary_policy: [
    'disciplinary',
    'misconduct',
    'phishing',
    'malware',
    'ransomware',
    'insubordination',
    'termination',
    'suspension',
    'written warning',
    'verbal warning',
    'show cause',
    'code of conduct',
    'falsification',
    'intoxication',
    'theft',
  ],
  posh_policy: [
    'sexual harassment',
    'prevention of sexual harassment',
    'shcc',
    'sexual harassment complaint committee',
    'internal committee',
    'internal complaints committee',
    'appellant committee',
    'discrimination',
    'harassment',
    'harasser',
    'complainant',
    'malicious intent',
    'deputee',
    'conciliation',
  ],
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const COMPILED_CATEGORY_PATTERNS: Record<
  OperationalCategory,
  Array<{ raw: string; regex: RegExp; singleWordStem: string | null }>
> = (Object.keys(CATEGORY_KEYWORDS) as OperationalCategory[]).reduce(
  (acc, category) => {
    acc[category] = CATEGORY_KEYWORDS[category].map((kw) => {
      const clean = kw.toLowerCase().trim();
      const isPlainSingleWord = /^[a-z]{4,}$/.test(clean);
      const regex = new RegExp(
        `(?<![a-z0-9_/@+])${escapeRegex(clean)}(?![a-z0-9_/@+])`,
        'i'
      );
      return {
        raw: clean,
        regex,
        singleWordStem: isPlainSingleWord
          ? natural.PorterStemmer.stem(clean)
          : null,
      };
    });
    return acc;
  },
  {} as Record<
    OperationalCategory,
    Array<{ raw: string; regex: RegExp; singleWordStem: string | null }>
  >
);

export function detectDocVersion(text: string): string {
  const match = String(text || '').match(/\bVersion:\s*v?(\d+(?:\.\d+)*)/i);
  return match ? `v${match[1]}` : 'v2.0';
}

export function detectChunkCategory(
  sectionOrText: string
): PolicyCategory {
  const haystack = String(sectionOrText || '').toLowerCase();

  if (haystack.includes('section 1:') || haystack.includes('navigation, login')) {
    return 'navigation_attendance';
  }
  if (haystack.includes('section 2:') || haystack.includes('human resources')) {
    return 'hr_admin';
  }
  if (haystack.includes('section 3:') || haystack.includes('daily site report')) {
    return 'site_dsr';
  }
  if (
    haystack.includes('section 4:') ||
    haystack.includes('architecture & interior')
  ) {
    return 'architecture_design';
  }
  if (
    haystack.includes('section 5:') ||
    haystack.includes('procurement & vendor')
  ) {
    return 'procurement_vendor';
  }
  if (
    haystack.includes('section 6:') ||
    haystack.includes('troubleshooting & faq')
  ) {
    return 'troubleshooting_faq';
  }
  if (
    haystack.includes('document control') ||
    haystack.includes('archemist studio os v1]')
  ) {
    return 'overview';
  }
  if (haystack.includes('general hr policies')) {
    return 'hr_policies';
  }
  if (haystack.includes('late sitting policy')) {
    return 'late_sitting';
  }
  if (haystack.includes('exit policy')) {
    return 'exit_policy';
  }
  if (haystack.includes('disciplinary action policy')) {
    return 'disciplinary_policy';
  }
  if (
    haystack.includes('prevention of discrimination') ||
    haystack.includes('sexual harassment')
  ) {
    return 'posh_policy';
  }

  // Fallback keyword voting across operational categories
  let bestCat: PolicyCategory = 'overview';
  let bestScore = 0;
  for (const category of Object.keys(
    COMPILED_CATEGORY_PATTERNS
  ) as OperationalCategory[]) {
    let score = 0;
    for (const pattern of COMPILED_CATEGORY_PATTERNS[category]) {
      if (pattern.regex.test(haystack)) {
        score += 2;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCat = category;
    }
  }
  return bestCat;
}

export function buildChunkMetadata(
  record: Pick<VectorStoreRecord, 'section' | 'text'>,
  docVersion = 'v2.0'
): ChunkMetadata {
  const sectionTitle = (record.section || 'General Policy').trim();
  const category = detectChunkCategory(`${sectionTitle}\n${record.text}`);
  return {
    category,
    sectionTitle,
    docVersion,
  };
}

/**
 * Step A: Strict Single-Section Category Pre-Filtering.
 * Returns a single operational category ONLY when exactly ONE category scores > 0.
 * Zero or >= 2 matched categories returns null so all chunks stay eligible.
 */
export function detectQueryCategory(
  rawQuery: string
): OperationalCategory | null {
  const { normalizedQuery } = normalizeUserQuery(rawQuery);
  const query = normalizedQuery || rawQuery.toLowerCase().trim();
  if (!query) return null;

  const queryStems = new Set(extractStems(query));
  const scores: Record<OperationalCategory, number> = {
    navigation_attendance: 0,
    hr_admin: 0,
    site_dsr: 0,
    architecture_design: 0,
    procurement_vendor: 0,
    troubleshooting_faq: 0,
    hr_policies: 0,
    late_sitting: 0,
    exit_policy: 0,
    disciplinary_policy: 0,
    posh_policy: 0,
  };

  for (const category of Object.keys(
    COMPILED_CATEGORY_PATTERNS
  ) as OperationalCategory[]) {
    let score = 0;
    for (const entry of COMPILED_CATEGORY_PATTERNS[category]) {
      if (entry.regex.test(query)) {
        score += 2.0;
      } else if (entry.singleWordStem && queryStems.has(entry.singleWordStem)) {
        score += 1.5;
      }
    }
    scores[category] = score;
  }

  const positiveCategories = (
    Object.keys(scores) as OperationalCategory[]
  ).filter((cat) => scores[cat] > 0);

  return positiveCategories.length === 1 ? positiveCategories[0] : null;
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_api_key_here') {
    throw new Error(
      'Missing or placeholder GEMINI_API_KEY in environment variables.'
    );
  }
  return new GoogleGenAI({ apiKey });
}

async function withRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 4,
  baseDelayMs = 600
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = String(err instanceof Error ? err.message : err || '');
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand') ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED');

      if (!isTransient || attempt === maxAttempts) {
        break;
      }

      const delay = baseDelayMs * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

export function expandShortQuery(question: string): string {
  const trimmed = (question || '').trim();
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length > 0 && words.length < 4) {
    return `Archemist HR policy rules regarding: ${trimmed}`;
  }
  return trimmed;
}

export async function getEmbedding(
  text: string,
  taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY' = 'RETRIEVAL_DOCUMENT'
): Promise<number[]> {
  if (!text || typeof text !== 'string' || !text.trim()) {
    throw new Error('getEmbedding requires a non-empty text string.');
  }

  const normalized = text.trim();
  const cacheKey = `${taskType}:${normalized.toLowerCase()}`;

  if (taskType === 'RETRIEVAL_QUERY' && queryEmbeddingCache.has(cacheKey)) {
    return queryEmbeddingCache.get(cacheKey)!;
  }

  const ai = getGenAIClient();
  const response = await withRetry(() =>
    ai.models.embedContent({
      model: 'gemini-embedding-001',
      contents: normalized,
      config: {
        taskType,
        outputDimensionality: 768,
      },
    })
  );

  const values = response?.embeddings?.[0]?.values;

  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('Failed to obtain embedding vector from Gemini API.');
  }

  if (taskType === 'RETRIEVAL_QUERY') {
    queryEmbeddingCache.set(cacheKey, values);
  }

  return values;
}

export function loadVectorStore(forceReload = false): VectorStoreRecord[] {
  if (!forceReload && Array.isArray(cachedChunks) && cachedChunks.length > 0) {
    return cachedChunks;
  }

  if (!fs.existsSync(VECTOR_STORE_PATH)) {
    return [];
  }

  try {
    const raw = fs.readFileSync(VECTOR_STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const firstText = parsed[0]?.text || '';
      const docVersion = detectDocVersion(firstText);
      cachedChunks = (parsed as VectorStoreRecord[]).map((record) => ({
        ...record,
        metadata: record.metadata ?? buildChunkMetadata(record, docVersion),
        stems: extractStems(record.text),
      }));
      return cachedChunks;
    }
    return [];
  } catch (error) {
    console.error('Error reading chatbot vector store:', error);
    return [];
  }
}

export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length !== vecB.length) {
    return 0;
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    const a = vecA[i];
    const b = vecB[i];
    dotProduct += a * b;
    normA += a * a;
    normB += b * b;
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (denominator === 0) {
    return 0;
  }

  return dotProduct / denominator;
}

export function scoreChunkPool(
  pool: VectorStoreRecord[],
  queryEmbedding: number[],
  normalizedQuestion: string,
  topK = 3,
  minScore = 0.55
): PolicyChunkMatch[] {
  return pool
    .map((record) => {
      const cosineScore = cosineSimilarity(queryEmbedding, record.embedding);
      const chunkStems = record.stems ?? extractStems(record.text);
      const keywordBonus = Number(
        computeNlpKeywordBonus(normalizedQuestion, chunkStems).toFixed(4)
      );
      const hybridScore = Math.min(
        0.99,
        Math.max(0, cosineScore + keywordBonus)
      );
      const normalizedScore = Number(hybridScore.toFixed(4));
      const matchPercent = Number((normalizedScore * 100).toFixed(1));
      const sourceDoc = resolveSourceDocumentForChunk({
        id: record.id,
        section: record.metadata?.sectionTitle || record.section,
        metadata: record.metadata,
      });

      return {
        id: record.id,
        chunkIndex: record.chunkIndex,
        section: record.metadata?.sectionTitle || record.section || 'Policy Section',
        text: record.text,
        metadata: record.metadata,
        sourceFile: sourceDoc?.fileName,
        documentTitle: sourceDoc?.title,
        documentUrl: sourceDoc?.url,
        cosineScore: Number(cosineScore.toFixed(4)),
        keywordBonus,
        score: normalizedScore,
        matchPercent,
      };
    })
    .filter((item) => item.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/**
 * 3-Step Category-Filtered Hybrid RAG Search:
 * - Step A: Strict single-section category pre-filtering (no RBAC / allowedRoles).
 * - Step B: Short-query expansion (<4w) + cached 768-dim cosine + Porter/Jaro-Winkler bonus.
 * - Step C: Safe Fallback Guard across all chunks if filtered pool < 2 or topScore < minScore.
 */
export async function searchPolicyChunksDetailed(
  question: string,
  topK = 3,
  minScore = 0.55
): Promise<PolicySearchDetails> {
  if (!question || typeof question !== 'string' || !question.trim()) {
    return {
      matches: [],
      detectedCategory: null,
      effectiveCategory: null,
      usedFallback: false,
      candidatePoolSize: 0,
      normalizedQuery: '',
    };
  }

  const records = loadVectorStore(false);
  if (records.length === 0) {
    return {
      matches: [],
      detectedCategory: null,
      effectiveCategory: null,
      usedFallback: false,
      candidatePoolSize: 0,
      normalizedQuery: '',
    };
  }

  const { normalizedQuery } = normalizeUserQuery(question);
  const effectiveQuery = normalizedQuery || question.trim();
  const detectedCategory = detectQueryCategory(effectiveQuery);

  const expandedQuery = expandShortQuery(effectiveQuery);
  const queryEmbedding = await getEmbedding(expandedQuery, 'RETRIEVAL_QUERY');

  if (detectedCategory !== null) {
    const filteredPool = records.filter(
      (record) => record.metadata?.category === detectedCategory
    );

    if (filteredPool.length > 0) {
      const filteredMatches = scoreChunkPool(
        filteredPool,
        queryEmbedding,
        effectiveQuery,
        topK,
        minScore
      );
      const topScore = filteredMatches[0]?.score ?? 0;

      // Safe Fallback Guard: re-score all chunks if < 2 matches or topScore < minScore
      if (filteredMatches.length >= 2 && topScore >= minScore) {
        return {
          matches: filteredMatches,
          detectedCategory,
          effectiveCategory: detectedCategory,
          usedFallback: false,
          candidatePoolSize: filteredPool.length,
          normalizedQuery: effectiveQuery,
        };
      }

      const fullMatches = scoreChunkPool(
        records,
        queryEmbedding,
        effectiveQuery,
        topK,
        minScore
      );
      return {
        matches: fullMatches,
        detectedCategory,
        effectiveCategory: null,
        usedFallback: true,
        candidatePoolSize: records.length,
        normalizedQuery: effectiveQuery,
      };
    }
  }

  const fullMatches = scoreChunkPool(
    records,
    queryEmbedding,
    effectiveQuery,
    topK,
    minScore
  );
  return {
    matches: fullMatches,
    detectedCategory,
    effectiveCategory: null,
    usedFallback: false,
    candidatePoolSize: records.length,
    normalizedQuery: effectiveQuery,
  };
}

export async function searchPolicyChunks(
  question: string,
  topK = 3,
  minScore = 0.55
): Promise<PolicyChunkMatch[]> {
  const detailed = await searchPolicyChunksDetailed(question, topK, minScore);
  return detailed.matches;
}
