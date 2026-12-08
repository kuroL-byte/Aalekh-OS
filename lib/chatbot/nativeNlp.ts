/**
 * Pure TypeScript, zero-dependency NLP utilities (word tokenizer, Porter stemmer,
 * Jaro-Winkler similarity, and serialized Naive Bayes classifier).
 * Replaces `natural` so serverless bundles stay lightweight and crash-free.
 */

export interface SerializedNaiveBayesInner {
  classFeatures: Record<string, Record<string, number>>;
  classTotals: Record<string, number>;
  totalExamples: number;
  smoothing?: number;
}

export interface SerializedNaiveBayesModel {
  classifier: SerializedNaiveBayesInner;
  docs: Array<{ label: string; text: string[] | string }>;
  features: Record<string, number>;
  lastAdded?: number;
}

export interface ClassificationScore {
  label: string;
  value: number;
}

const DEFAULT_STOPWORDS = new Set([
  'about', 'after', 'all', 'also', 'am', 'an', 'and', 'another', 'any', 'are',
  'as', 'at', 'be', 'because', 'been', 'before', 'being', 'between', 'both',
  'but', 'by', 'came', 'can', 'come', 'could', 'did', 'do', 'does', 'each',
  'for', 'from', 'get', 'got', 'has', 'had', 'he', 'have', 'her', 'here',
  'him', 'himself', 'his', 'how', 'if', 'in', 'into', 'is', 'it', 'its',
  'like', 'make', 'many', 'me', 'might', 'more', 'most', 'much', 'must', 'my',
  'never', 'now', 'of', 'on', 'only', 'or', 'other', 'our', 'out', 'over',
  'said', 'same', 'see', 'should', 'since', 'some', 'still', 'such', 'take',
  'than', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they',
  'this', 'those', 'through', 'to', 'too', 'under', 'up', 'very', 'was', 'way',
  'we', 'well', 'were', 'what', 'where', 'which', 'while', 'who', 'with',
  'would', 'you', 'your', 'a', 'i',
]);

const STEP2_REPLACEMENTS: Array<[string, string, string]> = [
  ['ational', '', 'ate'],
  ['tional', '', 'tion'],
  ['enci', '', 'ence'],
  ['anci', '', 'ance'],
  ['izer', '', 'ize'],
  ['abli', '', 'able'],
  ['bli', '', 'ble'],
  ['alli', '', 'al'],
  ['entli', '', 'ent'],
  ['eli', '', 'e'],
  ['ousli', '', 'ous'],
  ['ization', '', 'ize'],
  ['ation', '', 'ate'],
  ['ator', '', 'ate'],
  ['alism', '', 'al'],
  ['iveness', '', 'ive'],
  ['fulness', '', 'ful'],
  ['ousness', '', 'ous'],
  ['aliti', '', 'al'],
  ['iviti', '', 'ive'],
  ['biliti', '', 'ble'],
  ['logi', '', 'log'],
];

const STEP3_REPLACEMENTS: Array<[string, string, string]> = [
  ['icate', '', 'ic'],
  ['ative', '', ''],
  ['alize', '', 'al'],
  ['iciti', '', 'ic'],
  ['ical', '', 'ic'],
  ['ful', '', ''],
  ['ness', '', ''],
];

const STEP1B_POST_REPLACEMENTS: Array<[string, string, string]> = [
  ['at', '', 'ate'],
  ['bl', '', 'ble'],
  ['iz', '', 'ize'],
];

function categorizeGroups(token: string): string {
  return token
    .replace(/[^aeiouy]+y/g, 'CV')
    .replace(/[aeiou]+/g, 'V')
    .replace(/[^V]+/g, 'C');
}

function categorizeChars(token: string): string {
  return token
    .replace(/[^aeiouy]y/g, 'CV')
    .replace(/[aeiou]/g, 'V')
    .replace(/[^V]/g, 'C');
}

function measure(token: string | null): number {
  if (!token) return -1;
  return categorizeGroups(token).replace(/^C/, '').replace(/V$/, '').length / 2;
}

function endsWithDoubleConsonant(token: string): boolean {
  return /([^aeiou])\1$/.test(token);
}

function attemptReplace(
  token: string,
  pattern: string | RegExp,
  replacement: string,
  callback?: (res: string) => string | null
): string | null {
  let result: string | null = null;

  if (typeof pattern === 'string') {
    if (token.endsWith(pattern)) {
      result = token.slice(0, token.length - pattern.length) + replacement;
    }
  } else if (pattern.test(token)) {
    result = token.replace(pattern, replacement);
  }

  if (result !== null && result !== '' && callback) {
    return callback(result);
  }
  return result;
}

function attemptReplacePatterns(
  token: string,
  replacements: Array<[string, string, string]>,
  measureThreshold: number | null = null
): string {
  let replacement = token;

  for (const [pattern, probeReplacement, finalReplacement] of replacements) {
    if (
      measureThreshold === null ||
      measure(attemptReplace(token, pattern, probeReplacement)) > measureThreshold
    ) {
      replacement =
        attemptReplace(replacement, pattern, finalReplacement) || replacement;
    }
  }

  return replacement;
}

function replaceRegex(
  token: string,
  regex: RegExp,
  includeParts: number[],
  minimumMeasure: number
): string | null {
  let result = '';
  const parts = regex.exec(token);
  if (parts) {
    for (const idx of includeParts) {
      result += parts[idx] ?? '';
    }
  }

  return measure(result) > minimumMeasure ? result : null;
}

function step1a(token: string): string {
  if (/(ss|i)es$/.test(token)) {
    return token.replace(/(ss|i)es$/, '$1');
  }
  if (token.endsWith('s') && token.slice(-2, -1) !== 's' && token.length > 2) {
    return token.slice(0, -1);
  }
  return token;
}

function step1b(token: string): string {
  if (token.endsWith('eed')) {
    if (measure(token.slice(0, token.length - 3)) > 0) {
      return token.replace(/eed$/, 'ee');
    }
    return token;
  }

  const result = attemptReplace(token, /(ed|ing)$/, '', (stripped) => {
    if (!categorizeGroups(stripped).includes('V')) {
      return null;
    }

    const post = attemptReplacePatterns(stripped, STEP1B_POST_REPLACEMENTS);
    if (post !== stripped) {
      return post;
    }

    if (endsWithDoubleConsonant(stripped) && /[^lsz]$/.test(stripped)) {
      return stripped.replace(/([^aeiou])\1$/, '$1');
    }

    if (
      measure(stripped) === 1 &&
      categorizeChars(stripped).slice(-3) === 'CVC' &&
      /[^wxy]$/.test(stripped)
    ) {
      return `${stripped}e`;
    }

    return stripped;
  });

  return result || token;
}

function step1c(token: string): string {
  const groups = categorizeGroups(token);
  if (token.endsWith('y') && groups.slice(0, -1).includes('V')) {
    return token.replace(/y$/, 'i');
  }
  return token;
}

function step2(token: string): string {
  return attemptReplacePatterns(token, STEP2_REPLACEMENTS, 0) || token;
}

function step3(token: string): string {
  return attemptReplacePatterns(token, STEP3_REPLACEMENTS, 0) || token;
}

function step4(token: string): string {
  return (
    replaceRegex(
      token,
      /^(.+?)(al|ance|ence|er|ic|able|ible|ant|ement|ment|ent|ou|ism|ate|iti|ous|ive|ize)$/,
      [1],
      1
    ) ||
    replaceRegex(token, /^(.+?)(s|t)(ion)$/, [1, 2], 1) ||
    token
  );
}

function step5a(token: string): string {
  const m = measure(token.replace(/e$/, ''));
  if (
    m > 1 ||
    (m === 1 &&
      !(categorizeChars(token).slice(-4, -1) === 'CVC' && /[^wxy].$/.test(token)))
  ) {
    return token.replace(/e$/, '');
  }
  return token;
}

function step5b(token: string): string {
  if (measure(token) > 1) {
    return token.replace(/ll$/, 'l');
  }
  return token;
}

/**
 * English Porter Stemmer (Porter 1980), compatible with pre-computed stems in
 * `data/intent-model.json` and `data/vector-store.json`.
 */
export function porterStem(token: string): string {
  const normalized = String(token || '');
  if (normalized.length < 3) return normalized;
  return step5b(
    step5a(
      step4(
        step3(step2(step1c(step1b(step1a(normalized.toLowerCase())))))
      )
    )
  );
}

/**
 * Splits text on non-word delimiters (`a-z`, `0-9`, `'`, `-`, `/`), trimming empty edges.
 */
export function tokenizeWords(text: string): string[] {
  return String(text || '')
    .split(/[^a-zA-Z0-9'\-/]+/)
    .filter(Boolean);
}

/**
 * Lowercases text, tokenizes words, optionally removes stopwords, and applies Porter stemming.
 */
export function tokenizeAndStem(text: string, keepStops = false): string[] {
  const tokens = tokenizeWords(String(text || '').toLowerCase());
  const out: string[] = [];
  for (const token of tokens) {
    if (keepStops || !DEFAULT_STOPWORDS.has(token)) {
      out.push(porterStem(token));
    }
  }
  return out;
}

function jaroDistance(s1: string, s2: string): number {
  if (!s1 || !s2) return 0;

  const matchWindow = Math.max(
    0,
    Math.floor(Math.max(s1.length, s2.length) / 2) - 1
  );
  const matches1 = new Array<boolean>(s1.length);
  const matches2 = new Array<boolean>(s2.length);
  let matched = 0;

  for (let i = 0; i < s1.length; i += 1) {
    const start = Math.max(0, i - matchWindow);
    const end = Math.min(i + matchWindow + 1, s2.length);
    for (let k = start; k < end; k += 1) {
      if (matches2[k] || s1[i] !== s2[k]) continue;
      matches1[i] = true;
      matches2[k] = true;
      matched += 1;
      break;
    }
  }

  if (matched === 0) return 0;

  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < s1.length; i += 1) {
    if (!matches1[i]) continue;
    while (!matches2[k]) {
      k += 1;
    }
    if (s1[i] !== s2[k]) {
      transpositions += 1;
    }
    k += 1;
  }

  const t = transpositions / 2;
  return (matched / s1.length + matched / s2.length + (matched - t) / matched) / 3;
}

/**
 * Computes Jaro-Winkler similarity score in [0, 1] between two strings.
 */
export function jaroWinklerSimilarity(
  s1: string,
  s2: string,
  ignoreCase = false
): number {
  if (typeof s1 !== 'string' || typeof s2 !== 'string') return 0;
  const a = ignoreCase ? s1.toLowerCase() : s1;
  const b = ignoreCase ? s2.toLowerCase() : s2;
  if (a === b) return 1;

  const jaro = jaroDistance(a, b);
  let prefixLen = 0;
  while (
    prefixLen < 4 &&
    prefixLen < a.length &&
    prefixLen < b.length &&
    a[prefixLen] === b[prefixLen]
  ) {
    prefixLen += 1;
  }

  return jaro + prefixLen * 0.1 * (1 - jaro);
}

/**
 * Zero-dependency Multinomial Naive Bayes classifier binary-feature model
 * matching the serialized structure of `data/intent-model.json`.
 */
export class NaiveBayesClassifier {
  classifier: SerializedNaiveBayesInner;
  docs: Array<{ label: string; text: string[] }>;
  features: Record<string, number>;
  lastAdded: number;
  keepStops: boolean;

  constructor(smoothing = 1.0) {
    this.classifier = {
      classFeatures: {},
      classTotals: {},
      totalExamples: 1,
      smoothing: Number.isFinite(smoothing) ? smoothing : 1.0,
    };
    this.docs = [];
    this.features = {};
    this.lastAdded = 0;
    this.keepStops = false;
  }

  addDocument(text: string[] | string, classification: string): void {
    if (classification === undefined || classification === null) return;
    const label = String(classification).trim();
    const tokens =
      typeof text === 'string'
        ? tokenizeAndStem(text, this.keepStops)
        : Array.isArray(text)
          ? text
          : [];

    if (tokens.length === 0) return;

    this.docs.push({ label, text: tokens });
    for (const token of tokens) {
      this.features[token] = (this.features[token] || 0) + 1;
    }
  }

  private textToFeatures(observation: string[] | string): number[] {
    const tokens =
      typeof observation === 'string'
        ? tokenizeAndStem(observation, this.keepStops)
        : observation;
    const tokenSet = new Set(tokens);
    const featureKeys = Object.keys(this.features);
    const vec = new Array<number>(featureKeys.length);

    for (let i = 0; i < featureKeys.length; i += 1) {
      vec[i] = tokenSet.has(featureKeys[i]) ? 1 : 0;
    }
    return vec;
  }

  private addExample(observation: number[], label: string): void {
    const smoothing = this.classifier.smoothing ?? 1.0;
    if (!this.classifier.classFeatures[label]) {
      this.classifier.classFeatures[label] = {};
      this.classifier.classTotals[label] = 1;
    }

    this.classifier.totalExamples += 1;
    this.classifier.classTotals[label] += 1;

    for (let i = 0; i < observation.length; i += 1) {
      if (!observation[i]) continue;
      const existing = this.classifier.classFeatures[label][i];
      this.classifier.classFeatures[label][i] = existing
        ? existing + 1
        : 1 + smoothing;
    }
  }

  train(): void {
    for (let i = this.lastAdded; i < this.docs.length; i += 1) {
      const vec = this.textToFeatures(this.docs[i].text);
      this.addExample(vec, this.docs[i].label);
      this.lastAdded += 1;
    }
  }

  private probabilityOfClass(observation: number[], label: string): number {
    const smoothing = this.classifier.smoothing ?? 1.0;
    const labelFeatures = this.classifier.classFeatures[label] || {};
    const classTotal = this.classifier.classTotals[label] || 1;
    let logProb = 0;

    for (let i = 0; i < observation.length; i += 1) {
      if (observation[i]) {
        const count = labelFeatures[i] || smoothing;
        logProb += Math.log(count / classTotal);
      }
    }

    return (
      (classTotal / (this.classifier.totalExamples || 1)) * Math.exp(logProb)
    );
  }

  getClassifications(observation: string[] | string): ClassificationScore[] {
    const vec = this.textToFeatures(observation);
    const labels: ClassificationScore[] = [];

    for (const className of Object.keys(this.classifier.classFeatures)) {
      labels.push({
        label: className,
        value: this.probabilityOfClass(vec, className),
      });
    }

    return labels.sort((a, b) => b.value - a.value);
  }

  toJSON(): SerializedNaiveBayesModel {
    return {
      classifier: this.classifier,
      docs: this.docs,
      features: this.features,
      lastAdded: this.lastAdded,
    };
  }

  static restore(raw: unknown): NaiveBayesClassifier {
    if (!raw || typeof raw !== 'object') {
      throw new Error('Invalid serialized classifier payload.');
    }
    const data = raw as Partial<SerializedNaiveBayesModel>;
    if (!data.classifier?.classFeatures || !data.classifier?.classTotals) {
      throw new Error('Missing classifier tables in serialized payload.');
    }

    const instance = new NaiveBayesClassifier(
      data.classifier.smoothing ?? 1.0
    );
    instance.classifier = {
      classFeatures: data.classifier.classFeatures,
      classTotals: data.classifier.classTotals,
      totalExamples: data.classifier.totalExamples ?? 1,
      smoothing: data.classifier.smoothing ?? 1.0,
    };
    instance.docs = Array.isArray(data.docs)
      ? data.docs.map((doc) => ({
          label: doc.label,
          text: Array.isArray(doc.text)
            ? doc.text
            : tokenizeAndStem(String(doc.text || ''), true),
        }))
      : [];
    instance.features = data.features || {};
    instance.lastAdded = data.lastAdded ?? instance.docs.length;
    return instance;
  }
}
