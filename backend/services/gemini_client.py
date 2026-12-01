import os
from pathlib import Path
from typing import Iterable, Optional
from dotenv import load_dotenv
from google import genai
from google.genai import types

_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(_ENV_PATH)

PRIMARY_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
BACKUP_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-flash-lite-latest"]
GEMINI_MODELS = list(dict.fromkeys([PRIMARY_MODEL] + BACKUP_MODELS))

# Tracks models reported as retired (404 NOT_FOUND) for the active API key so we don't repeat failed roundtrips
_RETIRED_MODELS: set[str] = set()


class GeminiServiceError(RuntimeError):
    """Raised when the Gemini API cannot process a request."""


def get_gemini_client(timeout_ms: int = 30_000, attempts: int = 1) -> genai.Client:
    """
    Returns an authenticated google-genai Client configured with an explicit HTTP timeout
    and bounded retry attempts so requests never hang indefinitely.
    """
    load_dotenv(_ENV_PATH)
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise GeminiServiceError("GEMINI_API_KEY is not configured in backend/.env.")
    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=timeout_ms,
            retry_options=types.HttpRetryOptions(attempts=attempts),
        ),
    )


def _thinking_config_for(
    model_name: str,
    thinking_level: Optional[str],
    thinking_budget: Optional[int],
) -> Optional[types.ThinkingConfig]:
    """Maps thinking parameters cleanly per Gemini model family (3.5/3.8 use thinking_level; 2.5 uses thinking_budget)."""
    if thinking_level is None and thinking_budget is None:
        return None
    lower = model_name.lower()
    if "2.5" in lower:
        budget = 0 if thinking_budget == 0 or thinking_level in ("minimal", "low") else thinking_budget
        if budget is not None:
            return types.ThinkingConfig(thinking_budget=budget)
        return None
    if "3.8" in lower:
        level = "low" if (thinking_budget == 0 or thinking_level == "minimal") else (thinking_level or "low")
        return types.ThinkingConfig(thinking_level=level)
    if "3.5" in lower or "flash-lite" in lower:
        level = "minimal" if (thinking_budget == 0 or thinking_level == "minimal") else (thinking_level or "low")
        return types.ThinkingConfig(thinking_level=level)
    if thinking_level is not None:
        return types.ThinkingConfig(thinking_level=thinking_level)
    return None


def generate_with_gemini(
    client: genai.Client,
    *,
    contents,
    response_schema=None,
    max_output_tokens: int = 2048,
    model: Optional[str] = None,
    fallback_models: Optional[Iterable[str]] = None,
    thinking_level: Optional[str] = None,
    thinking_budget: Optional[int] = None,
):
    """
    Calls client.models.generate_content using strict JSON output (response_mime_type='application/json'),
    an optional Pydantic response_schema, and explicit token/thinking budgets.
    """
    if fallback_models is not None:
        raw_chain = list(dict.fromkeys(([model] if model else []) + list(fallback_models)))
    else:
        raw_chain = list(dict.fromkeys(([model] if model else []) + GEMINI_MODELS))

    chain = [m for m in raw_chain if m not in _RETIRED_MODELS] or raw_chain

    errors: list[str] = []
    for candidate in chain:
        config_kwargs: dict = {
            "response_mime_type": "application/json",
            "max_output_tokens": max_output_tokens,
        }
        if response_schema is not None:
            config_kwargs["response_schema"] = response_schema
        tc = _thinking_config_for(candidate, thinking_level, thinking_budget)
        if tc is not None:
            config_kwargs["thinking_config"] = tc
        config = types.GenerateContentConfig(**config_kwargs)

        try:
            return client.models.generate_content(model=candidate, contents=contents, config=config)
        except Exception as exc:
            msg = str(exc)
            is_not_found = "404" in msg or "NOT_FOUND" in msg
            is_transient = any(
                code in msg for code in ("503", "429", "UNAVAILABLE", "RESOURCE_EXHAUSTED")
            )
            if is_not_found:
                _RETIRED_MODELS.add(candidate)
            errors.append(f"{candidate}: {msg}")
            if not (is_not_found or is_transient):
                raise GeminiServiceError(f"Gemini API error ({candidate}): {msg}") from exc
            print(f"[Gemini] {candidate} unavailable: {msg[:160]}")

    raise GeminiServiceError("All Gemini models failed: " + " | ".join(errors))
