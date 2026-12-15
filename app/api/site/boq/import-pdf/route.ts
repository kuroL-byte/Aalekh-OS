import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { requireAuthorizedActor } from '@/lib/serverSessionAuth';
import {
  normalizeAiExtractedBoqItems,
  parseBoqFromPdfBuffer,
} from '@/lib/site/pdfBoqParser';
import type { BoqLineItemLike } from '@/lib/site/boqUtils';

export const dynamic = 'force-dynamic';

const MAX_PDF_BYTES = 15 * 1024 * 1024;

const BOQ_ACCESS_POLICY = {
  allowedDepartments: ['site_engineering', 'finance', 'admin', 'procurement'],
  allowExecutive: true,
};

const PDF_EXTRACTION_PROMPT = `You are a civil/interior quantity surveyor parser.
Extract every Bill of Quantities (BOQ) line item from the attached PDF document into strict JSON.

Output ONLY a valid JSON object matching:
{
  "items": [
    {
      "srNo": "string (e.g. 1.01 or 1)",
      "itemCode": "string or empty if none (e.g. B-01, C-04)",
      "majorCategory": "string section title (e.g. A. CIVIL WORKS)",
      "subSection": "string sub-section title (e.g. 1. EARTHWORK)",
      "itemName": "string full item description",
      "specification": "string technical specification or remarks",
      "brand": "string approved make/brand or empty",
      "qty": number or null,
      "unit": "string unit of measurement (Sq.m, Sq.ft, RMT, m2, m, Nos, each, cum, kg, MT, Bags, ltr, LS, set)",
      "rate": number or null
    }
  ]
}

Rules:
- Exclude header rows, page numbers, Sub-Totals, Grand Totals, and terms/conditions paragraphs.
- Keep quantities and rates as clean numeric values without currency symbols or commas.`;

function parseJsonPayload(rawText: string): { items?: unknown[] } | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  if (!cleaned) return null;
  try {
    const parsed = JSON.parse(cleaned) as unknown;
    if (Array.isArray(parsed)) return { items: parsed };
    if (parsed && typeof parsed === 'object') return parsed as { items?: unknown[] };
    return null;
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      const parsed = JSON.parse(match[0]) as unknown;
      if (parsed && typeof parsed === 'object') return parsed as { items?: unknown[] };
    } catch {
      return null;
    }
  }
  return null;
}

async function extractPdfViaGemini(
  pdfBytes: Uint8Array,
  apiKey: string,
): Promise<BoqLineItemLike[] | null> {
  const ai = new GoogleGenAI({ apiKey });
  const base64Pdf = Buffer.from(pdfBytes).toString('base64');
  const candidateModels = Array.from(
    new Set([
      process.env.GEMINI_CHAT_MODEL || 'gemini-3.1-flash-lite',
      'gemini-2.5-flash',
      'gemini-3.5-flash-lite',
    ]),
  );

  for (const model of candidateModels) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              { text: PDF_EXTRACTION_PROMPT },
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: base64Pdf,
                },
              },
            ],
          },
        ],
        config: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      });

      const text = response.text || '';
      const json = parseJsonPayload(text);
      if (json && Array.isArray(json.items)) {
        const normalized = normalizeAiExtractedBoqItems(json.items);
        if (normalized.length > 0) {
          return normalized;
        }
      }
    } catch {
      // Try next candidate model before falling back to local PDF parser
    }
  }

  return null;
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedActor(req, BOQ_ACCESS_POLICY);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const formData = await req.formData();
    const fileEntry = formData.get('file');
    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        { success: false, error: 'Please attach a PDF file under the "file" field.' },
        { status: 400 },
      );
    }

    const fileName = fileEntry.name || 'boq-import.pdf';
    if (!/\.pdf$/i.test(fileName) && fileEntry.type !== 'application/pdf') {
      return NextResponse.json(
        { success: false, error: 'Only .pdf files are supported on this endpoint.' },
        { status: 400 },
      );
    }

    if (fileEntry.size <= 0 || fileEntry.size > MAX_PDF_BYTES) {
      return NextResponse.json(
        { success: false, error: 'PDF file must be non-empty and under 15 MB.' },
        { status: 400 },
      );
    }

    const pdfBytes = new Uint8Array(await fileEntry.arrayBuffer());
    const magicHeader = Buffer.from(pdfBytes.subarray(0, 8)).toString('ascii');
    if (!magicHeader.startsWith('%PDF-')) {
      return NextResponse.json(
        { success: false, error: 'Invalid PDF signature — please upload a valid .pdf document.' },
        { status: 400 },
      );
    }

    const warnings: string[] = [];
    let items: BoqLineItemLike[] = [];
    let extractionEngine: 'gemini_pdf' | 'local_pdf_stream' = 'local_pdf_stream';

    const apiKey = process.env.GEMINI_API_KEY;
    const hasGemini = Boolean(apiKey && apiKey !== 'your_api_key_here');

    if (hasGemini && apiKey) {
      const aiItems = await extractPdfViaGemini(pdfBytes, apiKey);
      if (aiItems && aiItems.length > 0) {
        items = aiItems;
        extractionEngine = 'gemini_pdf';
      } else {
        warnings.push('AI PDF extraction returned no items; fell back to local PDF table parser.');
      }
    }

    if (items.length === 0) {
      const localResult = parseBoqFromPdfBuffer(pdfBytes, fileName);
      items = localResult.items;
      extractionEngine = 'local_pdf_stream';
      if (items.length === 0) {
        warnings.push(
          hasGemini
            ? 'No structured BOQ rows could be detected in this PDF. Try exporting the table as .xlsx/.csv.'
            : 'No selectable BOQ table rows detected locally (scanned/compressed PDFs need Excel/CSV or GEMINI_API_KEY).',
        );
      }
    }

    return NextResponse.json({
      success: true,
      fileName,
      itemCount: items.length,
      extractionEngine,
      warnings,
      items,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to parse PDF BOQ file.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
