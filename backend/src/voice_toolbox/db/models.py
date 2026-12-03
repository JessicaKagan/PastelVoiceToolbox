"""ORM models matching spec §8.3.

JSONB columns hold goal configs and feature vectors so new goal types and
features are data, not schema (spec §4.1).
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from voice_toolbox.db.base import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String)
    # Nullable consent timestamp (M3 §12): v1 uses a single static consent text,
    # so a timestamp on the users row is sufficient. A versioned consent table
    # is the M5 upgrade when the consent text changes.
    consent_accepted_at: Mapped[datetime | None] = mapped_column(
        DateTime, nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    # Cascade so DELETE /users/me removes everything (M5 ticket §4.3).
    goals: Mapped[list["Goal"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    sessions: Mapped[list["Session"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    consents: Mapped[list["UserConsent"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    refresh_tokens: Mapped[list["RefreshToken"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )

    @property
    def consent_version(self) -> int | None:
        """Highest consent version the user has accepted (M5 ticket §4.4)."""
        return max(
            (consent.consent_version for consent in self.consents), default=None
        )


class Goal(Base):
    __tablename__ = "goals"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String)
    composition: Mapped[dict] = mapped_column(JSONB)  # {"strategy": "weighted_sum"}
    baseline_session_id: Mapped[int | None] = mapped_column(
        ForeignKey("sessions.id"), nullable=True
    )
    status: Mapped[str] = mapped_column(String, default="active")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    user: Mapped[User] = relationship(back_populates="goals")
    components: Mapped[list["GoalComponent"]] = relationship(
        back_populates="goal", cascade="all, delete-orphan"
    )


class GoalComponent(Base):
    __tablename__ = "goal_components"

    id: Mapped[int] = mapped_column(primary_key=True)
    goal_id: Mapped[int] = mapped_column(ForeignKey("goals.id"), index=True)
    # Goal-type name from the registry (goals/types.py): f0_target,
    # resonance_trend, zone_target. The registry's required_features is the
    # goal–stimulus coupling contract (issue #73).
    goal_type: Mapped[str] = mapped_column(String)
    config: Mapped[dict] = mapped_column(JSONB)  # e.g. {"target_f0_range": [180, 220]}
    weight: Mapped[float] = mapped_column(Float, default=1.0)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    goal: Mapped[Goal] = relationship(back_populates="components")


class GoalType(Base):
    __tablename__ = "goal_types"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String, unique=True)
    progress_shape: Mapped[str] = mapped_column(String)  # directional | trend | zone
    required_features: Mapped[list] = mapped_column(JSONB)
    config_schema: Mapped[dict] = mapped_column(JSONB)


class Stimulus(Base):
    __tablename__ = "stimuli"

    id: Mapped[int] = mapped_column(primary_key=True)
    version: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String)  # vowel | sentence | passage
    # The instruction shown to the user (e.g. "Sustain /a/", "Read the
    # following sentence."). The content to read lives in `text` (NULL for
    # vowels, where the instruction *is* the content).
    prompt_text: Mapped[str] = mapped_column(String)
    # Content to read for sentence/passage stimuli; NULL for vowels. One row
    # per (instruction, text) — multiple rows can share kind + prompt_text.
    text: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class Session(Base):
    __tablename__ = "sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    # Per-user session number, assigned at creation (the user's session count
    # + 1). The global auto-increment `id` is meaningless to a user ("Session
    # #47" on a new account), so the UI displays this instead. Stored (not
    # computed on read) so numbers stay stable even if sessions are later
    # soft-deleted (M5).
    user_session_number: Mapped[int] = mapped_column(Integer)
    stimulus_set_version: Mapped[int] = mapped_column(Integer)
    # Raw-audio opt-in (M5 ticket §4.2): when False, the worker deletes the
    # stored FLACs once the session reaches a terminal state (features remain).
    raw_audio_opt_in: Mapped[bool] = mapped_column(Boolean, default=False)
    self_rating: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    status: Mapped[str] = mapped_column(String, default="pending")  # pending|analyzing|analyzed|failed
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    user: Mapped[User] = relationship(back_populates="sessions")
    recordings: Mapped[list["Recording"]] = relationship(
        back_populates="session", cascade="all, delete-orphan"
    )


class Recording(Base):
    __tablename__ = "recordings"

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("sessions.id"), index=True)
    stimulus_id: Mapped[int] = mapped_column(ForeignKey("stimuli.id"))
    audio_ref: Mapped[str] = mapped_column(String)  # opaque ref into StorageBackend
    quality_flags: Mapped[dict] = mapped_column(JSONB, default=dict)
    # Soft-delete marker (M5 ticket §4.3): set on delete, cleared on undelete
    # within the grace period, then the row + audio are purged.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    session: Mapped[Session] = relationship(back_populates="recordings")
    stimulus: Mapped[Stimulus] = relationship()
    feature_vector: Mapped["FeatureVector | None"] = relationship(
        back_populates="recording", uselist=False, cascade="all, delete-orphan"
    )


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    # SHA-256 of the opaque refresh token; the raw token is never stored.
    token_hash: Mapped[str] = mapped_column(String, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    user: Mapped[User] = relationship(back_populates="refresh_tokens")


class UserConsent(Base):
    __tablename__ = "user_consents"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    consent_version: Mapped[int] = mapped_column(Integer)
    accepted_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    user: Mapped[User] = relationship(back_populates="consents")


class FeatureVector(Base):
    __tablename__ = "feature_vectors"

    id: Mapped[int] = mapped_column(primary_key=True)
    recording_id: Mapped[int] = mapped_column(
        ForeignKey("recordings.id"), unique=True, index=True
    )
    features: Mapped[dict] = mapped_column(JSONB)  # {feature_id: value}
    extractor_version: Mapped[str] = mapped_column(String)
    params: Mapped[dict] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    recording: Mapped[Recording] = relationship(back_populates="feature_vector")