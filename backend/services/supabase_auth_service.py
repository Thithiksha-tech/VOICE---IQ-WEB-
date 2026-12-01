import os
import secrets
from pathlib import Path
from typing import Any, Dict, Optional

import httpx
from dotenv import load_dotenv
from sqlalchemy import func
from sqlalchemy.orm import Session

import auth
import models

_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(_ENV_PATH)


def _supabase_config() -> tuple[str, str]:
    load_dotenv(_ENV_PATH)
    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    key = os.getenv("SUPABASE_SECRET_KEY", "").strip()
    return url, key


def is_supabase_auth_configured() -> bool:
    url, key = _supabase_config()
    return bool(url and key)


def _admin_headers(secret_key: str) -> dict[str, str]:
    return {
        "apikey": secret_key,
        "Authorization": f"Bearer {secret_key}",
        "Content-Type": "application/json",
    }


def list_supabase_auth_users() -> list[Dict[str, Any]]:
    """Fetches all users from Supabase Auth (Authentication -> Users) using SUPABASE_SECRET_KEY."""
    url, key = _supabase_config()
    if not url or not key:
        return []

    users: list[Dict[str, Any]] = []
    page = 1
    per_page = 200
    while True:
        resp = httpx.get(
            f"{url}/auth/v1/admin/users",
            params={"page": page, "per_page": per_page},
            headers=_admin_headers(key),
            timeout=15.0,
        )
        if resp.status_code != 200:
            print(f"[Supabase Sync] admin list_users failed ({resp.status_code}): {resp.text[:200]}")
            break
        batch = resp.json().get("users", [])
        if not batch:
            break
        users.extend(batch)
        if len(batch) < per_page:
            break
        page += 1
    return users


def create_supabase_auth_user(
    email: str,
    password: str,
    name: str,
    register_number: Optional[str] = None,
    role: str = "student",
) -> Optional[str]:
    """
    Creates (or links) a user in Supabase Auth via Admin API so public.users and auth.users stay in sync.
    Returns the Supabase Auth user UUID if successful, or None if unavailable.
    """
    url, key = _supabase_config()
    if not url or not key:
        return None

    payload = {
        "email": email.strip().lower(),
        "password": password,
        "email_confirm": True,
        "user_metadata": {
            "full_name": name.strip(),
            "register_number": register_number,
            "role": role,
        },
        "app_metadata": {"role": role},
    }
    try:
        resp = httpx.post(
            f"{url}/auth/v1/admin/users",
            json=payload,
            headers=_admin_headers(key),
            timeout=15.0,
        )
        if resp.status_code in (200, 201):
            return resp.json().get("id")
        # If user already exists in auth.users, look them up and return their UUID
        for au in list_supabase_auth_users():
            if (au.get("email") or "").lower() == email.strip().lower():
                return au.get("id")
        print(f"[Supabase Sync] create_user notice ({resp.status_code}): {resp.text[:200]}")
    except Exception as exc:
        print(f"[Supabase Sync] create_user error: {exc}")
    return None


def verify_supabase_password(email: str, password: str) -> Optional[Dict[str, Any]]:
    """
    Verifies an email/password directly against Supabase Auth token endpoint.
    Used when a user was created in Supabase Dashboard Authentication -> Users.
    """
    url, key = _supabase_config()
    if not url or not key or "@" not in email:
        return None

    try:
        resp = httpx.post(
            f"{url}/auth/v1/token",
            params={"grant_type": "password"},
            json={"email": email.strip().lower(), "password": password},
            headers={"apikey": key, "Content-Type": "application/json"},
            timeout=15.0,
        )
        if resp.status_code == 200:
            return resp.json().get("user")
    except Exception as exc:
        print(f"[Supabase Auth] sign_in_with_password error: {exc}")
    return None


def update_supabase_auth_password(supabase_uid: str, new_password: str) -> None:
    """Keeps Supabase Auth password aligned when a user resets or sets a new password."""
    url, key = _supabase_config()
    if not url or not key or not supabase_uid:
        return
    try:
        httpx.put(
            f"{url}/auth/v1/admin/users/{supabase_uid}",
            json={"password": new_password},
            headers=_admin_headers(key),
            timeout=15.0,
        )
    except Exception as exc:
        print(f"[Supabase Sync] update_password notice: {exc}")


def sync_supabase_auth_users(db: Session) -> dict[str, int]:
    """
    Two-way sync between Supabase Auth (auth.users) and public.users:
    - Imports any Supabase Auth users missing from public.users.
    - Links supabase_uid on existing public.users rows matched by email.
    """
    if not is_supabase_auth_configured():
        return {"imported": 0, "linked": 0}

    imported = 0
    linked = 0
    try:
        auth_users = list_supabase_auth_users()
        for au in auth_users:
            uid = au.get("id")
            email = (au.get("email") or "").strip().lower()
            if not uid or not email:
                continue

            existing = (
                db.query(models.User)
                .filter(
                    (models.User.supabase_uid == uid)
                    | (func.lower(models.User.email) == email)
                )
                .first()
            )
            confirmed = bool(au.get("email_confirmed_at"))
            meta = au.get("user_metadata") or {}
            app_meta = au.get("app_metadata") or {}
            role = (app_meta.get("role") or meta.get("role") or "student").lower()
            if role not in ("student", "admin"):
                role = "student"

            if existing:
                changed = False
                if not existing.supabase_uid:
                    existing.supabase_uid = uid
                    changed = True
                if confirmed and not existing.email_verified:
                    existing.email_verified = True
                    changed = True
                if changed:
                    linked += 1
            else:
                display_name = (
                    meta.get("full_name")
                    or meta.get("name")
                    or email.split("@")[0].replace(".", " ").title()
                )[:100]
                reg_no = meta.get("register_number")
                if reg_no:
                    reg_no = str(reg_no).strip().upper()[:30]
                    reg_taken = (
                        db.query(models.User)
                        .filter(func.upper(models.User.register_number) == reg_no)
                        .first()
                    )
                    if reg_taken:
                        reg_no = None

                # Placeholder hash until user signs in (verified via Supabase Auth sign_in_with_password)
                # or resets password via email code.
                placeholder_hash = auth.get_password_hash(secrets.token_urlsafe(24))
                db.add(
                    models.User(
                        supabase_uid=uid,
                        name=display_name,
                        register_number=reg_no,
                        email=email,
                        email_verified=confirmed or True,
                        must_change_password=False,
                        password_hash=placeholder_hash,
                        role=role,
                    )
                )
                imported += 1

        if imported or linked:
            db.commit()
    except Exception as exc:
        db.rollback()
        print(f"[Supabase Sync] sync error: {exc}")

    return {"imported": imported, "linked": linked}

