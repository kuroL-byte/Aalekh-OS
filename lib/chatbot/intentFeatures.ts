import { tokenizeAndStem } from '@/lib/chatbot/nativeNlp';
import { normalizeUserQuery } from '@/lib/chatbot/queryNormalizer';

/**
 * Shared text normalization applied identically at model training time and runtime.
 */
export function normalizeIntentText(rawText: string): string {
  const { normalizedQuery } = normalizeUserQuery(rawText);
  return normalizedQuery
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts Porter-stemmed unigrams and adjacent bigrams while retaining stopwords
 * (keepStops = true) so phrases like "who are you" and "my leave balance" keep
 * their discriminative conversational & personal-lookup bigrams.
 */
export function extractIntentFeatures(rawText: string): string[] {
  const normalized = normalizeIntentText(rawText);
  if (!normalized) return [];

  const unigrams = tokenizeAndStem(normalized, true);
  if (!Array.isArray(unigrams) || unigrams.length === 0) {
    return [];
  }

  const features: string[] = [...unigrams];
  for (let i = 0; i < unigrams.length - 1; i += 1) {
    features.push(`${unigrams[i]}_${unigrams[i + 1]}`);
  }

  return features;
}
