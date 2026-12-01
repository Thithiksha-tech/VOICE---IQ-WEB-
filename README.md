# VoiceIQ — AI Voice Communication & Interview Coaching Platform

VoiceIQ is a full-stack spoken communication and interview practice web application that records browser audio, transcribes speech verbatim using **Faster-Whisper**, computes deterministic acoustic and fluency telemetry via **Librosa** and **PyAV**, and evaluates prompt-specific relevance, framework adherence, and tailored coaching via **Google Gemini** (`google-genai`), persisted on **Supabase PostgreSQL**.

---

## Key Features

### Student Portal
- **Editorial High-Contrast Interface:** Responsive React 19 + TypeScript UI styled with Tailwind CSS v4, olive-sage/ivory workspace surfaces (`#F7F5EE` cards, `#1F1E19` espresso headings), and live waveform studio controls.
- **Multi-Topic Question Bank (`speaking_questions`):** 94 curated speaking prompts seeded across 6 categories (`Behavioral & Leadership`, `System Design & Technical Communication`, `Self-Introduction & Career Pitch`, `Impromptu & Structured Thinking`, `Situational & Crisis Handling`, `Public Speaking & Storytelling`) and 3 difficulty levels (`Beginner`, `Intermediate`, `Executive`).
- **Hybrid Selection + Live AI Variations:** Instant database-first switching between unseen prompts (read-through cached for `<50ms` warm switching), plus explicit **"Generate Fresh AI Variation"** powered by Gemini that saves new scenario prompts back into Supabase.
- **Browser Speaking Studio (`MediaRecorder` API):**
  - Timestamp-anchored `performance.now()` recording timer (`MM:SS` with `tabular-nums`), live 16-bar `AnalyserNode` waveform visualization, playback review, and audio file upload support (`.webm`, `.ogg`, `.wav`, `.mp4`, `.m4a`, `.mp3`, `.aac`, `.3gp`).
  - Request-ID and `AbortController` guards synchronously reset recordings, timers, and pending requests whenever switching prompts or categories.
  - Inline stepped processing indicator (`Transcribing` → `Evaluating` → `Finalizing`) with optional background completion notifications.
- **Question-Specific Relevance & Transcript Analysis:**
  - Evaluates **Topic Relevance** (`relevance_score`, `is_on_topic`) against the exact `expected_framework` (`STAR`, `PREP`, `Problem-Action-Result`, `Context-Challenge-Outcome`, `Thesis-Evidence-Takeaway`) and required `key_elements`, penalizing off-topic or generic bio responses.
  - Highlights detected filler words directly inline inside the verbatim transcript (`uh`, `um`, `like`, `you know`, `basically`, `actually`, `so`), displays Strengths, Areas to Improve, and a tailored **Polished Sample Answer**.
- **History & Longitudinal Progress:** Searchable session archive, per-session detail drill-down, SVG score-over-time trajectory chart, and average skill pillar bars.

### Authentication & Admin Console
- **Two-Way Supabase Sync & Auth:** JWT (`HS256`) authentication with `bcrypt` password hashing, automatic sync between Supabase Auth (`auth.users`) and PostgreSQL `public.users`, first-login student setup, password reset, and 6-digit email verification OTP support.
- **Admin Dashboard:** Cohort KPI overview, recent practice activity feed, searchable/filterable student roster (`Active` / `Setup Needed`), bulk roster import, skill-breakdown drill-down, and 2-step student login reset.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React `19`, TypeScript `5.8`, Vite `6.2`, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide React |
| **Backend API** | FastAPI `0.115.0`, Uvicorn `0.30.6`, Python `3.11.9`, Pydantic `2.9.2`, HTTPX |
| **Speech & Acoustic ML** | Faster-Whisper `1.2.1` (`base` model, CPU `int8`), PyAV `18.1.1`, SoundFile `0.14.0`, Librosa `0.11.0`, NumPy |
| **LLM Evaluation & Generation** | Google GenAI SDK (`google-genai 1.75.0`) using `gemini-3.5-flash-lite` / `gemini-3.8-flash` with strict Pydantic `response_schema` |
| **Database & Auth** | Supabase PostgreSQL (Session Pooler, `sslmode=require`), SQLAlchemy `2.0.35`, Psycopg2 `2.9.10`, `python-jose`, `passlib[bcrypt]` |

---

## Project Structure

```text
VOICE-IQ-main/
├── src/                         # React + Vite + TypeScript frontend
│   ├── components/              # ScoreBadge, MetricBar, ProtectedRoute, NotificationOverlays
│   ├── context/                 # AuthContext, AnalysisWatcherContext
│   ├── hooks/                   # useAudioRecorder (MediaRecorder + Web Audio waveform)
│   ├── routes/                  # AppRouter (role-based student/admin routing)
│   ├── screens/
│   │   ├── auth/                # LoginScreen, AccountSetupScreen, ForgotPasswordScreen
│   │   ├── student/             # StudentDashboardScreen, PracticeScreen, AnalysisResultScreen,
│   │   │                        # SessionDetailScreen, HistoryScreen, ProgressScreen, ProfileScreen, ChangeEmailScreen
│   │   └── admin/               # AdminDashboardScreen, AdminStudentDetailScreen
│   ├── services/                # apiService.ts (typed FastAPI client)
│   ├── types/                   # models.ts (shared interfaces)
│   └── utils/                   # constants.ts (date helpers & API_BASE_URL)
├── backend/                     # FastAPI Python backend
│   ├── routers/                 # auth.py, audio.py, history.py, admin.py, questions.py
│   ├── services/                # analysis_service.py, gemini_client.py, email_service.py, supabase_auth_service.py
│   ├── auth.py                  # JWT & password utilities + read-through auth cache
│   ├── database.py              # SQLAlchemy PostgreSQL engine (SSL required)
│   ├── main.py                  # FastAPI entrypoint, CORS, startup seeding & health checks
│   ├── models.py                # 7 ORM tables (users, verification_codes, analysis_jobs, practice_sessions,
│   │                            # speech_analysis, practice_questions, speaking_questions)
│   ├── schemas.py               # Pydantic request/response schemas
│   ├── seed_questions.py        # Idempotent 94-prompt speaking_questions seeder
│   └── requirements.txt         # Python dependencies
├── lib/                         # Original Flutter mobile blueprint (reference)
├── package.json                 # Frontend scripts & dependencies
├── .env.example                 # Frontend environment variable template
└── backend/.env.example         # Backend environment variable template
```

---

## Local Setup & Running

### 1. Prerequisites
- **Node.js** `20+` (verified on `v24.22.1`) and **npm**
- **Python** `3.11+`
- A **Supabase** PostgreSQL project (Session Pooler URI with `sslmode=require`)
- A **Google Gemini API key**

### 2. Configure Environment Variables

Copy the example templates and populate your credentials (never commit `.env` files):

- **Frontend (`.env`):**
  ```env
  VITE_API_BASE_URL=http://127.0.0.1:8000
  ```
- **Backend (`backend/.env`):**
  See [backend/.env.example](backend/.env.example) for required variables including:
  - `DATABASE_URL` (Supabase PostgreSQL connection string with `?sslmode=require`)
  - `GEMINI_API_KEY`
  - `SECRET_KEY` / `JWT_SECRET`, `ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES`
  - `FRONTEND_URL` (for CORS, e.g. `http://localhost:5173,http://127.0.0.1:5173`)
  - Optional: `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (for two-way Auth sync), `SMTP_*` / email relay variables, `ADMIN_EMAIL`, `ADMIN_PASSWORD`

### 3. Install & Start Backend

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
python seed_questions.py
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### 4. Install & Start Frontend

```bash
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173/` in your browser.

---

## Build & Verification Commands

```bash
# Type-check frontend TypeScript
npm run lint

# Build production bundle into dist/
npm run build
```

Verify backend connectivity:
- `GET http://127.0.0.1:8000/health` → service status
- `GET http://127.0.0.1:8000/health/db` → executes `SELECT 1` on Supabase PostgreSQL

---

## Core API Endpoints

| Group | Endpoints |
| :--- | :--- |
| **Health** | `GET /health`, `GET /api/health`, `GET /health/db` |
| **Auth** | `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/send-verification`, `POST /api/auth/verify-code`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `GET /api/auth/me`, `POST /api/auth/set-password`, `POST /api/auth/email/send-code`, `POST /api/auth/email/verify` |
| **Questions** | `GET /api/questions/categories`, `GET /api/questions/practice`, `GET /api/questions/generate`, `GET/POST /generate-question` |
| **Audio & Analysis** | `POST /api/audio/analyze`, `POST /api/audio/analyze-async`, `GET /api/audio/jobs/{job_id}` |
| **History** | `GET /api/history/dashboard/me`, `GET /api/history/student/{student_id}`, `GET /api/history/{session_id}` |
| **Admin** | `GET /api/admin/dashboard`, `GET /api/admin/students`, `POST /api/admin/students/import`, `POST /api/admin/students/{student_id}/reset-login` |

