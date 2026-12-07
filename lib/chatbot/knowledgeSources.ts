export interface KnowledgeDocumentInfo {
  fileName: string;
  title: string;
  relativePath: string;
  mimeType: string;
  extension: 'pdf' | 'docx';
}

export interface SourceDocumentLink {
  fileName: string;
  title: string;
  url: string;
  extension: 'pdf' | 'docx';
}

export const KNOWLEDGE_DOCUMENTS: KnowledgeDocumentInfo[] = [
  {
    fileName: 'archemist-studio-os-policy.pdf',
    title: 'Archemist Studio OS Manual (v2.0)',
    relativePath: 'data/archemist-studio-os-policy.pdf',
    mimeType: 'application/pdf',
    extension: 'pdf',
  },
  {
    fileName: 'General_HR_Policies_v2.docx',
    title: 'General HR Policies (v2.0)',
    relativePath: 'data/knowledge-docs/General_HR_Policies_v2.docx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: 'docx',
  },
  {
    fileName: 'Late Sitting Policy_v2 (1).docx',
    title: 'Late Sitting Policy (v2.0)',
    relativePath: 'data/knowledge-docs/Late Sitting Policy_v2 (1).docx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: 'docx',
  },
  {
    fileName: 'Exit_Policy_v1.docx',
    title: 'Exit Policy (v1.0)',
    relativePath: 'data/knowledge-docs/Exit_Policy_v1.docx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: 'docx',
  },
  {
    fileName: 'Disciplinary Action Policy_v1.docx',
    title: 'Disciplinary Action Policy (v1.0)',
    relativePath: 'data/knowledge-docs/Disciplinary Action Policy_v1.docx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: 'docx',
  },
  {
    fileName: 'Prevention of Discrimination and Sexual Harassment Policy_v1.docx',
    title: 'POSH & Anti-Discrimination Policy (v1.0)',
    relativePath:
      'data/knowledge-docs/Prevention of Discrimination and Sexual Harassment Policy_v1.docx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: 'docx',
  },
];

const DOC_BY_FILE_NAME = new Map<string, KnowledgeDocumentInfo>(
  KNOWLEDGE_DOCUMENTS.map((doc) => [doc.fileName, doc])
);

const CATEGORY_TO_FILE: Record<string, string> = {
  overview: 'archemist-studio-os-policy.pdf',
  navigation_attendance: 'archemist-studio-os-policy.pdf',
  hr_admin: 'archemist-studio-os-policy.pdf',
  site_dsr: 'archemist-studio-os-policy.pdf',
  architecture_design: 'archemist-studio-os-policy.pdf',
  procurement_vendor: 'archemist-studio-os-policy.pdf',
  troubleshooting_faq: 'archemist-studio-os-policy.pdf',
  hr_policies: 'General_HR_Policies_v2.docx',
  late_sitting: 'Late Sitting Policy_v2 (1).docx',
  exit_policy: 'Exit_Policy_v1.docx',
  disciplinary_policy: 'Disciplinary Action Policy_v1.docx',
  posh_policy:
    'Prevention of Discrimination and Sexual Harassment Policy_v1.docx',
};

export function getKnowledgeDocumentByFileName(
  fileName?: string | null
): KnowledgeDocumentInfo | null {
  if (!fileName) return null;
  return DOC_BY_FILE_NAME.get(fileName) || null;
}

export function buildKnowledgeDocumentUrl(fileName: string): string {
  return `/api/chatbot/documents?file=${encodeURIComponent(fileName)}`;
}

export function resolveSourceDocumentForChunk(chunk: {
  id?: string;
  section?: string;
  sourceFile?: string;
  metadata?: { category?: string; sourceFile?: string };
}): SourceDocumentLink | null {
  const explicitFile = chunk?.sourceFile || chunk?.metadata?.sourceFile;
  if (explicitFile) {
    const info = DOC_BY_FILE_NAME.get(explicitFile);
    if (info) {
      return {
        fileName: info.fileName,
        title: info.title,
        url: buildKnowledgeDocumentUrl(info.fileName),
        extension: info.extension,
      };
    }
  }

  const category = chunk?.metadata?.category;
  if (category && CATEGORY_TO_FILE[category]) {
    const info = DOC_BY_FILE_NAME.get(CATEGORY_TO_FILE[category]);
    if (info) {
      return {
        fileName: info.fileName,
        title: info.title,
        url: buildKnowledgeDocumentUrl(info.fileName),
        extension: info.extension,
      };
    }
  }

  const chunkNumMatch = String(chunk?.id || '').match(/^chunk-(\d+)$/);
  if (chunkNumMatch && Number(chunkNumMatch[1]) <= 18) {
    const info = DOC_BY_FILE_NAME.get('archemist-studio-os-policy.pdf')!;
    return {
      fileName: info.fileName,
      title: info.title,
      url: buildKnowledgeDocumentUrl(info.fileName),
      extension: info.extension,
    };
  }

  return null;
}

export function extractSourceDocumentsFromChunks(
  chunks: unknown
): SourceDocumentLink[] {
  if (!Array.isArray(chunks) || chunks.length === 0) return [];

  const seen = new Set<string>();
  const docs: SourceDocumentLink[] = [];

  for (const item of chunks) {
    if (!item || typeof item !== 'object') continue;
    const resolved = resolveSourceDocumentForChunk(
      item as {
        id?: string;
        section?: string;
        sourceFile?: string;
        metadata?: { category?: string; sourceFile?: string };
      }
    );
    if (!resolved || seen.has(resolved.fileName)) continue;
    seen.add(resolved.fileName);
    docs.push(resolved);
  }

  return docs;
}
