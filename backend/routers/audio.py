import json
import os
import time
import shutil
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, UploadFile, File, Form, status
from sqlalchemy.orm import Session
from database import get_db, SessionLocal
import models
import schemas
import auth
from services.analysis_service import analysis_service
from services.gemini_client import GeminiServiceError

router = APIRouter(prefix="/api/audio", tags=["Audio & Speech Analysis"])

_BACKEND_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = os.getenv("UPLOAD_DIR", str(_BACKEND_DIR / "uploads"))
os.makedirs(UPLOAD_DIR, exist_ok=True)

ALLOWED_EXTS = [".wav", ".m4a", ".mp3", ".aac", ".webm", ".ogg", ".mp4", ".3gp"]


async def save_upload(audio: UploadFile, user_id: int) -> str:
    """Stores the uploaded recording and returns its path."""
    file_ext = os.path.splitext(audio.filename)[1].lower() if audio.filename else ".wav"
    if file_ext not in ALLOWED_EXTS:
        file_ext = ".wav"
    file_path = os.path.join(UPLOAD_DIR, f"user_{user_id}_{int(time.time() * 1000)}{file_ext}")
    try:
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(audio.file, buffer)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to write audio recording to disk: {str(e)}"
        )
    finally:
        await audio.close()
    return file_path


def remove_file(path: str) -> None:
    try:
        os.remove(path)
    except OSError:
        pass


def save_session(db: Session, student_id: int, prompt: str, file_path: str, data: dict) -> models.PracticeSession:
    """Persists a finished analysis as a practice session."""
    session = models.PracticeSession(
        student_id=student_id,
        prompt=prompt.strip(),
        audio_path=f"/uploads/{os.path.basename(file_path)}",
        transcript=data["transcript"],
        overall_score=data["overall_score"],
    )
    db.add(session)
    db.flush()
    db.add(models.SpeechAnalysis(
        practice_session_id=session.id,
        fluency_score=data["fluency_score"],
        pronunciation_score=data["pronunciation_score"],
        grammar_score=data["grammar_score"],
        vocabulary_score=data["vocabulary_score"],
        confidence_score=data["confidence_score"],
        words_per_minute=data["words_per_minute"],
        filler_word_count=data["filler_word_count"],
        feedback=data["feedback"],
        feedback_json=data.get("feedback_json"),
    ))
    db.commit()
    db.refresh(session)
    from routers.questions import invalidate_student_prompt_cache
    invalidate_student_prompt_cache(student_id)
    return session


def require_prompt(prompt: str) -> None:
    if not prompt or not prompt.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Speaking prompt is required.")


def _resolve_question_context(db: Session, prompt: str, question_id: Optional[int]) -> Optional[dict]:
    """Fetches category, expected_framework, and key_elements from Supabase speaking_questions."""
    row = None
    if question_id is not None:
        row = db.query(models.SpeakingQuestion).filter(models.SpeakingQuestion.id == question_id).first()
    if row is None and prompt.strip():
        row = (
            db.query(models.SpeakingQuestion)
            .filter(models.SpeakingQuestion.prompt_text == prompt.strip())
            .first()
        )
    if row is None:
        return None
    try:
        key_elements = json.loads(row.key_elements) if row.key_elements else []
    except Exception:
        key_elements = []
    return {
        "question_id": row.id,
        "category": row.category,
        "subtopic": row.subtopic,
        "difficulty": row.difficulty,
        "expected_framework": row.expected_framework,
        "key_elements": key_elements if isinstance(key_elements, list) else [],
    }


@router.post("/analyze", response_model=schemas.AudioAnalyzeResponse)
async def analyze_audio_session(
    prompt: Optional[str] = Form(default=None),
    question_text: Optional[str] = Form(default=None),
    duration: float = Form(30.0),
    question_id: Optional[int] = Form(default=None),
    audio: UploadFile = File(...),
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    """Analyzes a recording synchronously using Whisper, acoustic telemetry, and question-specific Gemini evaluation."""
    resolved_prompt = (question_text or prompt or "").strip()
    require_prompt(resolved_prompt)
    try:
        analysis_service.ensure_configured()
    except GeminiServiceError as e:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(e))

    question_context = _resolve_question_context(db, resolved_prompt, question_id)
    file_path = await save_upload(audio, current_user.id)
    try:
        data = await analysis_service.analyze_recording(
            file_path, resolved_prompt, duration, question_context=question_context
        )
    except ValueError as e:
        remove_file(file_path)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except GeminiServiceError as e:
        remove_file(file_path)
        print(f"[Gemini Error] {e}")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(e))
    except Exception as e:
        remove_file(file_path)
        print(f"[Analysis Error] {e}")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Speech analysis failed: {str(e)}",
        )

    session = save_session(db, current_user.id, resolved_prompt, file_path, data)
    return schemas.AudioAnalyzeResponse(
        session_id=session.id,
        prompt=session.prompt,
        transcript=session.transcript,
        overall_score=session.overall_score,
        analysis=schemas.SpeechAnalysisSchema.model_validate(session.analysis),
    )


async def run_analysis_job(
    job_id: int,
    student_id: int,
    prompt: str,
    file_path: str,
    duration: float,
    question_context: Optional[dict] = None,
) -> None:
    """Background worker: analyzes the recording and records the outcome or descriptive error."""
    db = SessionLocal()
    try:
        job = db.query(models.AnalysisJob).filter(models.AnalysisJob.id == job_id).first()
        if not job:
            return
        try:
            data = await analysis_service.analyze_recording(
                file_path, prompt, duration, question_context=question_context
            )
            session = save_session(db, student_id, prompt, file_path, data)
            job.status, job.session_id = "done", session.id
        except ValueError as e:
            remove_file(file_path)
            job.status, job.error = "failed", str(e)
        except Exception as e:
            print(f"[Analysis Error] job {job_id}: {e}")
            remove_file(file_path)
            db.rollback()
            job = db.query(models.AnalysisJob).filter(models.AnalysisJob.id == job_id).first()
            if job:
                job.status, job.error = "failed", f"Speech analysis failed: {str(e)}"
        db.commit()
    finally:
        db.close()


@router.post("/analyze-async", response_model=schemas.AnalysisJobResponse)
async def start_analysis(
    background_tasks: BackgroundTasks,
    prompt: Optional[str] = Form(default=None),
    question_text: Optional[str] = Form(default=None),
    duration: float = Form(30.0),
    question_id: Optional[int] = Form(default=None),
    audio: UploadFile = File(...),
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    """Accepts a recording and returns at once; the app polls /jobs/{id} and notifies when done."""
    resolved_prompt = (question_text or prompt or "").strip()
    require_prompt(resolved_prompt)
    try:
        analysis_service.ensure_configured()
    except GeminiServiceError as e:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(e))

    question_context = _resolve_question_context(db, resolved_prompt, question_id)
    file_path = await save_upload(audio, current_user.id)
    job = models.AnalysisJob(student_id=current_user.id, prompt=resolved_prompt, status="processing")
    db.add(job)
    db.commit()
    db.refresh(job)
    background_tasks.add_task(
        run_analysis_job, job.id, current_user.id, resolved_prompt, file_path, duration, question_context
    )
    return schemas.AnalysisJobResponse(job_id=job.id, status=job.status)


@router.get("/jobs/{job_id}", response_model=schemas.AnalysisJobResponse)
def get_analysis_job(
    job_id: int,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    job = db.query(models.AnalysisJob).filter(
        models.AnalysisJob.id == job_id, models.AnalysisJob.student_id == current_user.id
    ).first()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Analysis not found.")
    return schemas.AnalysisJobResponse(job_id=job.id, status=job.status, error=job.error, session_id=job.session_id)
