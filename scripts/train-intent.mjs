import fs from 'fs';
import Module from 'node:module';
import path from 'path';
import ts from 'typescript';

function loadNativeNlp() {
  const fullPath = path.resolve(process.cwd(), 'lib/chatbot/nativeNlp.ts');
  const src = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = new Module(fullPath);
  mod.filename = fullPath;
  mod.paths = Module._nodeModulePaths(path.dirname(fullPath));
  mod._compile(transpiled, fullPath);
  return mod.exports;
}

const { tokenizeAndStem, NaiveBayesClassifier } = loadNativeNlp();

const DATASET_PATH = path.join(process.cwd(), 'data', 'intent-dataset.json');
const ABBREVIATIONS_PATH = path.join(
  process.cwd(),
  'data',
  'abbreviations.json'
);
const MODEL_PATH = path.join(process.cwd(), 'data', 'intent-model.json');

const CLOCK_TOKEN_REGEX = /^\d{1,2}(?::\d{2}(?::\d{2})?)?$/;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function loadDictionary() {
  const raw = JSON.parse(fs.readFileSync(ABBREVIATIONS_PATH, 'utf-8'));
  const multiWord = Object.entries(raw.multiWord || {})
    .sort((a, b) => b[0].length - a[0].length)
    .map(([key, replacement]) => [
      new RegExp(
        `(?<![a-z0-9_/@+])${escapeRegex(key.toLowerCase())}(?![a-z0-9_/@+])`,
        'g'
      ),
      replacement.toLowerCase(),
    ]);
  return {
    multiWord,
    singleWord: raw.singleWord || {},
  };
}

function normalizeQueryText(rawText, dict) {
  let working = String(rawText || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s@/+\-&:']/g, ' ')
    .replace(/(^|\s)'+|'+(\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [pattern, replacement] of dict.multiWord) {
    working = working.replace(pattern, replacement);
  }

  const tokens = working.split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const prev = i > 0 ? tokens[i - 1] : '';
    if (
      token.startsWith('/') ||
      token.startsWith('@') ||
      token.includes('/') ||
      token.includes('+') ||
      (token === 'pm' && CLOCK_TOKEN_REGEX.test(prev))
    ) {
      out.push(token);
      continue;
    }
    const bare = token.replace(/:+$/, '');
    const suffix = token.slice(bare.length);
    if (bare && Object.prototype.hasOwnProperty.call(dict.singleWord, bare)) {
      out.push(`${dict.singleWord[bare]}${suffix}`);
    } else {
      out.push(token);
    }
  }

  return out
    .join(' ')
    .replace(/[^a-z0-9\s']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractIntentFeatures(rawText, dict) {
  const normalized = normalizeQueryText(rawText, dict);
  if (!normalized) return [];
  const unigrams = tokenizeAndStem(normalized, true);
  if (!Array.isArray(unigrams) || unigrams.length === 0) return [];
  const features = [...unigrams];
  for (let i = 0; i < unigrams.length - 1; i += 1) {
    features.push(`${unigrams[i]}_${unigrams[i + 1]}`);
  }
  return features;
}

function main() {
  if (!fs.existsSync(DATASET_PATH)) {
    throw new Error(`Missing dataset at ${DATASET_PATH}. Run generate-intent-data first.`);
  }

  const dict = loadDictionary();
  const dataset = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf-8'));
  const samples = Array.isArray(dataset.samples) ? dataset.samples : [];

  const classifier = new NaiveBayesClassifier();
  const vocab = new Set();
  const classFeatureCounts = {};

  for (const sample of samples) {
    const features = extractIntentFeatures(sample.text, dict);
    if (features.length === 0) continue;
    classifier.addDocument(features, sample.intent);
    classFeatureCounts[sample.intent] =
      (classFeatureCounts[sample.intent] || 0) + features.length;
    for (const f of features) vocab.add(f);
  }

  classifier.train();
  fs.writeFileSync(MODEL_PATH, JSON.stringify(classifier), 'utf-8');

  console.log(
    `Trained BayesClassifier on ${samples.length} samples (${vocab.size} unique unigram+bigram features) -> ${MODEL_PATH}`
  );
  console.log('Class feature counts:', classFeatureCounts);
}

main();
