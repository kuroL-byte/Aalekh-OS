# ProjectStudio.ai vs. Aalekh OS — Architecture Battlecard

## 1. Head-to-Head Matrix

|Dimension|ProjectStudio.ai|Aalekh OS (`Internal-Tool-main`)|
|---|---|---|
|Core Fit|Interior studios; moodboard/3D bloat ([Design](https://www.projectstudio.ai/features/design/), [AI](https://www.projectstudio.ai/features/ai/#3d-to-render))|Architecture/Civil/EPC OS (BOQ, GFC, DPR, Finance, HR)|
|Pricing|Growth ₹60K/5u, Pro ₹2L/15u, Ent ₹4L/25u + tax; ₹3L–₹20L lifetime ([Pricing](https://www.projectstudio.ai/pricing/))|Flat firm deploy; zero per-seat tier gating|
|Security/Stack|Approval Hierarchy gated to ₹4L ([Pricing](https://www.projectstudio.ai/pricing/)); ISO-27001 cert `[UNVERIFIED]` ([ISO](https://www.projectstudio.ai/iso-27001/)); *Pipeline* unencrypted ([Play](https://play.google.com/store/apps/details?id=ai.projectstudio.pipeline&hl=en_IN))|Next.js 16 `app/api/**` (no FastAPI) + Supabase Postgres RLS|
|AI Reality|3D-render/door-count demo-ware; Predictive AI gated to ₹4L; margin AI `[UNVERIFIED]` ([AI](https://www.projectstudio.ai/features/ai/), [Pricing](https://www.projectstudio.ai/pricing/))|`@google/genai` PDF→BOQ (`app/api/site/boq/import-pdf/route.ts`), voice (`app/api/notes/transcribe/route.ts`), RAG (`lib/chatbot/agentTools.ts`)|
|Field & Proof|1K+ Play unrated, 12 iOS (`4.7/5`, iPhone-only), 0 G2 `[UNVERIFIED]` ([Play](https://play.google.com/store/apps/details?id=com.ayushborage.devapp&hl=en_IN), [iOS](https://apps.apple.com/in/app/project-studio/id6739433098))|Live Supabase Realtime web/desktop (`app/site/page.tsx`, `desktop/`)|

## 2. Repo-Grounded Counter-Specs (6 Buyer Objections)

- **1. CEO One-Go Portfolio View:** Enable `ENABLE_EXECUTIVE_DASHBOARD` (`lib/featureFlags.ts`); add `GET /api/executive/portfolio` joining `projects`, `ceo_pipeline_projects`, `project_budgets`, `finance_invoices`, `ceo_notifications` into `app/executive/dashboard/page.tsx` + `components/StudioExecutionFunnel.tsx`.
- **2. Live Executive Analytics:** Mount `recharts` burn-rate, BOQ-variance & GFC-delay panels in `app/executive/dashboard/page.tsx` via Postgres view `v_portfolio_kpis` + portfolio mode in `app/api/finance/project-summary/route.ts`.
- **3. Phase-Gated AEC Boards (Replacing Scrum):** Replace JSON `project_scrum_data.json` (`app/api/projects/[id]/scrum/route.ts`, `storyPoints`) with Postgres `project_phase_gates` & `aec_deliverables` (Concept→Tender→GFC→DPR/RA→DLP) in `app/projects/[id]/page.tsx`, linked to `components/site/BoqRevisionWorkspace.tsx`; enable `ENABLE_SCRUM_MASTER_VIEW`.
- **4. Hierarchical RBAC + Postgres RLS:** Replace hardcoded `EXECUTIVE_MEMBER_EMAILS` (`lib/projectAccess.ts`) and permissive `USING (true)` policies on `project_budgets`, `finance_invoices`, `finance_expenses`, `payroll_records` (`supabase/migrations/20261116010000_finance_os_tables.sql`) with `project_memberships(user_id, project_id, tier)` + JWT RLS (`CEO > Head > Principal > Site`).
- **5. Supabase Realtime Flexibility:** Publish `project_phase_gates` & `boq_revisions` to `supabase_realtime`; extend `executive-dashboard-cockpit-live` (`app/executive/dashboard/page.tsx`) to `finance_*` + phase gates, plus Presence handoffs (`components/notes/NotesWorkspace.tsx`).
- **6. "Ask Aalekh" One-Go AI Summarizer:** Add streaming `POST /api/executive/ask-aalekh` (`@google/genai` `GEMINI_CHAT_MODEL`) unifying `get_executive_digest` + `lookup_procurement_and_boq` (`lib/chatbot/agentTools.ts`) & `workflows/executiveBriefing.ts` for one-click cashflow/BOQ/GFC briefs.

## 3. 14-Day Build Queue (7-Day Priority + Days 8–14)

- **Days 1–2:** Ship `project_memberships` migration + lock finance/CEO RLS.
- **Days 3–4:** Build `project_phase_gates` + AEC board (`app/projects/[id]/page.tsx`).
- **Days 5–6:** Ship `GET /api/executive/portfolio`, Recharts KPIs & Realtime in `/executive/dashboard`.
- **Day 7:** Launch `POST /api/executive/ask-aalekh` drawer in `/executive/dashboard`.
- **Days 8–14:** Add RA-bill/retention fields (`finance_invoices`), Tally/Zoho export, offline DPR queue & `workflows/blockerEscalation.ts` SLA alerts.

## 4. Pricing & Demo Wedge vs. ₹2L–₹4L Tiers ([Pricing](https://www.projectstudio.ai/pricing/))

- **Kill Tier Tax:** ₹90K–₹1.2L/yr flat firm license (unlimited roles, RLS + AI included)—beating ₹2L Pro / ₹4L Enterprise gating ([Pricing](https://www.projectstudio.ai/pricing/)).
- **5-Min AEC Proof:** Demo Gemini PDF→BOQ + Realtime CEO cockpit + Ask Aalekh vs. interior 3D-render demos ([AI](https://www.projectstudio.ai/features/ai/#3d-to-render)).
- **Zero-Lock-In Import:** Import Excel BOQs (`app/api/admin/csv-import/route.ts`) alongside Tally/Zoho—preventing ERP relapse ([Reddit](https://www.reddit.com/r/indianstartups/comments/1yevdaq/interior_and_real_estate_in_india_whats_still/)).
