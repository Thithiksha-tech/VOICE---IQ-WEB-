import os
import datetime
import time
from typing import Optional
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session
from database import get_db
import models

# 15s read-through auth cache avoids repeating remote SSL SELECT queries across rapid UI clicks
_USER_CACHE: dict[int, tuple[float, object, str]] = {}
_USER_CACHE_TTL_SEC = 15.0

# Security Settings (supports JWT_SECRET from backend/.env or legacy SECRET_KEY)
SECRET_KEY = (
    os.getenv("JWT_SECRET")
    or os.getenv("SECRET_KEY")
    or "voiceiq_mca_project_super_secret_jwt_key_2026_change_in_production"
)
ALGORITHM = os.getenv("ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifies a plain password against its hashed representation."""
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password: str) -> str:
    """Generates a secure salted bcrypt hash for a password."""
    return pwd_context.hash(password)

def password_fingerprint(user: models.User) -> str:
    """Changes whenever the password changes (each bcrypt hash has a fresh salt)."""
    return user.password_hash[-12:]

def create_access_token(data: dict, expires_delta: Optional[datetime.timedelta] = None) -> str:
    """Encodes a signed JWT with expiration timestamp."""
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.datetime.utcnow() + expires_delta
    else:
        expire = datetime.datetime.utcnow() + datetime.timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> models.User:
    """Validates JWT token and fetches the authenticated user."""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials or session expired",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: int = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    uid = int(user_id)
    now = time.monotonic()
    pv = payload.get("pv")
    cached = _USER_CACHE.get(uid)
    if cached and (now - cached[0]) < _USER_CACHE_TTL_SEC:
        cached_user, cached_pv = cached[1], cached[2]
        if pv is None or pv == cached_pv:
            return cached_user  # type: ignore[return-value]

    user = db.query(models.User).filter(models.User.id == uid).first()
    if user is None:
        raise credentials_exception
    # Sign-ins made before a password change or admin reset stop working
    current_pv = password_fingerprint(user)
    if pv is not None and pv != current_pv:
        _USER_CACHE.pop(uid, None)
        raise credentials_exception
    db.expunge(user)
    _USER_CACHE[uid] = (now, user, current_pv)
    return user

def get_current_admin(current_user: models.User = Depends(get_current_user)) -> models.User:
    """Enforces administrator role authorization on protected endpoints."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Administrator authorization required"
        )
    return current_user
