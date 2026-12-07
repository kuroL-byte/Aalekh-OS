import natural from 'natural';
import nlp from 'compromise';
import {
  classifyIntent as classifyIntent4Class,
  type IntentLabel,
} from '@/lib/chatbot/intentClassifier';

export type ChatIntent = IntentLabel;

export interface IntentClassification {
  intent: ChatIntent;
  confidence: number;
  runnerUpIntent: IntentLabel;
  confidenceMargin: number;
  allScores: Record<IntentLabel, number>;
}

export interface ExtractedEntities {
  numbers: string[];
  nouns: string[];
  dateMentions: string[];
}

const STOPWORDS = new Set([
  'the',
  'is',
  'are',
  'was',
  'were',
  'a',
  'an',
  'in',
  'on',
  'at',
  'to',
  'for',
  'of',
  'with',
  'and',
  'or',
  'what',
  'how',
  'many',
  'do',
  'does',
  'i',
  'my',
  'me',
  'can',
  'please',
  'tell',
  'about',
  'company',
  'policy',
  'rule',
  'rules',
  'archemist',
  'regarding',
]);

const PRONOUN_NOUN_FILTER = new Set([
  'i',
  'me',
  'my',
  'mine',
  'you',
  'your',
  'we',
  'our',
  'us',
  'they',
  'them',
  'their',
  'he',
  'she',
  'it',
  'its',
  'this',
  'that',
  'these',
  'those',
]);

const wordTokenizer = new natural.WordTokenizer();
const porterStemmer = natural.PorterStemmer;

function normalizeEntityList(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of items) {
    const cleaned = raw
      .replace(/^[\s.,!?;:'"()[\]{}]+|[\s.,!?;:'"()[\]{}]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }

  return result;
}

/**
 * Delegates to the serialized 4-class Naive Bayes intent classifier
 * (POLICY_RAG, CHITCHAT, DB_LOOKUP, OUT_OF_SCOPE) with margin guardrails.
 */
export function classifyIntent(message: string): IntentClassification {
  const res = classifyIntent4Class(message);
  return {
    intent: res.intent,
    confidence: res.confidence,
    runnerUpIntent: res.runnerUpIntent,
    confidenceMargin: res.confidenceMargin,
    allScores: res.allScores,
  };
}

/**
 * Returns the routed intent ('POLICY_RAG' | 'CHITCHAT' | 'DB_LOOKUP' | 'OUT_OF_SCOPE').
 */
export function detectIntent(message: string): ChatIntent {
  return classifyIntent4Class(message).intent;
}

/**
 * Extracts structured numeric values, core nouns, and date/duration mentions via Compromise.
 */
export function extractEntities(message: string): ExtractedEntities {
  const cleaned = message.trim();
  if (!cleaned) {
    return { numbers: [], nouns: [], dateMentions: [] };
  }

  const doc = nlp(cleaned);
  const rawNumbers = doc.numbers().out('array') as string[];
  const rawNouns = doc.nouns().out('array') as string[];
  const rawDates = doc.match('(#Date|#Time|#Duration)+').out('array') as string[];

  const numbers = normalizeEntityList(rawNumbers);
  const nouns = normalizeEntityList(rawNouns).filter(
    (noun) => !PRONOUN_NOUN_FILTER.has(noun.toLowerCase())
  );
  const dateMentions = normalizeEntityList(rawDates);

  return { numbers, nouns, dateMentions };
}

/**
 * Lowercases text, keeps alphanumeric tokens (length >= 2), removes stopwords,
 * and returns deduplicated Porter stems.
 */
export function extractStems(text: string): string[] {
  if (!text) return [];

  const rawTokens = wordTokenizer.tokenize(text.toLowerCase()) ?? [];
  const seen = new Set<string>();
  const stems: string[] = [];

  for (const token of rawTokens) {
    const subTokens = token.match(/[a-z0-9]+/g);
    if (!subTokens) continue;

    for (const part of subTokens) {
      if (part.length < 2 || STOPWORDS.has(part)) continue;
      const stem = porterStemmer.stem(part);
      if (!stem || seen.has(stem)) continue;
      seen.add(stem);
      stems.push(stem);
    }
  }

  return stems;
}

/**
 * Computes a stem + fuzzy Jaro-Winkler bonus (up to +0.15) between a user query and chunk stems.
 */
export function computeNlpKeywordBonus(
  query: string,
  chunkStems: string[]
): number {
  const queryStems = extractStems(query);
  if (queryStems.length === 0 || chunkStems.length === 0) {
    return 0;
  }

  const chunkStemSet = new Set(chunkStems);
  const longChunkStems = chunkStems.filter((stem) => stem.length >= 4);
  let matchedCount = 0;

  for (const qStem of queryStems) {
    if (chunkStemSet.has(qStem)) {
      matchedCount += 1;
      continue;
    }

    if (qStem.length >= 4 && longChunkStems.length > 0) {
      const hasFuzzyMatch = longChunkStems.some(
        (cStem) => natural.JaroWinklerDistance(qStem, cStem) >= 0.9
      );
      if (hasFuzzyMatch) {
        matchedCount += 1;
      }
    }
  }

  return Math.min(1, matchedCount / queryStems.length) * 0.15;
}
