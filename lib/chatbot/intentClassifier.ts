import fs from 'fs';
import path from 'path';
import { NaiveBayesClassifier } from '@/lib/chatbot/nativeNlp';
import { extractIntentFeatures } from '@/lib/chatbot/intentFeatures';

export type IntentLabel =
  | 'POLICY_RAG'
  | 'CHITCHAT'
  | 'DB_LOOKUP'
  | 'OUT_OF_SCOPE';

export interface IntentScoreEntry {
  intent: IntentLabel;
  score: number;
}

export interface IntentClassificationResult {
  intent: IntentLabel;
  rawTopIntent: IntentLabel;
  confidence: number;
  runnerUpIntent: IntentLabel;
  confidenceMargin: number;
  allScores: Record<IntentLabel, number>;
}

export const CHITCHAT_MARGIN_THRESHOLD = 2.0;
export const OUT_OF_SCOPE_MARGIN_THRESHOLD = 1.75;
export const AMBIGUITY_MARGIN_THRESHOLD = 1.05;

const INTENT_MODEL_PATH = path.join(process.cwd(), 'data', 'intent-model.json');

interface RawClassifier {
  getClassifications(
    observation: string[] | string
  ): Array<{ label: string; value: number }>;
  addDocument(doc: string[] | string, classification: string): void;
  train(): void;
}

const FALLBACK_SAMPLES: Array<{ text: string; label: IntentLabel }> = [
  { text: 'hi', label: 'CHITCHAT' },
  { text: 'hello', label: 'CHITCHAT' },
  { text: 'good morning', label: 'CHITCHAT' },
  { text: 'how are you', label: 'CHITCHAT' },
  { text: 'who are you', label: 'CHITCHAT' },
  { text: 'what can you do', label: 'CHITCHAT' },
  { text: 'thanks', label: 'CHITCHAT' },
  { text: 'thank you', label: 'CHITCHAT' },
  { text: 'bye', label: 'CHITCHAT' },
  { text: 'how many leaves do i have left', label: 'DB_LOOKUP' },
  { text: 'check my casual leave and sick leave balance', label: 'DB_LOOKUP' },
  { text: 'show my attendance log', label: 'DB_LOOKUP' },
  { text: 'check my duty calendar', label: 'DB_LOOKUP' },
  { text: 'what is the weather in mumbai today', label: 'OUT_OF_SCOPE' },
  { text: 'write a python script to sort a list', label: 'OUT_OF_SCOPE' },
  { text: 'recommend a dinner recipe', label: 'OUT_OF_SCOPE' },
  { text: 'what are the official shift timings', label: 'POLICY_RAG' },
  { text: 'how does the leave approval workflow work', label: 'POLICY_RAG' },
  { text: 'what happens when i close my browser tab', label: 'POLICY_RAG' },
  { text: 'where to upload daily site report photos', label: 'POLICY_RAG' },
  { text: 'good for construction drawing revision rules', label: 'POLICY_RAG' },
  { text: 'procurement indent purchase order workflow', label: 'POLICY_RAG' },
];

let cachedClassifier: RawClassifier | null = null;

function buildFallbackClassifier(): RawClassifier {
  const classifier =
    new NaiveBayesClassifier() as unknown as RawClassifier;
  for (const sample of FALLBACK_SAMPLES) {
    const features = extractIntentFeatures(sample.text);
    if (features.length > 0) {
      classifier.addDocument(features, sample.label);
    }
  }
  classifier.train();
  return classifier;
}

function getIntentClassifier(): RawClassifier {
  if (cachedClassifier) {
    return cachedClassifier;
  }

  if (fs.existsSync(INTENT_MODEL_PATH)) {
    try {
      const raw = fs.readFileSync(INTENT_MODEL_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      const restored = NaiveBayesClassifier.restore(
        parsed
      ) as unknown as RawClassifier;
      if (restored && typeof restored.getClassifications === 'function') {
        cachedClassifier = restored;
        return cachedClassifier;
      }
    } catch (error) {
      console.error(
        'Failed to restore data/intent-model.json; using fallback classifier:',
        error
      );
    }
  }

  cachedClassifier = buildFallbackClassifier();
  return cachedClassifier;
}

export function resetIntentClassifierCache() {
  cachedClassifier = null;
}

function normalizeClassScores(
  classifications: Array<{ label: string; value: number }>
): IntentScoreEntry[] {
  const validLabels: IntentLabel[] = [
    'POLICY_RAG',
    'CHITCHAT',
    'DB_LOOKUP',
    'OUT_OF_SCOPE',
  ];
  const rawMap: Record<IntentLabel, number> = {
    POLICY_RAG: 0,
    CHITCHAT: 0,
    DB_LOOKUP: 0,
    OUT_OF_SCOPE: 0,
  };

  for (const item of classifications) {
    if (
      validLabels.includes(item.label as IntentLabel) &&
      Number.isFinite(item.value)
    ) {
      rawMap[item.label as IntentLabel] = item.value;
    }
  }

  const values = validLabels.map((label) => rawMap[label]);
  const hasNegative = values.some((v) => v < 0);

  if (hasNegative) {
    const maxVal = Math.max(...values);
    const exps = values.map((v) => Math.exp(v - maxVal));
    const sumExp = exps.reduce((a, b) => a + b, 0) || 1;
    return validLabels
      .map((intent, idx) => ({
        intent,
        score: exps[idx] / sumExp,
      }))
      .sort((a, b) => b.score - a.score);
  }

  const total = values.reduce((a, b) => a + Math.max(0, b), 0);
  if (total <= 0) {
    return validLabels.map((intent) => ({
      intent,
      score: 0.25,
    }));
  }

  return validLabels
    .map((intent, idx) => ({
      intent,
      score: Math.max(0, values[idx]) / total,
    }))
    .sort((a, b) => b.score - a.score);
}

/**
 * Classifies a user message into POLICY_RAG, CHITCHAT, DB_LOOKUP, or OUT_OF_SCOPE
 * using unigram + bigram Porter features and normalized Naive Bayes probability margins.
 */
export function classifyIntent(rawMessage: string): IntentClassificationResult {
  const features = extractIntentFeatures(rawMessage);
  const emptyScores: Record<IntentLabel, number> = {
    POLICY_RAG: 1,
    CHITCHAT: 0,
    DB_LOOKUP: 0,
    OUT_OF_SCOPE: 0,
  };

  if (features.length === 0) {
    return {
      intent: 'POLICY_RAG',
      rawTopIntent: 'POLICY_RAG',
      confidence: 1,
      runnerUpIntent: 'POLICY_RAG',
      confidenceMargin: 1,
      allScores: emptyScores,
    };
  }

  const classifier = getIntentClassifier();
  const raw = classifier.getClassifications(features);
  const sorted = normalizeClassScores(raw);

  const top = sorted[0];
  const runnerUp = sorted[1] || sorted[0];

  const allScores: Record<IntentLabel, number> = {
    POLICY_RAG: 0,
    CHITCHAT: 0,
    DB_LOOKUP: 0,
    OUT_OF_SCOPE: 0,
  };
  for (const entry of sorted) {
    allScores[entry.intent] = Number(entry.score.toFixed(6));
  }

  let confidenceMargin = 1;
  if (runnerUp.score > 0) {
    confidenceMargin = top.score / runnerUp.score;
  } else if (top.score > 0) {
    confidenceMargin = Infinity;
  }

  let finalIntent: IntentLabel = top.intent;

  if (top.intent === 'CHITCHAT') {
    finalIntent =
      confidenceMargin >= CHITCHAT_MARGIN_THRESHOLD ? 'CHITCHAT' : 'POLICY_RAG';
  } else if (top.intent === 'OUT_OF_SCOPE') {
    finalIntent = 'OUT_OF_SCOPE';
  } else if (confidenceMargin < AMBIGUITY_MARGIN_THRESHOLD) {
    finalIntent = 'POLICY_RAG';
  }

  return {
    intent: finalIntent,
    rawTopIntent: top.intent,
    confidence: Number(top.score.toFixed(6)),
    runnerUpIntent: runnerUp.intent,
    confidenceMargin: Number.isFinite(confidenceMargin)
      ? Number(confidenceMargin.toFixed(2))
      : 9999,
    allScores,
  };
}
