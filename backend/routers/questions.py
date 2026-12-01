import asyncio
import json
import random
import threading
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc
from sqlalchemy.orm import Session
from database import get_db
import auth
import models
import schemas
from services.gemini_client import (
    GeminiServiceError,
    generate_with_gemini,
    get_gemini_client,
)

router = APIRouter(prefix="/api/questions", tags=["Practice Questions"])

QUESTION_MODEL = "gemini-3.5-flash-lite"
QUESTION_FALLBACKS = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-flash-lite-latest"]

# Process-local caches synced with Supabase writes so UI category/question switching stays <50ms
_BANK_LOCK = threading.Lock()
_SPEAKING_BANK: Optional[list[schemas.PracticeQuestionItem]] = None
_ANSWERED_PROMPTS_CACHE: dict[int, list[str]] = {}


def invalidate_student_prompt_cache(student_id: int) -> None:
    _ANSWERED_PROMPTS_CACHE.pop(student_id, None)


def _get_bank_items(db: Session) -> list[schemas.PracticeQuestionItem]:
    global _SPEAKING_BANK
    if _SPEAKING_BANK is not None:
        return _SPEAKING_BANK
    with _BANK_LOCK:
        if _SPEAKING_BANK is None:
            rows = (
                db.query(models.SpeakingQuestion)
                .order_by(desc(models.SpeakingQuestion.created_at))
                .all()
            )
            _SPEAKING_BANK = [_to_question_item(q, source="bank") for q in rows]
    return _SPEAKING_BANK

CATEGORY_DEFAULT_FRAMEWORKS = {
    "Behavioral & Leadership": "STAR",
    "System Design & Technical Communication": "Problem-Action-Result",
    "Self-Introduction & Career Pitch": "Context-Challenge-Outcome",
    "Impromptu & Structured Thinking": "PREP",
    "Situational & Crisis Handling": "STAR",
    "Public Speaking & Storytelling": "Thesis-Evidence-Takeaway",
}


class VariationQuestionSchema(BaseModel):
    prompt_text: str = Field(..., min_length=15)
    subtopic: str = Field(..., min_length=3, max_length=80)
    expected_framework: str = Field(..., min_length=3, max_length=60)
    key_elements: List[str] = Field(..., min_length=2, max_length=4)


class MinimalQuestionResponse(BaseModel):
    id: int
    question: str
    category: str
    subtopic: str
    difficulty: str
    expected_framework: str
    key_elements: List[str]
    tip: str


def _parse_key_elements(raw: Optional[str]) -> list[str]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(x).strip() for x in parsed if str(x).strip()]
    except Exception:
        pass
    return []


def _to_question_item(q: models.SpeakingQuestion, source: str = "bank") -> schemas.PracticeQuestionItem:
    return schemas.PracticeQuestionItem(
        id=q.id,
        category=q.category,
        topic=q.category,
        subtopic=q.subtopic,
        difficulty=q.difficulty,
        prompt_text=q.prompt_text,
        expected_framework=q.expected_framework,
        key_elements=_parse_key_elements(q.key_elements),
        source=source,
        created_at=q.created_at,
    )


def _get_recent_answered_prompts(db: Session, student_id: int, limit: int = 200) -> list[str]:
    cached = _ANSWERED_PROMPTS_CACHE.get(student_id)
    if cached is not None:
        return cached[:limit]
    rows = (
        db.query(models.PracticeSession.prompt)
        .filter(models.PracticeSession.student_id == student_id)
        .order_by(desc(models.PracticeSession.created_at))
        .limit(limit)
        .all()
    )
    prompts = [r[0].strip() for r in rows if r[0] and r[0].strip()]
    _ANSWERED_PROMPTS_CACHE[student_id] = prompts
    return prompts


def _pick_framework_for_category(db: Session, category: str) -> str:
    row = (
        db.query(models.SpeakingQuestion.expected_framework)
        .filter(models.SpeakingQuestion.category == category)
        .first()
    )
    if row and row[0]:
        return row[0]
    return CATEGORY_DEFAULT_FRAMEWORKS.get(category, "STAR")


def _generate_variation_sync(
    *,
    category: str,
    difficulty: str,
    expected_framework: str,
    exclude_prompts: list[str],
) -> VariationQuestionSchema:
    avoid_block = (
        "\n".join(f"- {p}" for p in exclude_prompts[:5]) if exclude_prompts else "(none yet)"
    )
    prompt = f"""Create one fresh, realistic scenario-based speaking prompt.
Category: "{category}"
Difficulty: "{difficulty}"
Expected Answer Framework: "{expected_framework}"

Do NOT repeat or closely paraphrase these recent prompts:
{avoid_block}

Return JSON with:
- prompt_text: the speaking prompt (30-90s spoken response)
- subtopic: short 2-4 word subtopic label
- expected_framework: "{expected_framework}"
- key_elements: 3 concise elements a strong answer must cover"""

    client = get_gemini_client(timeout_ms=25_000, attempts=1)
    response = generate_with_gemini(
        client,
        model=QUESTION_MODEL,
        fallback_models=QUESTION_FALLBACKS,
        contents=prompt,
        response_schema=VariationQuestionSchema,
        max_output_tokens=256,
        thinking_budget=0,
    )
    parsed: Optional[VariationQuestionSchema] = getattr(response, "parsed", None)
    if parsed is None:
        raw_text = (response.text or "").strip()
        if not raw_text:
            raise GeminiServiceError("Gemini returned an empty variation payload.")
        parsed = VariationQuestionSchema.model_validate_json(raw_text)
    return parsed


@router.get("/categories", response_model=schemas.QuestionCategoriesResponse)
def list_question_categories(
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db),
):
    """Returns distinct categories, difficulties, and counts from Supabase speaking_questions."""
    bank = _get_bank_items(db)
    counts: dict[str, int] = {}
    existing_diffs: set[str] = set()
    for item in bank:
        counts[item.category] = counts.get(item.category, 0) + 1
        if item.difficulty:
            existing_diffs.add(item.difficulty)

    categories = sorted(counts.keys())
    diff_order = ["Beginner", "Intermediate", "Executive"]
    difficulties = [d for d in diff_order if d in existing_diffs] + sorted(
        existing_diffs - set(diff_order)
    )

    return schemas.QuestionCategoriesResponse(
        categories=categories,
        difficulties=difficulties or diff_order,
        counts_by_category=counts,
    )


async def _create_and_save_variation(
    db: Session,
    *,
    student_id: int,
    category: str,
    difficulty: str,
    exclude_prompts: list[str],
) -> models.SpeakingQuestion:
    target_diff = difficulty if difficulty in ("Beginner", "Intermediate", "Executive") else "Intermediate"
    expected_fw = _pick_framework_for_category(db, category)

    try:
        generated = await asyncio.wait_for(
            asyncio.to_thread(
                _generate_variation_sync,
                category=category,
                difficulty=target_diff,
                expected_framework=expected_fw,
                exclude_prompts=exclude_prompts,
            ),
            timeout=28.0,
        )
    except asyncio.TimeoutError:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="AI variation generation timed out while contacting Gemini. Please retry.",
        )
    except GeminiServiceError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to generate dynamic AI variation: {exc}",
        )

    record = models.SpeakingQuestion(
        category=category,
        subtopic=generated.subtopic.strip() or "AI Scenario",
        difficulty=target_diff,
        prompt_text=generated.prompt_text.strip(),
        expected_framework=generated.expected_framework.strip() or expected_fw,
        key_elements=json.dumps([e.strip() for e in generated.key_elements if e.strip()]),
        created_by_student_id=student_id,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    if _SPEAKING_BANK is not None:
        with _BANK_LOCK:
            _SPEAKING_BANK.insert(0, _to_question_item(record, source="ai_variation"))
    return record


@router.get("/generate", response_model=MinimalQuestionResponse)
async def generate_single_practice_question(
    topic: Optional[str] = Query(default=None, max_length=100),
    category: Optional[str] = Query(default=None, max_length=100),
    difficulty: Optional[str] = Query(default="Intermediate", max_length=30),
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db),
):
    """Generates a live AI scenario variation via Gemini, saves it to speaking_questions, and returns it."""
    selected_cat = (category or topic or "Behavioral & Leadership").strip() or "Behavioral & Leadership"
    exclusions = _get_recent_answered_prompts(db, current_user.id, limit=5)
    record = await _create_and_save_variation(
        db,
        student_id=current_user.id,
        category=selected_cat,
        difficulty=(difficulty or "Intermediate").strip(),
        exclude_prompts=exclusions,
    )
    elements = _parse_key_elements(record.key_elements)
    tip = (
        f"Structure using {record.expected_framework}. Cover: {', '.join(elements[:3])}."
        if elements
        else f"Structure your response using {record.expected_framework}."
    )
    return MinimalQuestionResponse(
        id=record.id,
        question=record.prompt_text,
        category=record.category,
        subtopic=record.subtopic,
        difficulty=record.difficulty,
        expected_framework=record.expected_framework,
        key_elements=elements,
        tip=tip,
    )


@router.get("/practice", response_model=schemas.PracticeQuestionsResponse)
async def get_dynamic_practice_questions(
    topic: Optional[str] = Query(default=None, max_length=100),
    category: Optional[str] = Query(default=None, max_length=100),
    difficulty: Optional[str] = Query(default=None, max_length=30),
    exclude_id: Optional[int] = Query(default=None),
    count: int = Query(default=1, ge=1, le=10),
    refresh: bool = Query(default=False),
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db),
):
    """
    Hybrid Supabase Question Bank + Live Gemini Variation:
    - When refresh=false: returns unseen prompts for this student from `speaking_questions`
      filtered by category and optional difficulty, excluding prompts already in practice_sessions.
    - When refresh=true (or bank exhausted): generates a brand-new AI variation via Gemini,
      persists it into Supabase `speaking_questions`, and returns it.
    """
    bank = _get_bank_items(db)
    selected_cat = (category or topic or "").strip()
    if not selected_cat:
        selected_cat = sorted({q.category for q in bank})[0] if bank else "Behavioral & Leadership"

    clean_diff = (difficulty or "").strip()
    if clean_diff.lower() in ("", "all"):
        clean_diff = ""

    answered_prompts = _get_recent_answered_prompts(db, current_user.id, limit=200)
    answered_lower = {p.lower() for p in answered_prompts}

    if not refresh:
        all_candidates = [
            q
            for q in bank
            if q.category == selected_cat
            and (not clean_diff or q.difficulty.lower() == clean_diff.lower())
        ]

        unseen = [
            q
            for q in all_candidates
            if q.prompt_text.strip().lower() not in answered_lower
            and (exclude_id is None or q.id != exclude_id)
        ]
        pool = unseen if unseen else [q for q in all_candidates if exclude_id is None or q.id != exclude_id]

        if pool:
            sample_size = min(count, len(pool))
            selected = random.sample(pool, sample_size)
            fw = selected[0].expected_framework
            return schemas.PracticeQuestionsResponse(
                category=selected_cat,
                topic=selected_cat,
                focus_note=f"Target framework: {fw} • {len(unseen)} unseen in {selected_cat}",
                unseen_remaining=len(unseen),
                questions=selected,
            )

    record = await _create_and_save_variation(
        db,
        student_id=current_user.id,
        category=selected_cat,
        difficulty=clean_diff or "Intermediate",
        exclude_prompts=answered_prompts[:5],
    )
    return schemas.PracticeQuestionsResponse(
        category=record.category,
        topic=record.category,
        focus_note=f"Fresh AI variation saved to bank • Framework: {record.expected_framework}",
        unseen_remaining=1,
        questions=[_to_question_item(record, source="ai_variation")],
    )
