# Archemist Studio OS (Internal Tool) — Vercel Deployment Guide

Production deployment runbook for deploying **Archemist Studio OS** (`Next.js 16.3.6` App Router + TypeScript + Tailwind CSS v4 + Supabase + Google Gemini) to **Vercel**.

---

## 1. Prerequisites & Runtime Stack

- **Node.js**: `>= 20.9.0` (configured in `package.json` `engines`)
- **Framework**: Next.js `16.3.6` (Turbopack) wrapped with `workflow/next` in `next.config.ts`
- **Vercel Region**: `bom1` (Mumbai) configured in `vercel.json`
- **External Services**:
  - **Supabase** project (PostgreSQL + Auth + Storage)
  - **Google AI Studio** (`GEMINI_API_KEY`) for Notes Voice Memo transcription (`/api/notes/transcribe`) and the Studio Policy Chatbot (`/api/chatbot/chat`)
  - **Resend** or **SMTP** *(optional)* for `@mention` email notifications
  - **Google Cloud OAuth Client ID** *(optional)* for Google Calendar sync

---

## 2. Step 1 — Push Clean Code to Git

1. Confirm `.env.local` is ignored by Git (`.env*` is in `.gitignore`) — **never commit `.env.local` or secret keys**.
2. Verify local checks pass before pushing:
   ```bash
   npx tsc --noEmit
   npm run build
   ```
3. Stage, commit, and push your branch to GitHub / GitLab / Bitbucket:
   ```bash
   git status
   git add .
   git commit -m "chore: prepare production build for Vercel"
   git push origin main
   ```

---

## 3. Step 2 — Run Supabase SQL Migrations & Create Storage Buckets

Ensure your production Supabase database schema and storage buckets are ready before opening the deployed app.

### A. SQL Migrations (`supabase/migrations/`)

Apply all migrations in chronological order (via Supabase CLI `supabase db push` or the Supabase SQL Editor):

1. `20261109000000_user_login_history.sql`
2. `20261110000000_leave_delegation_fields.sql`
3. `20261112000000_advanced_leave_workflow.sql`
4. `20261112160000_ceo_notifications_and_dsr_priority.sql`
5. `20261114000000_attendance_realtime_and_sessions.sql`
6. `20261116000000_ceo_notifications_and_finance.sql`
7. `20261116010000_finance_os_tables.sql`
8. `20261117000000_quotation_items_and_files.sql`
9. `20261117010000_unify_ceo_notifications_columns.sql`
10. `20261120000000_ceo_pipeline_segregation.sql`
11. `20261120010000_project_chat_messages_and_themes.sql`
12. `20261127000000_employee_personal_notes.sql`
13. `20261127010000_studio_notes_module.sql`
14. `20261127020000_finance_expense_income_workflow.sql`

### B. Required Supabase Storage Buckets

Verify these buckets exist under **Supabase Dashboard → Storage**:

| Bucket Name | Access Setting | Used By |
| :--- | :--- | :--- |
| `note-attachments` | **Private** (`public: false`) | Notes photo previews & voice memo audio (served via signed URLs) |
| `finance-expense-sheets` | **Private** (`public: false`) | Uploaded Finance project expense Excel sheets |
| `app-data` | **Private** (`public: false`) | Cloud JSON fallback (`lib/cloudStorage.ts`) |
| `site-photos` | Public (`public: true`) | Site photos |
| `site-logs` | Public (`public: true`) | DSR / Site logs media |
| `gfc-drawings` | Public (`public: true`) | Architectural GFC drawings |
| `design-renders` | Public (`public: true`) | Design renders |
| `Drawing-vault` | Public (`public: true`) | Drawing vault files |
| `project-chat-files` | Public (`public: true`) | Project chat uploads |

---

## 4. Step 3 — Configure Vercel Environment Variables

In **Vercel Dashboard → Project → Settings → Environment Variables**, add the variables below for **Production** (and **Preview** if using preview deployments).

> **Important**: Do **NOT** copy `NODE_ENV=development` into Vercel. Vercel sets `NODE_ENV=production` automatically.

### A. Core Required Variables

| Key | Scope | Example / Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Client & Server | `https://<your-project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client & Server | Your Supabase project publishable/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server Only** | Supabase service role secret key (used by Admin, Notes attachments/versions, Finance uploads, Storage). Never prefix with `NEXT_PUBLIC_`. |
| `NEXT_PUBLIC_APP_URL` | Client & Server | `https://<your-production-domain>` (used in email notification links & redirects) |
| `NEXT_PUBLIC_SITE_URL` | Client & Server | `https://<your-production-domain>` (fallback app origin URL) |

### B. Voice Transcription & AI Assistant (`Gemini` / `OpenAI`)

| Key | Required For | Notes |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | **Required** for Voice Memo transcription & Studio Assistant (`/assistant`) | Google AI Studio key. `/api/notes/transcribe` uses `gemini-3-flash-preview` (with `gemini-3.8-flash` fallback) and `x-goog-api-key` auth. |
| `GEMINI_CHAT_MODEL` | Optional | Defaults to `gemini-3.1-flash-lite` in `/api/chatbot/chat` |
| `GEMINI_ROUTING_MODEL` | Optional | Defaults to `GEMINI_CHAT_MODEL` |
| `OPENAI_API_KEY` | Optional | If set, `/api/notes/transcribe` prefers OpenAI `whisper-1` before falling back to Gemini |
| `CHATBOT_SUPABASE_URL` | Optional | Only if storing Studio Assistant chat sessions/history in a separate Supabase project (falls back to `NEXT_PUBLIC_SUPABASE_URL`) |
| `CHATBOT_SUPABASE_SERVICE_ROLE_KEY` | Optional | Service role key for separate Chatbot Supabase project (falls back to `SUPABASE_SERVICE_ROLE_KEY`) |
| `INTERNAL_BOT_SECRET` | Optional | Shared secret for server-to-server requests (`x-internal-bot-secret`) to `/api/chatbot/*` |

### C. Email Mention Notifications *(Optional — configure Resend OR SMTP)*

Used by `lib/mentionNotifications.ts` when staff are `@mentioned` in Notes/tasks:

| Key | Provider | Notes |
| :--- | :--- | :--- |
| `RESEND_API_KEY` | Resend | API key from [Resend](https://resend.com) |
| `RESEND_FROM_EMAIL` | Resend | Verified sender, e.g. `Archemist Studio OS <notifications@yourdomain.com>` (defaults to `onboarding@resend.dev`) |
| `SMTP_HOST` | SMTP Fallback | Defaults to `smtp.gmail.com` if `RESEND_API_KEY` is not set |
| `SMTP_PORT` | SMTP Fallback | Defaults to `587` |
| `SMTP_USER` | SMTP Fallback | SMTP username / email |
| `SMTP_PASS` | SMTP Fallback | SMTP password / App Password |
| `SMTP_FROM` | SMTP Fallback | Defaults to `SMTP_USER` |

### D. Google Calendar Sync *(Optional)*

| Key | Scope | Notes |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Client | Google OAuth 2.0 Web Client ID used by `GoogleCalendarSyncModal` |

---

## 5. Step 4 — Import & Deploy on Vercel

1. Go to [vercel.com/new](https://vercel.com/new) and import your Git repository.
2. Confirm **Build & Development Settings**:
   - **Framework Preset**: `Next.js`
   - **Node.js Version**: `20.x` (matches `>= 20.9.0`)
   - **Install Command**: `npm install` (default)
   - **Build Command**: `npm run build` (`next build`)
   - **Output Directory**: `.next` (default)
3. Verify `vercel.json` is present (`{ "regions": ["bom1"] }`) so serverless functions run in Mumbai (`bom1`), close to India users and your Supabase instance.
4. Confirm `next.config.ts` includes `outputFileTracingIncludes` for `/api/chatbot/**/*` -> `./data/vector-store.json` (already committed/configured in `next.config.ts`).
5. Paste all required **Environment Variables** from Section 4 into Vercel.
6. Click **Deploy**.

### Optional: Deploy via Vercel CLI

```bash
npm i -g vercel
vercel login
vercel link
# Pull or verify env vars, then deploy to production:
vercel --prod
```

---

## 6. Step 5 — Update External OAuth & Supabase Auth Redirect URLs

After Vercel gives you your production domain (e.g., `https://studio.yourdomain.com` or `https://internal-tool.vercel.app`):

1. **Supabase Auth (`Authentication → URL Configuration`)**:
   - Set **Site URL** to `https://<your-production-domain>`
   - Under **Redirect URLs**, add:
     - `https://<your-production-domain>/**`
     - `http://localhost:3000/**` *(keep for local dev)*
2. **Google Cloud Console** *(if using Google Calendar Sync)*:
   - Add `https://<your-production-domain>` to **Authorized JavaScript origins** and **Authorized redirect URIs**.

---

## 7. Post-Deployment Smoke Test Checklist

Run through these quick checks on your live `https://<your-production-domain>` URL:

1. **Auth & Navigation (`/login` → `/dashboard`)**:
   - Sign in cleanly; verify floating sidebar, **Display & Accent** switcher (`Emerald Studio` default), and **Show ₹ / Hide ₹** PIN toggle on Executive/CEO dashboard.
2. **Notes Module (`/notes`)**:
   - Create a note, type text & checklist items (`Saved` indicator stays green, no `Offline / Error`).
   - Upload a photo -> verify inline preview + lightbox renders (`note-attachments` signed URL).
   - Record **Voice Memo + Transcribe** -> save, reload the page, click Play on the `<audio>` player, and test **Transcribe / Re-transcribe** (`/api/notes/transcribe` using `GEMINI_API_KEY`).
3. **Finance Module (`/finance`)**:
   - Record a manual income entry and upload a 6-column expense Excel file; verify Finance Head/CEO queue shows **Verify & Commit** / **Reject**.
4. **Studio Assistant (`/assistant`)**:
   - Ask a sample HR/policy question to confirm `data/vector-store.json` tracing and `GEMINI_API_KEY` work on Vercel serverless functions.

---

## 8. Troubleshooting Notes

- **Added or updated an env var in Vercel and nothing changed**: Vercel bakes environment variables per deployment — trigger **Deployments → Redeploy** after saving any env var change.
- **Voice Memo "Transcribe" button asks for API key in production**: Verify `GEMINI_API_KEY` (or `OPENAI_API_KEY`) is added under **Production** environment variables in Vercel and redeploy.
- **Photos/Voice Memos in Notes return 400 or don't load**: Ensure `SUPABASE_SERVICE_ROLE_KEY` is set on Vercel and the `note-attachments` bucket exists in Supabase Storage.
- **Chatbot returns 500 or missing policy file**: Confirm `data/vector-store.json` exists in your Git repo (required by `outputFileTracingIncludes` in `next.config.ts`).
