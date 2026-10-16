"""Auth routes: register, login, refresh, logout (spec §9, M2 §6, M5 §4.5).

M5 in-memory access + httpOnly refresh cookie: the access token is returned in the response body (held in
memory by the client) and the refresh token is an httpOnly, SameSite=Lax
cookie (Secure flag from settings). ``POST /auth/refresh`` rotates the refresh
token (new cookie, old invalidated); refresh tokens are stored hashed.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from voice_toolbox.config import settings
from voice_toolbox.db.base import get_db
from voice_toolbox.db.models import RefreshToken, User
from voice_toolbox.security.auth import (
    create_access_token,
    create_refresh_token,
    hash_password,
    hash_refresh_token,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])


class RegisterRequest(BaseModel):
    email: EmailStr
    # M5 ticket §3.7: min 12 chars (matches the M3 "min 8" → M5 bump decision).
    password: str = Field(min_length=12)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


def _now_utc_naive() -> datetime:
    """Naive-UTC now, matching the DB's naive-UTC timestamp convention."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _set_refresh_cookie(response: Response, token: str) -> None:
    """Set the httpOnly refresh cookie (M5 ticket §4.5)."""
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=token,
        max_age=settings.refresh_token_expire_days * 24 * 60 * 60,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path="/",
    )


def _issue_tokens(user: User, db: Session, response: Response) -> TokenResponse:
    """Create an access token + a new refresh token (stored hashed, set as cookie)."""
    refresh_token = create_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_refresh_token(refresh_token),
            expires_at=_now_utc_naive()
            + timedelta(days=settings.refresh_token_expire_days),
        )
    )
    db.commit()
    _set_refresh_cookie(response, refresh_token)
    return TokenResponse(access_token=create_access_token(user.id))


def _check_origin(request: Request) -> None:
    """CSRF defense-in-depth: reject cross-origin refresh calls (M5 §4.5).

    SameSite=Lax is the primary defense; this rejects requests whose Origin
    isn't in the allowlist (dev defaults cover the Vite proxy). Requests
    without an Origin header (curl, tests) are allowed.
    """
    origin = request.headers.get("origin")
    if origin is None:
        return
    allowed = {origin.strip() for origin in settings.allowed_origins.split(",") if origin.strip()}
    if origin not in allowed:
        raise HTTPException(status_code=403, detail="Cross-origin request rejected")


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(
    request: RegisterRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse:
    existing = db.query(User).filter(User.email == request.email).first()
    if existing is not None:
        raise HTTPException(status_code=409, detail="Email already registered")
    user = User(email=request.email, password_hash=hash_password(request.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    return _issue_tokens(user, db, response)


@router.post("/login", response_model=TokenResponse)
def login(
    request: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse:
    user = db.query(User).filter(User.email == request.email).first()
    if user is None or not verify_password(request.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    return _issue_tokens(user, db, response)


@router.post("/refresh", response_model=TokenResponse)
def refresh(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse:
    """Exchange the refresh cookie for a new access token; rotate the refresh token.

    Rotation (M5 ticket §4.5): the presented token is invalidated and a new one
    is issued, so a stolen refresh token is caught on reuse.
    """
    _check_origin(request)
    token = request.cookies.get(settings.refresh_cookie_name)
    if token is None:
        raise HTTPException(status_code=401, detail="Missing refresh token")
    stored = (
        db.query(RefreshToken)
        .filter(RefreshToken.token_hash == hash_refresh_token(token))
        .first()
    )
    if stored is None or stored.expires_at < _now_utc_naive():
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token")
    user = db.get(User, stored.user_id)
    if user is None:
        raise HTTPException(status_code=401, detail="User not found")
    # Rotate: invalidate the old token, then issue a new pair.
    db.delete(stored)
    db.commit()
    return _issue_tokens(user, db, response)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> None:
    """Clear the refresh cookie and invalidate the stored token (M5 §4.5)."""
    token = request.cookies.get(settings.refresh_cookie_name)
    if token is not None:
        stored = (
            db.query(RefreshToken)
            .filter(RefreshToken.token_hash == hash_refresh_token(token))
            .first()
        )
        if stored is not None:
            db.delete(stored)
            db.commit()
    response.delete_cookie(settings.refresh_cookie_name, path="/")