import datetime
import secrets
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import func
from sqlalchemy.orm import Session
from database import get_db
import models
import schemas
import auth
from services.email_service import send_email
from services.supabase_auth_service import (
    create_supabase_auth_user,
    sync_supabase_auth_users,
    update_supabase_auth_password,
    verify_supabase_password,
)

router = APIRouter(prefix="/api", tags=["Authentication"])

CODE_MINUTES = 15
CODE_MAX_ATTEMPTS = 5
CODE_RESEND_SECONDS = 60
PURPOSE_RESET = "reset_password"
PURPOSE_VERIFY = "verify_email"

_optional_oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


def get_optional_user(
    token: Optional[str] = Depends(_optional_oauth2),
    db: Session = Depends(get_db),
) -> Optional[models.User]:
    if not token:
        return None
    try:
        return auth.get_current_user(token=token, db=db)
    except HTTPException:
        return None


def find_user(db: Session, username: str) -> Optional[models.User]:
    """Looks a user up by email (contains '@') or by register number (case-insensitive)."""
    username = username.strip()
    if "@" in username:
        return db.query(models.User).filter(func.lower(models.User.email) == username.lower()).first()
    return db.query(models.User).filter(func.upper(models.User.register_number) == username.upper()).first()


def token_response(user: models.User) -> schemas.TokenResponse:
    token = auth.create_access_token(
        data={"sub": str(user.id), "role": user.role, "pv": auth.password_fingerprint(user)}
    )
    return schemas.TokenResponse(
        access_token=token,
        user_id=user.id,
        name=user.name,
        register_number=user.register_number,
        email=user.email,
        email_verified=user.email_verified,
        must_change_password=user.must_change_password,
        role=user.role,
    )


def mask_email(email: str) -> str:
    local, _, domain = email.partition("@")
    return f"{local[:2]}{'*' * max(len(local) - 2, 1)}@{domain}"


def issue_code(
    db: Session,
    user: Optional[models.User],
    purpose: str,
    email: str,
    subject: str,
    intro: str,
) -> tuple[bool, Optional[str], Optional[str]]:
    """
    Generates a 6-digit code, saves it in Supabase's verification_codes table, and delivers it.
    Supports both existing users (user != None) and newly registering emails (user == None).
    Returns (sent, delivery_channel, dev_code_if_console).
    """
    clean_email = email.strip().lower()
    now = datetime.datetime.utcnow()

    latest_q = db.query(models.VerificationCode).filter(
        func.lower(models.VerificationCode.email) == clean_email,
        models.VerificationCode.purpose == purpose,
    )
    latest = latest_q.order_by(models.VerificationCode.created_at.desc()).first()
    if latest and (now - latest.created_at).total_seconds() < CODE_RESEND_SECONDS:
        return False, None, None

    code = f"{secrets.randbelow(1_000_000):06d}"

    # Remove prior pending codes for this email/user + purpose
    if user is not None:
        db.query(models.VerificationCode).filter(
            models.VerificationCode.user_id == user.id,
            models.VerificationCode.purpose == purpose,
        ).delete(synchronize_session=False)
    db.query(models.VerificationCode).filter(
        func.lower(models.VerificationCode.email) == clean_email,
        models.VerificationCode.purpose == purpose,
    ).delete(synchronize_session=False)

    db.add(
        models.VerificationCode(
            user_id=user.id if user else None,
            purpose=purpose,
            email=clean_email,
            code_hash=auth.get_password_hash(code),
            expires_at=now + datetime.timedelta(minutes=CODE_MINUTES),
        )
    )
    db.commit()

    greeting = f"Hi {user.name}," if user else "Hi,"
    try:
        delivery = send_email(
            clean_email,
            subject,
            f"<p>{greeting}</p><p>{intro}</p>"
            f"<h2 style='letter-spacing:6px'>{code}</h2>"
            f"<p>It expires in {CODE_MINUTES} minutes. If you didn't ask for this, you can ignore this email.</p>",
        )
    except Exception as e:
        print(f"[Email Error] {e}")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Code saved, but email delivery failed: {e}",
        )

    print(f"[Verification Code] purpose={purpose} email={clean_email} code={code} delivery={delivery}")
    dev_code = code if delivery == "dev_console" else None
    return True, delivery, dev_code


def check_code(
    db: Session,
    purpose: str,
    code: str,
    user: Optional[models.User] = None,
    email: Optional[str] = None,
) -> models.VerificationCode:
    """Validates a 6-digit code by user or email, counting failed attempts."""
    query = db.query(models.VerificationCode).filter(models.VerificationCode.purpose == purpose)
    if email:
        query = query.filter(func.lower(models.VerificationCode.email) == email.strip().lower())
    elif user is not None:
        query = query.filter(models.VerificationCode.user_id == user.id)
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email is required to verify code.")

    record = query.order_by(models.VerificationCode.created_at.desc()).first()
    if not record or record.expires_at < datetime.datetime.utcnow() or record.attempts >= CODE_MAX_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired code. Please request a new one.",
        )
    if not auth.verify_password(code.strip(), record.code_hash):
        record.attempts += 1
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Incorrect code. {max(CODE_MAX_ATTEMPTS - record.attempts, 0)} attempt(s) left.",
        )
    return record


# --- Core Auth: Register, Login, Sync, Current User ---

@router.post("/auth/register", response_model=schemas.TokenResponse)
@router.post("/auth/signup", response_model=schemas.TokenResponse, include_in_schema=False)
def register(data: schemas.UserRegister, db: Session = Depends(get_db)):
    """
    Creates a student account directly in Supabase public.users (and links/creates it in
    Supabase Auth via SUPABASE_SECRET_KEY), returning a JWT + user profile immediately.
    """
    sync_supabase_auth_users(db)

    clean_email = data.email.strip().lower()
    clean_name = data.name.strip()
    reg_no = data.register_number.strip().upper() if data.register_number and data.register_number.strip() else None

    if db.query(models.User).filter(func.lower(models.User.email) == clean_email).first():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email address already exists. Please sign in instead.",
        )

    if reg_no and db.query(models.User).filter(func.upper(models.User.register_number) == reg_no).first():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this register number already exists.",
        )

    if data.verification_code:
        record = check_code(db, PURPOSE_VERIFY, data.verification_code, email=clean_email)
        db.delete(record)

    supabase_uid = create_supabase_auth_user(
        email=clean_email,
        password=data.password,
        name=clean_name,
        register_number=reg_no,
        role="student",
    )

    user = models.User(
        supabase_uid=supabase_uid,
        name=clean_name,
        register_number=reg_no,
        email=clean_email,
        email_verified=True,
        must_change_password=False,
        password_hash=auth.get_password_hash(data.password),
        role="student",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return token_response(user)


@router.post("/auth/login", response_model=schemas.TokenResponse)
def login(login_data: schemas.UserLogin, db: Session = Depends(get_db)):
    """
    Authenticates against public.users (by register number or email). If the user was created
    directly in Supabase Auth, syncs them and verifies via Supabase Auth sign_in_with_password.
    """
    identifier = (login_data.username or "").strip()
    user = find_user(db, identifier)

    # If not found locally, pull any new users from Supabase Auth
    if not user and "@" in identifier:
        sync_supabase_auth_users(db)
        user = find_user(db, identifier)

    if user and auth.verify_password(login_data.password, user.password_hash):
        return token_response(user)

    # Fallback: check Supabase Auth password for accounts created or updated in Supabase Dashboard
    if "@" in identifier:
        supa_user = verify_supabase_password(identifier, login_data.password)
        if supa_user:
            if not user:
                sync_supabase_auth_users(db)
                user = find_user(db, identifier)
            if user:
                user.password_hash = auth.get_password_hash(login_data.password)
                user.email_verified = True
                if not user.supabase_uid:
                    user.supabase_uid = supa_user.get("id")
                db.commit()
                db.refresh(user)
                return token_response(user)

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid email/register number or password.",
    )


@router.post("/auth/sync-supabase", response_model=schemas.MessageResponse)
def trigger_supabase_sync(
    admin: models.User = Depends(auth.get_current_admin),
    db: Session = Depends(get_db),
):
    """Synchronizes users between Supabase Auth and public.users."""
    stats = sync_supabase_auth_users(db)
    return schemas.MessageResponse(
        message=f"Supabase sync complete: {stats['imported']} imported, {stats['linked']} linked."
    )


@router.get("/auth/me", response_model=schemas.UserResponse)
def get_me(current_user: models.User = Depends(auth.get_current_user)):
    """Returns the signed-in user, including first-login setup status."""
    return current_user


# --- Unified Verification Code Endpoints (supports new signups & existing users) ---

@router.post("/auth/send-verification", response_model=schemas.MessageResponse)
@router.post("/auth/send-code", response_model=schemas.MessageResponse, include_in_schema=False)
def send_verification_code(
    data: schemas.SendEmailCodeRequest,
    current_user: Optional[models.User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """
    Sends (and stores in Supabase verification_codes) a 6-digit verification code.
    Works for BOTH newly registering emails (unauthenticated) AND already-registered emails.
    """
    clean_email = data.email.strip().lower()
    target_user = current_user or find_user(db, clean_email)

    if current_user is not None:
        if current_user.email_verified and (current_user.email or "").lower() == clean_email and data.purpose == PURPOSE_VERIFY:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This is already your verified email.",
            )
        taken = (
            db.query(models.User)
            .filter(func.lower(models.User.email) == clean_email, models.User.id != current_user.id)
            .first()
        )
        if taken:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This email is already linked to another account.",
            )
    elif data.purpose == PURPOSE_RESET and not target_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No account found with that email address.",
        )

    subject = (
        "Your VoiceIQ password reset code"
        if data.purpose == PURPOSE_RESET
        else "Verify your email for VoiceIQ"
    )
    intro = (
        "Use this code to reset your VoiceIQ password:"
        if data.purpose == PURPOSE_RESET
        else "Use this code to verify your email address in VoiceIQ:"
    )

    sent, delivery, dev_code = issue_code(db, target_user, data.purpose, clean_email, subject, intro)
    if not sent:
        return schemas.MessageResponse(
            message="A code was just sent. Please wait a minute before asking again.",
            sent=False,
        )
    msg = (
        f"We sent a 6-digit code to {clean_email}."
        if delivery != "dev_console"
        else f"6-digit verification code generated for {clean_email} (saved in Supabase; email relay not configured)."
    )
    return schemas.MessageResponse(message=msg, sent=True, delivery=delivery, dev_code=dev_code)


@router.post("/auth/verify-code", response_model=schemas.MessageResponse)
def verify_email_code_public(
    data: schemas.VerifyEmailRequest,
    current_user: Optional[models.User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """
    Verifies a 6-digit code from Supabase verification_codes for either a logged-in user
    or a newly registering email.
    """
    clean_email = data.email.strip().lower() if data.email else (current_user.email if current_user else None)
    record = check_code(db, data.purpose, data.code, user=current_user, email=clean_email)

    target_user = current_user or find_user(db, record.email)
    if target_user is not None and data.purpose == PURPOSE_VERIFY:
        taken = (
            db.query(models.User)
            .filter(func.lower(models.User.email) == record.email, models.User.id != target_user.id)
            .first()
        )
        if taken:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This email is already linked to another account.",
            )
        target_user.email = record.email
        target_user.email_verified = True
        db.delete(record)
        db.commit()
    elif data.purpose == PURPOSE_VERIFY:
        # Pre-registration verification: keep record or remove cleanly and confirm validity
        db.delete(record)
        db.commit()

    return schemas.MessageResponse(message=f"Email {record.email} verified successfully.")


# --- First-login setup: verify email, then choose a password ---

@router.post("/auth/email/send-code", response_model=schemas.MessageResponse)
def send_email_code(
    data: schemas.SendEmailCodeRequest,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db),
):
    """Emails a code to the address the student wants to link (first setup or changing email)."""
    email = data.email.strip().lower()
    if current_user.email_verified and (current_user.email or "").lower() == email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This is already your email.",
        )
    taken = (
        db.query(models.User)
        .filter(func.lower(models.User.email) == email, models.User.id != current_user.id)
        .first()
    )
    if taken:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This email is already linked to another account.",
        )
    sent, delivery, dev_code = issue_code(
        db,
        current_user,
        PURPOSE_VERIFY,
        email,
        "Verify your email for VoiceIQ",
        "Use this code to verify your email address in VoiceIQ:",
    )
    if not sent:
        return schemas.MessageResponse(
            message="A code was just sent. Please wait a minute before asking again.",
            sent=False,
        )
    msg = (
        f"We sent a 6-digit code to {email}."
        if delivery != "dev_console"
        else f"6-digit verification code generated for {email} (saved in Supabase; email relay not configured)."
    )
    return schemas.MessageResponse(message=msg, sent=True, delivery=delivery, dev_code=dev_code)


@router.post("/auth/email/verify", response_model=schemas.UserResponse)
def verify_email(
    data: schemas.VerifyEmailRequest,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db),
):
    """Confirms the code and links the email to the account."""
    record = check_code(db, PURPOSE_VERIFY, data.code, user=current_user)
    taken = (
        db.query(models.User)
        .filter(func.lower(models.User.email) == record.email, models.User.id != current_user.id)
        .first()
    )
    if taken:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This email is already linked to another account.",
        )
    current_user.email = record.email
    current_user.email_verified = True
    db.delete(record)
    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/auth/set-password", response_model=schemas.TokenResponse)
def set_password(
    data: schemas.SetPasswordRequest,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db),
):
    """First-login only: replaces the default password. Returns a new token (old ones stop working)."""
    if not current_user.must_change_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Use 'Forgot password' to change your password.",
        )
    if not current_user.email_verified:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please verify your email first.",
        )
    if auth.verify_password(data.new_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Choose a password different from your default one.",
        )
    current_user.password_hash = auth.get_password_hash(data.new_password)
    current_user.must_change_password = False
    if current_user.supabase_uid:
        update_supabase_auth_password(current_user.supabase_uid, data.new_password)
    db.commit()
    db.refresh(current_user)
    return token_response(current_user)


# --- Forgot / change password by email code ---

@router.post("/auth/forgot-password", response_model=schemas.MessageResponse)
def forgot_password(data: schemas.ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Emails a reset code to the account's verified email."""
    user = find_user(db, data.username)
    if not user and "@" in data.username:
        sync_supabase_auth_users(db)
        user = find_user(db, data.username)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No account found with that register number or email.",
        )
    if not user.email or not user.email_verified:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This account has no verified email yet. Please ask your staff to reset your password.",
        )
    sent, delivery, dev_code = issue_code(
        db,
        user,
        PURPOSE_RESET,
        user.email,
        "Your VoiceIQ password reset code",
        "Use this code to reset your VoiceIQ password:",
    )
    if not sent:
        return schemas.MessageResponse(
            message="A code was just sent. Please wait a minute before asking again.",
            sent=False,
        )
    msg = (
        f"We sent a 6-digit code to {mask_email(user.email)}. It expires in {CODE_MINUTES} minutes."
        if delivery != "dev_console"
        else f"6-digit reset code generated for {mask_email(user.email)} (saved in Supabase; email relay not configured)."
    )
    return schemas.MessageResponse(message=msg, sent=True, delivery=delivery, dev_code=dev_code)


@router.post("/auth/reset-password", response_model=schemas.MessageResponse)
def reset_password(data: schemas.ResetPasswordRequest, db: Session = Depends(get_db)):
    """Verifies the emailed code and sets a new password."""
    user = find_user(db, data.username)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired code. Please request a new one.",
        )
    record = check_code(db, PURPOSE_RESET, data.code, user=user)
    user.password_hash = auth.get_password_hash(data.new_password)
    user.must_change_password = False
    if user.supabase_uid:
        update_supabase_auth_password(user.supabase_uid, data.new_password)
    db.delete(record)
    db.commit()
    return schemas.MessageResponse(message="Password updated. You can now sign in with your new password.")
