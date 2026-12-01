import os
import secrets
from pathlib import Path
from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session
from database import Base, SessionLocal, engine, get_db
import models
import auth
from routers import auth as auth_router
from routers import audio as audio_router
from routers import history as history_router
from routers import admin as admin_router
from routers import questions as questions_router
from services.supabase_auth_service import sync_supabase_auth_users
from seed_questions import seed_speaking_questions

# Create PostgreSQL tables in Supabase if they do not exist yet
Base.metadata.create_all(bind=engine)

# Ensure incremental schema columns / nullable constraints align on existing Supabase tables
with engine.begin() as _conn:
    _conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS supabase_uid VARCHAR(64)"))
    _conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_supabase_uid ON users (supabase_uid)"))
    _conn.execute(text("ALTER TABLE verification_codes ALTER COLUMN user_id DROP NOT NULL"))
    _conn.execute(text("ALTER TABLE speech_analysis ADD COLUMN IF NOT EXISTS feedback_json TEXT"))

app = FastAPI(
    title="VoiceIQ API — AI Voice Communication Practice & Speech Analysis",
    description="Backend service powering speech-to-text, communication metrics, and student/admin dashboards for VoiceIQ.",
    version="1.0.0",
)

# CORS Configuration driven by FRONTEND_URL in backend/.env
_frontend_url = os.getenv("FRONTEND_URL", "http://localhost:5173").strip()
_cors_origins = list(
    dict.fromkeys(
        [o.strip().rstrip("/") for o in _frontend_url.split(",") if o.strip()]
        + ["http://localhost:5173", "http://127.0.0.1:5173"]
    )
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Ensure upload directory exists and mount static serving for audio recordings
_BACKEND_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = os.getenv("UPLOAD_DIR", str(_BACKEND_DIR / "uploads"))
os.makedirs(UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

# Include Modular Routers
app.include_router(auth_router.router)
app.include_router(audio_router.router)
app.include_router(history_router.router)
app.include_router(admin_router.router)
app.include_router(questions_router.router)

app.add_api_route(
    "/generate-question",
    questions_router.generate_single_practice_question,
    methods=["GET", "POST"],
    tags=["Practice Questions"],
)


# Create the single administrator on first startup. Credentials come from the environment
# (ADMIN_EMAIL / ADMIN_PASSWORD) so they never appear in the public repository.
@app.on_event("startup")
def seed_admin_account():
    db = SessionLocal()
    try:
        # Analyses interrupted by a restart can never finish; let the app tell the student
        db.query(models.AnalysisJob).filter(models.AnalysisJob.status == "processing").update(
            {"status": "failed", "error": "The analysis was interrupted. Please record and submit again."}
        )
        db.commit()

        if not db.query(models.User).filter(models.User.role == "admin").first():
            admin_email = os.getenv("ADMIN_EMAIL", "admin@voiceiq.edu").strip().lower()
            admin_password = os.getenv("ADMIN_PASSWORD")
            if not admin_password:
                admin_password = secrets.token_urlsafe(12)
                print(f">> ADMIN_PASSWORD not set; generated admin password for {admin_email}: {admin_password}")
            db.add(
                models.User(
                    name=os.getenv("ADMIN_NAME", "VoiceIQ Admin"),
                    email=admin_email,
                    email_verified=True,
                    password_hash=auth.get_password_hash(admin_password),
                    role="admin",
                )
            )
            db.commit()
            print(f">> Created admin account: {admin_email}")

        # Two-way sync: pull any users added via Supabase Dashboard Authentication -> Users
        sync_stats = sync_supabase_auth_users(db)
        if sync_stats["imported"] or sync_stats["linked"]:
            print(f">> Supabase Auth sync: {sync_stats['imported']} imported, {sync_stats['linked']} linked")

        q_stats = seed_speaking_questions(db)
        if q_stats["inserted"]:
            print(f">> Seeded speaking_questions: {q_stats['inserted']} added ({q_stats['total']} total)")
        questions_router._get_bank_items(db)
    except Exception as e:
        print(f">> Startup seeding notice: {e}")
    finally:
        db.close()


# Health check endpoints
@app.get("/health")
@app.get("/api/health")
def health_check():
    return {
        "status": "online",
        "service": "VoiceIQ AI Speech Backend",
        "version": "1.2.0",
        "database": "connected",
    }


@app.get("/health/db")
def health_check_db(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        return {"database": "connected"}
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Database health check failed: {exc}",
        )


# Global exception handler prevents unhandled stack trace leaks to clients
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    print(f"[Internal Exception] {request.method} {request.url.path}: {exc}")
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "A server error occurred. Please verify network connectivity and retry."},
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
