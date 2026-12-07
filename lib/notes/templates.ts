import type { NoteType, TipTapNode } from './types';

function paragraph(text: string): TipTapNode {
  return text
    ? { type: 'paragraph', content: [{ type: 'text', text }] }
    : { type: 'paragraph' };
}

function heading(level: 2 | 3, text: string): TipTapNode {
  return {
    type: 'heading',
    attrs: { level },
    content: [{ type: 'text', text }],
  };
}

function bulletList(items: string[]): TipTapNode {
  return {
    type: 'bulletList',
    content: items.map((text) => ({
      type: 'listItem',
      content: [paragraph(text)],
    })),
  };
}

function taskList(items: Array<{ text: string; checked?: boolean }>): TipTapNode {
  return {
    type: 'taskList',
    content: items.map((item) => ({
      type: 'taskItem',
      attrs: { checked: Boolean(item.checked) },
      content: [paragraph(item.text)],
    })),
  };
}

function tableNode(headers: string[], rows: string[][]): TipTapNode {
  const cell = (isHeader: boolean, text: string): TipTapNode => ({
    type: isHeader ? 'tableHeader' : 'tableCell',
    attrs: { colspan: 1, rowspan: 1, colwidth: null },
    content: [paragraph(text)],
  });

  return {
    type: 'table',
    content: [
      {
        type: 'tableRow',
        content: headers.map((h) => cell(true, h)),
      },
      ...rows.map((r) => ({
        type: 'tableRow',
        content: r.map((v) => cell(false, v)),
      })),
    ],
  };
}

export interface NoteTemplate {
  type: NoteType;
  defaultTitle: string;
  content: TipTapNode;
}

export function getNoteTemplate(noteType: NoteType, projectName?: string | null): NoteTemplate {
  const projectLabel = projectName?.trim() || 'Project Name';
  const todayLabel = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  switch (noteType) {
    case 'MOM':
      return {
        type: 'MOM',
        defaultTitle: `MOM · ${projectLabel} (${todayLabel})`,
        content: {
          type: 'doc',
          content: [
            heading(2, 'Meeting Details'),
            tableNode(
              ['Field', 'Details'],
              [
                ['Date & Location', `${todayLabel} · Studio / Site`],
                ['Attendees (Client / PMC / Consultants)', '@mention internal team, Client Rep, MEP Lead'],
                ['GFC & Approval Focus', 'Working drawings, false ceiling levels & sample sign-off'],
              ]
            ),
            heading(2, 'Key Decisions Agreed'),
            bulletList([
              'Design Freeze: Confirm kitchen / joinery elevation dimensions prior to GFC issue.',
              'MEP Coordination: Slab cutout schedule frozen before RCC / chasing work.',
            ]),
            heading(2, 'Action Items'),
            taskList([
              { text: 'Issue revised GFC drawing set incorporating review markups' },
              { text: 'Share updated BOQ rate comparison with client commercial team' },
            ]),
          ],
        },
      };

    case 'Site':
      return {
        type: 'Site',
        defaultTitle: `Site Walk & Snag Log · ${projectLabel} (${todayLabel})`,
        content: {
          type: 'doc',
          content: [
            heading(2, 'Site Inspection Snapshot'),
            tableNode(
              ['Trade / Zone', 'Site Observation', 'Status'],
              [
                ['Civil / Masonry', 'Plaster plumb & lintel alignment check', 'In Progress'],
                ['MEP / HVAC', 'Conduiting depth & pressure test verification', 'Pending Sign-off'],
                ['Carpentry / Fit-Out', 'Plywood moisture & carcass frame inspection', 'Scheduled'],
              ]
            ),
            heading(2, 'Snags & Site Follow-Ups'),
            taskList([
              { text: 'Verify floor-trap levels & waterproofing pond test for Zone A' },
              { text: 'Capture site progress photos (/photo) before concealing slab conduits' },
            ]),
          ],
        },
      };

    case 'Client':
      return {
        type: 'Client',
        defaultTitle: `Client Brief & Scope Notes · ${projectLabel}`,
        content: {
          type: 'doc',
          content: [
            heading(2, 'Client Direction & Preferences'),
            bulletList([
              'Aesthetic & Material Palette: Warm veneer / stone finish preferences and lighting mood.',
              'Target Handover Window & Occupancy Priorities.',
            ]),
            heading(2, 'Scope Changes & Commercial Impact'),
            paragraph('Document any verbal scope additions affecting BOQ quantities or GFC timelines.'),
            heading(2, 'Client Approvals Required'),
            taskList([
              { text: 'Obtain written approval on material moodboard & marble lot selection' },
              { text: 'Confirm milestone billing schedule alignment' },
            ]),
          ],
        },
      };

    case 'Vendor':
      return {
        type: 'Vendor',
        defaultTitle: `Vendor Coordination & Quote Review · ${projectLabel}`,
        content: {
          type: 'doc',
          content: [
            heading(2, 'Vendor / Contractor Summary'),
            tableNode(
              ['Trade Package', 'Vendor Name', 'Lead Time & Quote Notes'],
              [
                ['Modular Joinery', 'Specify vendor', '35 days ex-factory after GFC sign-off'],
                ['Stone & Marble', 'Specify vendor', 'Lot blocked; edge profile sample pending'],
              ]
            ),
            heading(2, 'Follow-Up Checklist'),
            taskList([
              { text: 'Collect shop drawings and hardware schedule before PO release' },
              { text: 'Verify GST invoice compliance & retention terms' },
            ]),
          ],
        },
      };

    case 'Finance':
      return {
        type: 'Finance',
        defaultTitle: `BOQ / RA Bill & Cost Review · ${projectLabel}`,
        content: {
          type: 'doc',
          content: [
            heading(2, 'Commercial & Billing Summary'),
            tableNode(
              ['Item / Milestone', 'BOQ / Contract Value (INR)', 'Certification Status'],
              [
                ['Running Account (RA) Bill', '₹ 0.00', 'Under QS Measurement Check'],
                ['Non-Tender / Extra Items', '₹ 0.00', 'Awaiting CEO & Client Approval'],
              ]
            ),
            heading(2, 'Commercial Action Items'),
            taskList([
              { text: 'Cross-check joint site measurement sheet against contractor RA bill' },
              { text: 'Release payment recommendation note to Finance Treasury' },
            ]),
          ],
        },
      };

    case 'Blocker':
      return {
        type: 'Blocker',
        defaultTitle: `CRITICAL BLOCKER · ${projectLabel}`,
        content: {
          type: 'doc',
          content: [
            heading(2, 'Blocker Summary & Impact'),
            bulletList([
              'Root Cause: Missing structural/MEP RFI response or delayed material dispatch.',
              'Schedule Impact: Critical path impact in days if unresolved.',
            ]),
            heading(2, 'Escalation Plan'),
            taskList([
              { text: 'Tag responsible consultant / vendor (@mention) for immediate resolution' },
              { text: 'Schedule 15-min site resolution call with PM & Principal Architect' },
            ]),
          ],
        },
      };

    case 'Design':
    default:
      return {
        type: 'Design',
        defaultTitle: `Design & GFC Coordination · ${projectLabel}`,
        content: {
          type: 'doc',
          content: [
            heading(2, 'Design Development & GFC Status'),
            bulletList([
              'Architectural Plan / RCP Alignment: Lighting fixtures coordinated with AC diffusers.',
              'Detail Packages: Joinery, toilet dado, and bespoke millwork sections.',
            ]),
            heading(2, 'Deliverables Checklist'),
            taskList([
              { text: 'Complete internal redline check before GFC Release' },
              { text: 'Attach updated reference sketch (/photo) to dossier' },
            ]),
          ],
        },
      };
  }
}
