import zlib from 'node:zlib';
import { parseBoqNumericCell, type BoqLineItemLike } from '@/lib/site/boqUtils';

interface PdfTextFragment {
  x: number;
  y: number;
  text: string;
}

const KNOWN_BOQ_UNITS_REGEX =
  /^(m2|m3|m|each|nos|no|point|pts|rmt|rm|sq\.?\s*m|sqm|sq\.?\s*ft|sqft|sft|cum|cft|cu\.?\s*m|kg|mt|bags?|ltr|ltrs|ls|l\.?s\.?|set|sets|ft|rft|pair|roll|lot)$/i;

const UNIT_CANONICAL_MAP: Record<string, string> = {
  m2: 'm2',
  sqm: 'Sq.m',
  'sq.m': 'Sq.m',
  'sq m': 'Sq.m',
  sqft: 'Sq.ft',
  sft: 'Sq.ft',
  'sq.ft': 'Sq.ft',
  'sq ft': 'Sq.ft',
  rmt: 'RMT',
  rm: 'RMT',
  nos: 'Nos',
  no: 'Nos',
  each: 'each',
  point: 'Point',
  pts: 'Point',
  cum: 'cum',
  'cu.m': 'cum',
  'cu m': 'cum',
  m3: 'cum',
  kg: 'kg',
  mt: 'MT',
  bag: 'Bags',
  bags: 'Bags',
  ltr: 'ltr',
  ltrs: 'ltr',
  ls: 'LS',
  'l.s': 'LS',
  'l.s.': 'LS',
  set: 'set',
  sets: 'set',
  m: 'm',
};

export function canonicalizeBoqUnit(rawUnit?: string | null): string {
  const trimmed = String(rawUnit || '').trim();
  if (!trimmed) return 'Nos';
  const normalized = trimmed.toLowerCase().replace(/\s+/g, ' ');
  return UNIT_CANONICAL_MAP[normalized] || trimmed;
}

function decodePdfLiteralString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) break;
    i += 1;
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else if (next === '(' || next === ')' || next === '\\') out += next;
    else if (next === '\r' && raw[i + 1] === '\n') i += 1;
    else if (next === '\n' || next === '\r') {
      // line continuation escape
    } else if (/[0-7]/.test(next)) {
      const oct = raw.slice(i, i + 3).match(/^[0-7]{1,3}/)?.[0] || next;
      i += oct.length - 1;
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += next;
    }
  }
  return out;
}

function decodePdfHexString(hexRaw: string): string {
  const cleaned = hexRaw.replace(/[^0-9a-fA-F]/g, '');
  if (!cleaned) return '';
  const padded = cleaned.length % 2 === 1 ? `${cleaned}0` : cleaned;
  const bytes: number[] = [];
  for (let i = 0; i < padded.length; i += 2) {
    bytes.push(parseInt(padded.slice(i, i + 2), 16));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let utf16 = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      utf16 += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return utf16;
  }
  return bytes
    .filter((b) => b >= 32 || b === 9 || b === 10)
    .map((b) => String.fromCharCode(b))
    .join('');
}

function extractBalancedLiteral(src: string, openIdx: number): { value: string; endIdx: number } {
  let depth = 0;
  let i = openIdx;
  let buf = '';
  for (; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === '\\') {
      buf += src.slice(i, i + 2);
      i += 1;
      continue;
    }
    if (ch === '(') {
      if (depth > 0) buf += '(';
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        return { value: decodePdfLiteralString(buf), endIdx: i };
      }
      buf += ')';
    } else {
      buf += ch;
    }
  }
  return { value: decodePdfLiteralString(buf), endIdx: src.length - 1 };
}

function tryDecompressPdfStream(rawBytes: Buffer, dictHeader: string): string | null {
  const looksFlate = /\/Filter\s*(\[[^\]]*\/FlateDecode|\/FlateDecode)/i.test(dictHeader);
  if (looksFlate) {
    // Strip optional leading CRLF / LF between stream keyword and deflate header
    let start = 0;
    if (rawBytes[0] === 0x0d && rawBytes[1] === 0x0a) start = 2;
    else if (rawBytes[0] === 0x0a || rawBytes[0] === 0x0d) start = 1;
    const sliced = rawBytes.subarray(start);
    try {
      return zlib.inflateSync(sliced).toString('latin1');
    } catch {
      try {
        return zlib.inflateRawSync(sliced).toString('latin1');
      } catch {
        return null;
      }
    }
  }
  const text = rawBytes.toString('latin1');
  return text.includes('BT') && (text.includes('Tj') || text.includes('TJ')) ? text : null;
}

function parseContentStreamFragments(streamText: string, pageOffsetY: number): PdfTextFragment[] {
  const fragments: PdfTextFragment[] = [];
  const btRegex = /\bBT\b([\s\S]*?)\bET\b/g;
  let blockMatch: RegExpExecArray | null;

  while ((blockMatch = btRegex.exec(streamText)) !== null) {
    const body = blockMatch[1];
    let x = 0;
    let y = 0;
    let leading = 14;
    const operands: string[] = [];

    let i = 0;
    while (i < body.length) {
      const ch = body[i];
      if (/\s/.test(ch)) {
        i += 1;
        continue;
      }
      if (ch === '%') {
        const nl = body.indexOf('\n', i);
        i = nl === -1 ? body.length : nl + 1;
        continue;
      }
      if (ch === '(') {
        const { value, endIdx } = extractBalancedLiteral(body, i);
        operands.push(`STR:${value}`);
        i = endIdx + 1;
        continue;
      }
      if (ch === '<' && body[i + 1] !== '<') {
        const closeIdx = body.indexOf('>', i + 1);
        if (closeIdx !== -1) {
          operands.push(`STR:${decodePdfHexString(body.slice(i + 1, closeIdx))}`);
          i = closeIdx + 1;
          continue;
        }
      }
      if (ch === '[') {
        // Collect TJ array contents as concatenated segments
        let j = i + 1;
        let combined = '';
        while (j < body.length && body[j] !== ']') {
          if (body[j] === '(') {
            const { value, endIdx } = extractBalancedLiteral(body, j);
            combined += value;
            j = endIdx + 1;
            continue;
          }
          if (body[j] === '<' && body[j + 1] !== '<') {
            const closeIdx = body.indexOf('>', j + 1);
            if (closeIdx !== -1) {
              combined += decodePdfHexString(body.slice(j + 1, closeIdx));
              j = closeIdx + 1;
              continue;
            }
          }
          const numMatch = body.slice(j).match(/^(-?\d+(?:\.\d+)?)/);
          if (numMatch) {
            const kern = Number(numMatch[1]);
            if (kern < -180 && combined && !combined.endsWith(' ')) {
              combined += ' ';
            }
            j += numMatch[1].length;
            continue;
          }
          j += 1;
        }
        operands.push(`STR:${combined}`);
        i = j + 1;
        continue;
      }

      const tokMatch = body.slice(i).match(/^[^\s()<>[\]/{}%]+/);
      if (!tokMatch) {
        i += 1;
        continue;
      }
      const token = tokMatch[0];
      i += token.length;

      if (token === 'Tm' && operands.length >= 6) {
        const ty = Number(operands.pop());
        const tx = Number(operands.pop());
        operands.splice(Math.max(0, operands.length - 4), 4);
        if (Number.isFinite(tx) && Number.isFinite(ty)) {
          x = tx;
          y = ty;
        }
      } else if ((token === 'Td' || token === 'TD') && operands.length >= 2) {
        const ty = Number(operands.pop());
        const tx = Number(operands.pop());
        if (Number.isFinite(tx)) x += tx;
        if (Number.isFinite(ty)) {
          y += ty;
          if (token === 'TD') leading = Math.abs(ty) || leading;
        }
      } else if (token === 'TL' && operands.length >= 1) {
        const tl = Number(operands.pop());
        if (Number.isFinite(tl) && tl !== 0) leading = Math.abs(tl);
      } else if (token === 'T*') {
        y -= leading;
      } else if (token === 'Tj' || token === 'TJ' || token === "'" || token === '"') {
        if (token === "'") y -= leading;
        else if (token === '"') {
          y -= leading;
        }
        let textOp = '';
        for (let k = operands.length - 1; k >= 0; k -= 1) {
          if (operands[k].startsWith('STR:')) {
            textOp = operands[k].slice(4);
            break;
          }
        }
        operands.length = 0;
        const clean = textOp.replace(/\s+/g, ' ').trim();
        if (clean) {
          fragments.push({
            x,
            y: pageOffsetY - y,
            text: clean,
          });
        }
      } else if (/^[+-]?\d+(?:\.\d+)?$/.test(token)) {
        operands.push(token);
      } else if (operands.length > 16) {
        operands.length = 0;
      }
    }
  }

  return fragments;
}

/**
 * Extracts positioned visual text rows from a PDF buffer without external binary dependencies.
 */
export function extractPdfTextLines(pdfInput: Uint8Array | Buffer): string[] {
  const buf = Buffer.isBuffer(pdfInput) ? pdfInput : Buffer.from(pdfInput);
  const latin1 = buf.toString('latin1');
  const lines: string[] = [];

  let searchPos = 0;
  let streamIdx = 0;

  while (searchPos < latin1.length) {
    const streamPos = latin1.indexOf('stream', searchPos);
    if (streamPos === -1) break;
    // Ensure `stream` is preceded cleanly by whitespace or `>>`
    const prevChar = latin1[streamPos - 1] || '';
    const nextChar = latin1[streamPos + 6] || '';
    if (!/[\s>]/.test(prevChar) || (nextChar !== '\r' && nextChar !== '\n')) {
      searchPos = streamPos + 6;
      continue;
    }

    const endStreamPos = latin1.indexOf('endstream', streamPos + 6);
    if (endStreamPos === -1) break;

    const dictHeader = latin1.slice(Math.max(0, streamPos - 400), streamPos);
    const streamBytes = buf.subarray(streamPos + 6, endStreamPos);
    const decodedStream = tryDecompressPdfStream(streamBytes, dictHeader);

    if (decodedStream) {
      const frags = parseContentStreamFragments(decodedStream, streamIdx * 2000);
      if (frags.length > 0) {
        frags.sort((a, b) => {
          if (Math.abs(a.y - b.y) > 3.2) return a.y - b.y;
          return a.x - b.x;
        });

        const rowBuckets: PdfTextFragment[][] = [];
        for (const frag of frags) {
          const lastBucket = rowBuckets[rowBuckets.length - 1];
          if (!lastBucket || Math.abs(frag.y - lastBucket[0].y) > 3.2) {
            rowBuckets.push([frag]);
          } else {
            lastBucket.push(frag);
          }
        }

        for (const bucket of rowBuckets) {
          bucket.sort((a, b) => a.x - b.x);
          let line = '';
          let prevX = -Infinity;
          for (const frag of bucket) {
            if (!line) {
              line = frag.text;
            } else {
              const gap = frag.x - prevX;
              line += gap > 18 ? `\t${frag.text}` : ` ${frag.text}`;
            }
            prevX = frag.x + frag.text.length * 4.5;
          }
          const normalizedLine = line.replace(/\t+/g, '\t').trim();
          if (normalizedLine) lines.push(normalizedLine);
        }
      }
    }

    streamIdx += 1;
    searchPos = endStreamPos + 9;
  }

  return lines;
}

function isNoiseBoqLine(line: string): boolean {
  const lower = line.toLowerCase().trim();
  if (!lower) return true;
  if (/^page\s+\d+(\s+of\s+\d+)?$/i.test(lower)) return true;
  if (/^(grand total|sub\s*total|total amount|carried forward|brought forward|notes?:|terms)/i.test(lower)) {
    return true;
  }
  if (
    (lower.includes('sr') || lower.includes('item code') || lower.includes('description')) &&
    (lower.includes('unit') || lower.includes('uom') || lower.includes('qty') || lower.includes('rate'))
  ) {
    return true;
  }
  return false;
}

function splitPdfRowCells(line: string): string[] {
  if (line.includes('\t')) {
    return line
      .split('\t')
      .map((c) => c.trim())
      .filter(Boolean);
  }
  if (line.includes('|')) {
    return line
      .split('|')
      .map((c) => c.trim())
      .filter(Boolean);
  }
  return line
    .split(/\s{2,}/)
    .map((c) => c.trim())
    .filter(Boolean);
}

function looksLikeNumericValue(val: string): boolean {
  return /^[₹$]?\s*-?\d[\d,]*(?:\.\d+)?$/.test(val.trim());
}

/**
 * Parses BOQ schedule rows from extracted PDF text lines (tab-, pipe-, or multi-space delimited).
 */
export function parseBoqTextRows(rawInput: string | string[], fileName = 'import.pdf'): BoqLineItemLike[] {
  const rawLines = Array.isArray(rawInput) ? rawInput : rawInput.split(/\r?\n/);
  const parsed: BoqLineItemLike[] = [];
  let currentMajor = 'A. IMPORTED PDF BOQ WORKS';
  let currentSub = '1. IMPORTED SCHEDULE';
  const ts = Date.now();

  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line || isNoiseBoqLine(line)) continue;

    const cells = splitPdfRowCells(line);

    // Heading rows: "A. CIVIL WORKS" or "A\tCIVIL WORKS" or "1\tEXCAVATION"
    if (cells.length === 1 && /^[A-Z]\.\s+[A-Za-z].{2,}/.test(cells[0])) {
      currentMajor = cells[0];
      currentSub = cells[0].replace(/^[A-Z]\.\s*/, '').trim();
      continue;
    }
    if (cells.length === 2 && /^[A-Z]\.?$/i.test(cells[0]) && !looksLikeNumericValue(cells[1])) {
      currentMajor = `${cells[0].replace(/\.$/, '').toUpperCase()}. ${cells[1]}`;
      continue;
    }
    if (
      cells.length === 2 &&
      /^\d{1,2}\.?$/.test(cells[0]) &&
      !looksLikeNumericValue(cells[1]) &&
      !KNOWN_BOQ_UNITS_REGEX.test(cells[1])
    ) {
      currentSub = `${cells[0].replace(/\.$/, '')}. ${cells[1]}`;
      continue;
    }

    // Locate a BOQ unit token in cells to anchor [description...] [qty?] [unit] [rate?] [amount?]
    let unitIdx = -1;
    for (let i = cells.length - 1; i >= 1; i -= 1) {
      if (KNOWN_BOQ_UNITS_REGEX.test(cells[i])) {
        unitIdx = i;
        break;
      }
    }

    // Single-line regex fallback if PDF stream joined tokens with single spaces
    if (unitIdx === -1 && cells.length === 1) {
      const m = line.match(
        /^(?:(\d+(?:\.\d+)?|[A-Z]-\d{1,3})\s+)?(?:([A-Z]-\d{1,3})\s+)?(.+?)\s+(-?\d[\d,]*(?:\.\d+)?)\s+(m2|m3|m|each|nos|no|point|rmt|rm|sq\.?\s*m|sqm|sq\.?\s*ft|sqft|cum|kg|mt|bags?|ltr|ls|set)\s+(-?\d[\d,]*(?:\.\d+)?)(?:\s+(-?\d[\d,]*(?:\.\d+)?))?$/i,
      );
      if (m) {
        const srCandidate = m[1] || `${parsed.length + 1}`;
        const codeCandidate = m[2] || (/^[A-Z]-\d{1,3}$/i.test(srCandidate) ? srCandidate : undefined);
        const desc = (m[3] || '').trim();
        if (desc) {
          parsed.push({
            id: `pdf-${ts}-${parsed.length}`,
            srNo: /^[A-Z]-\d{1,3}$/i.test(srCandidate) ? `${parsed.length + 1}` : srCandidate,
            itemCode: codeCandidate,
            majorCategory: currentMajor,
            subSection: currentSub,
            itemName: desc,
            specification: '',
            brand: '',
            qty: parseBoqNumericCell(m[4]),
            unit: canonicalizeBoqUnit(m[5]),
            rate: parseBoqNumericCell(m[6]),
          });
          continue;
        }
      }
    }

    if (unitIdx !== -1) {
      const unit = canonicalizeBoqUnit(cells[unitIdx]);
      let qty: number | '' = '';
      let rate: number | '' = '';
      let descEndIdx = unitIdx;

      if (unitIdx - 1 >= 1 && looksLikeNumericValue(cells[unitIdx - 1])) {
        qty = parseBoqNumericCell(cells[unitIdx - 1]);
        descEndIdx = unitIdx - 1;
      }
      if (unitIdx + 1 < cells.length && looksLikeNumericValue(cells[unitIdx + 1])) {
        rate = parseBoqNumericCell(cells[unitIdx + 1]);
      } else if (unitIdx - 2 >= 1 && looksLikeNumericValue(cells[unitIdx - 2]) && qty !== '') {
        // Handle Rate before Unit edge layouts cleanly
        rate = qty;
        qty = parseBoqNumericCell(cells[unitIdx - 2]);
        descEndIdx = unitIdx - 2;
      }

      let descStartIdx = 0;
      let srNo = `${parsed.length + 1}`;
      let itemCode: string | undefined;

      if (descEndIdx >= 2 && /^(\d+(?:\.\d+)?)$/.test(cells[0])) {
        srNo = cells[0];
        descStartIdx = 1;
      }
      if (descEndIdx - descStartIdx >= 2 && /^[A-Z]{1,3}-\d{1,4}$/i.test(cells[descStartIdx])) {
        itemCode = cells[descStartIdx].toUpperCase();
        descStartIdx += 1;
      }

      const textCols = cells.slice(descStartIdx, descEndIdx).filter(Boolean);
      const itemName = textCols[0] || '';
      const specification = textCols.length >= 2 ? textCols[1] : '';
      const brand = textCols.length >= 3 ? textCols[2] : '';

      if (itemName && !isNoiseBoqLine(itemName)) {
        parsed.push({
          id: `pdf-${ts}-${parsed.length}`,
          srNo,
          itemCode,
          majorCategory: currentMajor,
          subSection: currentSub,
          itemName,
          specification,
          brand,
          qty,
          unit,
          rate,
        });
        continue;
      }
    }

    // Wrapped continuation line appended onto previous BOQ item specification
    if (
      parsed.length > 0 &&
      cells.length <= 2 &&
      !looksLikeNumericValue(line) &&
      line.length >= 4 &&
      line.length <= 220 &&
      !/^(page|total|prepared by|checked by|date)/i.test(line)
    ) {
      const prev = parsed[parsed.length - 1];
      const appended = cells.join(' ');
      if (prev.specification) {
        prev.specification = `${prev.specification} ${appended}`.slice(0, 600);
      } else {
        prev.specification = appended.slice(0, 600);
      }
    }
  }

  void fileName;
  return parsed;
}

export function parseBoqFromPdfBuffer(
  pdfInput: Uint8Array | Buffer,
  fileName = 'import.pdf',
): {
  items: BoqLineItemLike[];
  extractedLinesCount: number;
  sampleLines: string[];
} {
  const lines = extractPdfTextLines(pdfInput);
  const items = parseBoqTextRows(lines, fileName);
  return {
    items,
    extractedLinesCount: lines.length,
    sampleLines: lines.slice(0, 10),
  };
}

export function normalizeAiExtractedBoqItems(rawItems: unknown[]): BoqLineItemLike[] {
  const ts = Date.now();
  const normalized: BoqLineItemLike[] = [];

  rawItems.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const obj = raw as Record<string, unknown>;
    const itemName = String(obj.itemName ?? obj.item_name ?? obj.description ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!itemName || isNoiseBoqLine(itemName)) return;

    const srNo = String(obj.srNo ?? obj.sr_no ?? idx + 1).trim() || `${normalized.length + 1}`;
    const itemCode = String(obj.itemCode ?? obj.item_code ?? '').trim();
    const majorCategory =
      String(obj.majorCategory ?? obj.major_category ?? 'A. IMPORTED PDF BOQ WORKS').trim() ||
      'A. IMPORTED PDF BOQ WORKS';
    const subSection =
      String(obj.subSection ?? obj.sub_section ?? '1. IMPORTED SCHEDULE').trim() ||
      '1. IMPORTED SCHEDULE';
    const specification = String(obj.specification ?? obj.specs ?? '').replace(/\s+/g, ' ').trim();
    const brand = String(obj.brand ?? obj.make ?? '').replace(/\s+/g, ' ').trim();
    const qty = parseBoqNumericCell(obj.qty ?? obj.quantity ?? '');
    const unit = canonicalizeBoqUnit(String(obj.unit ?? obj.uom ?? 'Nos'));
    const rate = parseBoqNumericCell(obj.rate ?? obj.unitPrice ?? obj.unit_price ?? '');

    normalized.push({
      id: `pdf-${ts}-${normalized.length}`,
      srNo,
      itemCode: itemCode || undefined,
      majorCategory,
      subSection,
      itemName,
      specification,
      brand,
      qty,
      unit,
      rate,
    });
  });

  return normalized;
}
