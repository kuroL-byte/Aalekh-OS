'use client';

import type { NoteActionItemRecord, NoteRecord } from './types';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Opens a clean print-to-PDF window branded for Aalekh Enterprises with
 * full note metadata, formatted TipTap HTML, and extracted action items.
 */
export function exportNoteAsAalekhPdf(params: {
  note: NoteRecord;
  renderedHtml: string;
  actionItems: NoteActionItemRecord[];
}): void {
  if (typeof window === 'undefined') return;
  const { note, renderedHtml, actionItems } = params;
  const win = window.open('', '_blank', 'width=940,height=780');
  if (!win) {
    window.print();
    return;
  }

  const createdDate = new Date(note.created_at).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const updatedDate = new Date(note.updated_at).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const actionRowsHtml =
    actionItems.length > 0
      ? `
      <section class="actions-section">
        <h2>Action Items (${actionItems.length})</h2>
        <table>
          <thead>
            <tr>
              <th>Status</th>
              <th>Action Item</th>
              <th>Assignee</th>
              <th>Due Date</th>
            </tr>
          </thead>
          <tbody>
            ${actionItems
              .map(
                (item) => `
              <tr>
                <td class="mono">${item.is_completed ? 'DONE' : 'OPEN'}</td>
                <td>${escapeHtml(item.title)}</td>
                <td>${escapeHtml(item.assignee_name || 'Unassigned')}</td>
                <td class="mono">${escapeHtml(item.due_date || '—')}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </section>`
      : '';

  const tagsHtml =
    note.tags && note.tags.length > 0
      ? note.tags
          .map((t) => `<span class="tag">#${escapeHtml(t)}</span>`)
          .join(' ')
      : '';

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(note.title)} — Aalekh Enterprises</title>
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;600;700&display=swap');
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 28px 34px;
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
        color: #0E1A17;
        background: #FFFFFF;
        font-size: 12.5px;
        line-height: 1.55;
      }
      .mono { font-family: 'JetBrains Mono', monospace; font-size: 11px; }
      .letterhead {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        padding-bottom: 14px;
        border-bottom: 2px solid #053229;
        margin-bottom: 18px;
      }
      .brand-title {
        font-size: 18px;
        font-weight: 800;
        color: #053229;
        letter-spacing: -0.02em;
        margin: 0;
      }
      .brand-sub {
        font-size: 10.5px;
        color: #5B6B66;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        margin-top: 2px;
      }
      .doc-meta-right {
        text-align: right;
        color: #5B6B66;
      }
      .pill {
        display: inline-block;
        padding: 2px 8px;
        border-radius: 6px;
        background: #F7F8F6;
        border: 1px solid #E3E8E5;
        font-weight: 700;
        font-size: 10.5px;
        color: #053229;
      }
      h1.note-title {
        margin: 0 0 10px 0;
        font-size: 21px;
        font-weight: 800;
        color: #0E1A17;
      }
      .meta-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 8px;
        padding: 10px 12px;
        border: 1px solid #E3E8E5;
        border-radius: 8px;
        background: #F7F8F6;
        margin-bottom: 18px;
      }
      .meta-cell label {
        display: block;
        font-size: 9.5px;
        text-transform: uppercase;
        color: #5B6B66;
        letter-spacing: 0.06em;
        margin-bottom: 2px;
      }
      .meta-cell span { font-weight: 600; font-size: 11.5px; }
      .tags-row { margin-bottom: 14px; }
      .tag {
        display: inline-block;
        padding: 2px 7px;
        border: 1px solid #E3E8E5;
        border-radius: 6px;
        font-size: 10px;
        color: #5B6B66;
        margin-right: 4px;
      }
      .prose h2 { font-size: 14.5px; color: #053229; border-bottom: 1px solid #E3E8E5; padding-bottom: 4px; margin-top: 16px; }
      .prose h3 { font-size: 13px; color: #0E1A17; margin-top: 12px; }
      .prose p { margin: 6px 0; }
      .prose ul, .prose ol { padding-left: 20px; margin: 6px 0; }
      .prose ul[data-type="taskList"] { list-style: none; padding-left: 0; }
      .prose ul[data-type="taskList"] li { display: flex; gap: 6px; align-items: flex-start; margin: 4px 0; }
      .prose img { max-width: 100%; border-radius: 8px; border: 1px solid #E3E8E5; margin: 8px 0; }
      table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 11.5px; }
      th, td { border: 1px solid #E3E8E5; padding: 6px 8px; text-align: left; vertical-align: top; }
      th { background: #F7F8F6; color: #053229; font-weight: 700; font-size: 10.5px; text-transform: uppercase; }
      .actions-section { margin-top: 22px; page-break-inside: avoid; }
      .actions-section h2 { font-size: 13px; color: #053229; margin-bottom: 6px; }
      footer {
        margin-top: 28px;
        padding-top: 10px;
        border-top: 1px solid #E3E8E5;
        display: flex;
        justify-content: space-between;
        font-size: 10px;
        color: #5B6B66;
      }
      @media print {
        body { padding: 14px; }
      }
    </style>
  </head>
  <body>
    <header class="letterhead">
      <div>
        <div class="brand-title">AALEKH ENTERPRISES</div>
        <div class="brand-sub">Architecture &amp; Interior Fit-Out Studio Dossier</div>
      </div>
      <div class="doc-meta-right">
        <span class="pill">${escapeHtml(note.note_type)} NOTE</span>
        <div class="mono" style="margin-top:4px;">DOC-${escapeHtml(note.id.slice(0, 8).toUpperCase())}</div>
      </div>
    </header>

    <h1 class="note-title">${escapeHtml(note.title)}</h1>

    <div class="meta-grid">
      <div class="meta-cell">
        <label>Linked Project</label>
        <span>${escapeHtml(note.project_name || 'General Studio')}</span>
      </div>
      <div class="meta-cell">
        <label>Owner</label>
        <span>${escapeHtml(note.owner_name || 'Studio Member')}</span>
      </div>
      <div class="meta-cell">
        <label>Created</label>
        <span class="mono">${escapeHtml(createdDate)}</span>
      </div>
      <div class="meta-cell">
        <label>Last Updated</label>
        <span class="mono">${escapeHtml(updatedDate)}</span>
      </div>
    </div>

    ${tagsHtml ? `<div class="tags-row">${tagsHtml}</div>` : ''}

    <main class="prose">${renderedHtml}</main>

    ${actionRowsHtml}

    <footer>
      <span>Aalekh Enterprises · Studio Documentation</span>
      <span class="mono">Visibility: ${escapeHtml(note.visibility.toUpperCase())}</span>
    </footer>
  </body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  window.setTimeout(() => {
    win.print();
  }, 300);
}
