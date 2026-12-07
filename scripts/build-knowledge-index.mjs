import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { GoogleGenAI } from '@google/genai';

const ROOT = process.cwd();
const VECTOR_STORE_PATH = path.join(ROOT, 'data', 'vector-store.json');
const KNOWLEDGE_DOCS_DIR = path.join(ROOT, 'data', 'knowledge-docs');

function loadEnvLocal() {
  if (
    process.env.GEMINI_API_KEY &&
    process.env.GEMINI_API_KEY !== 'your_api_key_here'
  ) {
    return;
  }
  const envPath = path.join(ROOT, '.env.local');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
    if (key && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

/**
 * Minimal pure-Node ZIP entry reader using Central Directory headers
 * so `.docx` XML files extract without external dependencies or Python.
 */
function readZipEntry(zipBuffer, targetEntryName) {
  let eocdOffset = -1;
  for (let i = zipBuffer.length - 22; i >= Math.max(0, zipBuffer.length - 65557); i -= 1) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP/DOCX archive: EOCD signature not found.');
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  let cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

  for (let entryIdx = 0; entryIdx < totalEntries; entryIdx += 1) {
    if (zipBuffer.readUInt32LE(cdOffset) !== 0x02014b50) {
      break;
    }
    const compressionMethod = zipBuffer.readUInt16LE(cdOffset + 10);
    const compressedSize = zipBuffer.readUInt32LE(cdOffset + 20);
    const fileNameLen = zipBuffer.readUInt16LE(cdOffset + 28);
    const extraLen = zipBuffer.readUInt16LE(cdOffset + 30);
    const commentLen = zipBuffer.readUInt16LE(cdOffset + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cdOffset + 42);
    const entryName = zipBuffer
      .subarray(cdOffset + 46, cdOffset + 46 + fileNameLen)
      .toString('utf-8');

    cdOffset += 46 + fileNameLen + extraLen + commentLen;

    if (entryName !== targetEntryName) continue;

    if (zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Invalid local file header for ${targetEntryName}`);
    }
    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = zipBuffer.subarray(dataStart, dataStart + compressedSize);

    if (compressionMethod === 0) return rawSlice;
    if (compressionMethod === 8) return zlib.inflateRawSync(rawSlice);
    throw new Error(`Unsupported ZIP compression method ${compressionMethod}`);
  }

  throw new Error(`Entry ${targetEntryName} not found in archive.`);
}

function decodeXmlEntities(str) {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#([0-9]+);/g, (_, dec) =>
      String.fromCodePoint(parseInt(dec, 10))
    )
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractParagraphText(pXml) {
  const tokens = [];
  const textTagRegex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>/g;
  let match;
  while ((match = textTagRegex.exec(pXml)) !== null) {
    if (match[1] !== undefined) {
      tokens.push(decodeXmlEntities(match[1]));
    } else if (match[0].startsWith('<w:tab')) {
      tokens.push(' ');
    } else {
      tokens.push('\n');
    }
  }
  return tokens
    .join('')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function extractDocxBlocks(docxPath) {
  const buf = fs.readFileSync(docxPath);
  const xml = readZipEntry(buf, 'word/document.xml').toString('utf-8');
  const bodyMatch = xml.match(/<w:body>([\s\S]*)<\/w:body>/);
  const bodyXml = bodyMatch ? bodyMatch[1] : xml;

  const blocks = [];
  let cursor = 0;

  while (cursor < bodyXml.length) {
    const nextP = bodyXml.indexOf('<w:p', cursor);
    const nextTbl = bodyXml.indexOf('<w:tbl', cursor);

    if (nextP === -1 && nextTbl === -1) break;

    if (nextTbl !== -1 && (nextP === -1 || nextTbl < nextP)) {
      const endTbl = bodyXml.indexOf('</w:tbl>', nextTbl);
      if (endTbl === -1) break;
      const tblXml = bodyXml.slice(nextTbl, endTbl + '</w:tbl>'.length);
      cursor = endTbl + '</w:tbl>'.length;

      const rows = tblXml.match(/<w:tr[\s>][\s\S]*?<\/w:tr>/g) || [];
      const tableLines = [];
      for (const rowXml of rows) {
        const cells = rowXml.match(/<w:tc[\s>][\s\S]*?<\/w:tc>/g) || [];
        const cellTexts = cells
          .map((cellXml) => {
            const pMatches = cellXml.match(/<w:p[\s>][\s\S]*?<\/w:p>/g) || [];
            return pMatches
              .map(extractParagraphText)
              .filter(Boolean)
              .join(' ');
          })
          .map((s) => s.trim())
          .filter(Boolean);
        if (cellTexts.length > 0) {
          tableLines.push(cellTexts.join(' | '));
        }
      }
      if (tableLines.length > 0) {
        blocks.push({ type: 'table', lines: tableLines, text: tableLines.join('\n') });
      }
    } else {
      // Ensure '<w:p>' or '<w:p ' (not '<w:pPr' etc.)
      if (!/^<w:p(?:[\s>])/.test(bodyXml.slice(nextP, nextP + 6))) {
        cursor = nextP + 4;
        continue;
      }
      const endP = bodyXml.indexOf('</w:p>', nextP);
      if (endP === -1) break;
      const pXml = bodyXml.slice(nextP, endP + '</w:p>'.length);
      cursor = endP + '</w:p>'.length;

      const text = extractParagraphText(pXml);
      if (!text) continue;

      const styleMatch = pXml.match(/<w:pStyle\s+w:val="([^"]+)"/);
      const pStyle = styleMatch ? styleMatch[1] : '';
      const hasBoldOnly =
        /<w:b(?:\s+w:val="(?:true|1)")?\s*\/>/.test(pXml) && text.length <= 90;
      const isHeading =
        /^Heading\d/i.test(pStyle) ||
        /^Title$/i.test(pStyle) ||
        /^\d+(?:\.\d+)?\.\s+[A-Z]/.test(text) ||
        (hasBoldOnly && !/[.,;]$/.test(text) && text.split(/\s+/).length <= 10);

      blocks.push({
        type: isHeading ? 'heading' : 'paragraph',
        style: pStyle,
        text,
      });
    }
  }

  return blocks;
}

const KNOWN_HEADINGS = new Set([
  'purpose',
  'purpose and applicability',
  'applicability',
  'coverage and applicability',
  'guidelines',
  'policy details',
  'definition',
  'process for registering complaint',
  'formal redressal',
  'appellant committee',
  'complaints made with a malicious intent',
  'confidentiality clause',
  'harassment caused/faced by a deputee (third party)',
  'roles and responsibility of employees',
  'disciplinary actions',
  'disciplinary action',
  'phishing',
  'arrival and late marks',
  'leave rules',
  'working hours',
  'payroll and expenses',
  'attire',
  'confidentiality, security and conduct',
  'prevention of sexual harassment',
  'exit and separation',
  'full and final settlement',
  'handover process',
  'absconding',
]);

function looksLikeSectionHeading(block) {
  if (block.type !== 'paragraph' && block.type !== 'heading') return false;
  const clean = block.text.trim();
  if (!clean || clean.length > 90) return false;
  if (/^\d+(?:\.\d+)?\.\s+[A-Za-z]/.test(clean)) return true;
  if (KNOWN_HEADINGS.has(clean.toLowerCase())) return true;
  return block.type === 'heading' && clean.split(/\s+/).length <= 10;
}

function splitLongText(text, targetSize = 750, maxSize = 920) {
  if (text.length <= maxSize) return [text];

  const pieces = [];
  const sentences = text.split(/(?<=[.!?])\s+|\n+/);
  let current = '';

  for (const s of sentences) {
    const part = s.trim();
    if (!part) continue;
    if (!current) {
      current = part;
    } else if (current.length + 1 + part.length <= maxSize) {
      current = `${current} ${part}`;
    } else {
      pieces.push(current);
      current = part;
    }
    if (current.length >= targetSize) {
      pieces.push(current);
      current = '';
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

const DOC_CONFIGS = [
  {
    fileName: 'General_HR_Policies_v2.docx',
    docTitle: 'General HR Policies (v2.0)',
    category: 'hr_policies',
    docVersion: 'v2.0',
  },
  {
    fileName: 'Late Sitting Policy_v2 (1).docx',
    docTitle: 'Late Sitting Policy (v2.0)',
    category: 'late_sitting',
    docVersion: 'v2.0',
  },
  {
    fileName: 'Exit_Policy_v1.docx',
    docTitle: 'Exit Policy (v1.0)',
    category: 'exit_policy',
    docVersion: 'v1.0',
  },
  {
    fileName: 'Disciplinary Action Policy_v1.docx',
    docTitle: 'Disciplinary Action Policy (v1.0)',
    category: 'disciplinary_policy',
    docVersion: 'v1.0',
  },
  {
    fileName: 'Prevention of Discrimination and Sexual Harassment Policy_v1.docx',
    docTitle: 'Prevention of Discrimination & Sexual Harassment (POSH) Policy (v1.0)',
    category: 'posh_policy',
    docVersion: 'v1.0',
  },
];

function buildChunksForDocx(config) {
  const fullPath = path.join(KNOWLEDGE_DOCS_DIR, config.fileName);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing source DOCX: ${fullPath}`);
  }

  const blocks = extractDocxBlocks(fullPath);
  const sectionGroups = [];
  let currentSection = 'Document Control & Overview';
  let currentParagraphs = [];

  const flushGroup = () => {
    if (currentParagraphs.length === 0) return;
    sectionGroups.push({
      section: currentSection,
      text: currentParagraphs.join('\n'),
    });
    currentParagraphs = [];
  };

  for (const block of blocks) {
    if (block.type === 'table') {
      currentParagraphs.push(block.text);
      continue;
    }
    if (looksLikeSectionHeading(block)) {
      flushGroup();
      currentSection = block.text.replace(/\s+/g, ' ').trim();
    } else {
      currentParagraphs.push(block.text);
    }
  }
  flushGroup();

  // Merge tiny section groups (< 320 chars) with next if <= 820, split large ones
  const chunks = [];
  let pendingSection = '';
  let pendingBody = '';

  const emitChunk = (sec, body) => {
    const subParts = splitLongText(body.trim(), 740, 920);
    for (const part of subParts) {
      const prefix = `[Document: ${config.docTitle} | Section: ${sec}] `;
      chunks.push({
        section: `${config.docTitle} — ${sec}`,
        sectionTitle: `${config.docTitle} — ${sec}`,
        category: config.category,
        docVersion: config.docVersion,
        sourceFile: config.fileName,
        text: `${prefix}${part}`,
      });
    }
  };

  for (const grp of sectionGroups) {
    if (!pendingBody) {
      pendingSection = grp.section;
      pendingBody = grp.text;
      continue;
    }

    if (
      pendingBody.length < 300 &&
      pendingBody.length + 2 + grp.text.length <= 820
    ) {
      pendingSection = `${pendingSection} / ${grp.section}`;
      pendingBody = `${pendingBody}\n${grp.text}`;
    } else {
      emitChunk(pendingSection, pendingBody);
      pendingSection = grp.section;
      pendingBody = grp.text;
    }
  }
  if (pendingBody) {
    emitChunk(pendingSection, pendingBody);
  }

  return chunks;
}

async function embedWithRetry(ai, text, maxAttempts = 4) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const res = await ai.models.embedContent({
        model: 'gemini-embedding-001',
        contents: text,
        config: {
          taskType: 'RETRIEVAL_DOCUMENT',
          outputDimensionality: 768,
        },
      });
      const values = res?.embeddings?.[0]?.values;
      if (!Array.isArray(values) || values.length === 0) {
        throw new Error('Empty embedding vector returned.');
      }
      return values;
    } catch (err) {
      lastError = err;
      const delay = 600 * Math.pow(2, attempt - 1);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastError;
}

async function main() {
  const isDryRun = process.argv.includes('--dry-run');
  loadEnvLocal();

  const existingStore = fs.existsSync(VECTOR_STORE_PATH)
    ? JSON.parse(fs.readFileSync(VECTOR_STORE_PATH, 'utf-8'))
    : [];

  // Keep original 18 chunks from archemist-studio-os-policy.pdf untouched
  const basePdfChunks = existingStore
    .filter((r) => /^chunk-(\d+)$/.test(r.id) && Number(r.id.split('-')[1]) <= 18)
    .map((r) => ({
      id: r.id,
      chunkIndex: r.chunkIndex,
      section: r.section,
      totalPages: r.totalPages || 7,
      metadata: {
        category: r.metadata?.category || 'overview',
        sectionTitle: r.metadata?.sectionTitle || r.section || 'General Policy',
        docVersion: r.metadata?.docVersion || 'v2.0',
        sourceFile: 'archemist-studio-os-policy.pdf',
      },
      text: r.text,
      embedding: r.embedding,
    }));

  const newDocxChunks = [];
  for (const cfg of DOC_CONFIGS) {
    const chunks = buildChunksForDocx(cfg);
    console.log(
      `[DOCX] ${cfg.fileName} (${cfg.category}) -> ${chunks.length} chunks`
    );
    newDocxChunks.push(...chunks);
  }

  console.log(
    `Summary: ${basePdfChunks.length} preserved PDF chunks + ${newDocxChunks.length} new DOCX chunks = ${
      basePdfChunks.length + newDocxChunks.length
    } total chunks.`
  );

  if (isDryRun) {
    newDocxChunks.forEach((c, idx) => {
      console.log(
        `  [chunk-${basePdfChunks.length + idx + 1}] (${c.category}, ${c.text.length} chars) ${c.section}`
      );
      console.log(`    ${c.text.slice(0, 140).replace(/\n/g, ' ')}...`);
    });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your_api_key_here') {
    throw new Error('GEMINI_API_KEY missing or placeholder in environment.');
  }
  const ai = new GoogleGenAI({ apiKey });

  // Reuse any existing DOCX embeddings if exact text already exists, otherwise embed fresh
  const existingByText = new Map(
    existingStore
      .filter((r) => Array.isArray(r.embedding) && r.embedding.length === 768)
      .map((r) => [r.text, r.embedding])
  );

  const embeddedDocxRecords = [];
  for (let i = 0; i < newDocxChunks.length; i += 1) {
    const c = newDocxChunks[i];
    const id = `chunk-${basePdfChunks.length + i + 1}`;
    const cachedEmb = existingByText.get(c.text);
    const embedding = cachedEmb || (await embedWithRetry(ai, c.text));
    embeddedDocxRecords.push({
      id,
      chunkIndex: basePdfChunks.length + i,
      section: c.sectionTitle,
      totalPages: 7,
      metadata: {
        category: c.category,
        sectionTitle: c.sectionTitle,
        docVersion: c.docVersion,
        sourceFile: c.sourceFile,
      },
      text: c.text,
      embedding,
    });
    console.log(
      `  Embedded [${i + 1}/${newDocxChunks.length}] ${id} (${c.category}, ${c.text.length} chars)`
    );
  }

  const finalStore = [...basePdfChunks, ...embeddedDocxRecords];
  fs.writeFileSync(VECTOR_STORE_PATH, JSON.stringify(finalStore, null, 2), 'utf-8');
  console.log(
    `\nSuccessfully wrote ${finalStore.length} chunks to ${VECTOR_STORE_PATH}`
  );
}

main().catch((err) => {
  console.error('Failed to build knowledge index:', err);
  process.exit(1);
});
