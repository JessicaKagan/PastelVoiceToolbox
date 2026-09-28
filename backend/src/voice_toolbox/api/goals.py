"""Goal routes: CRUD for goals and components, re-baseline (spec §7.1).

Every route scopes queries to the current user (ownership, M2 ticket §8).
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from voice_toolbox.api.deps import get_current_user
from voice_toolbox.db.base import get_db
from voice_toolbox.db.models import Goal, GoalComponent, User
from voice_toolbox.goals.types import get_goal_type

router = APIRouter(prefix="/goals", tags=["goals"])


class ComponentInput(BaseModel):
    goal_type: str
    config: dict = Field(default_factory=dict)
    weight: float = 1.0


class CreateGoalRequest(BaseModel):
    name: str
    composition: dict = Field(default_factory=lambda: {"strategy": "weighted_sum"})
    components: list[ComponentInput] = Field(default_factory=list)


class ComponentOut(BaseModel):
    id: int
    goal_type: str
    config: dict
    weight: float

    model_config = {"from_attributes": True}


class GoalOut(BaseModel):
    id: int
    name: str
    composition: dict
    status: str
    baseline_session_id: int | None
    components: list[ComponentOut]

    model_config = {"from_attributes": True}


def _get_owned_goal(goal_id: int, current_user: User, db: Session) -> Goal:
    goal = (
        db.query(Goal)
        .filter(Goal.id == goal_id, Goal.user_id == current_user.id)
        .first()
    )
    if goal is None:
        raise HTTPException(status_code=404, detail="Goal not found")
    return goal


def _validate_component(component: ComponentInput) -> None:
    """Reject unknown goal types before touching the DB."""
    try:
        get_goal_type(component.goal_type)
    except KeyError:
        raise HTTPException(
            status_code=400, detail=f"Unknown goal type: {component.goal_type!r}"
        ) from None


@router.get("", response_model=list[GoalOut])
def list_goals(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[Goal]:
    return (
        db.query(Goal)
        .filter(Goal.user_id == current_user.id)
        .order_by(Goal.created_at)
        .all()
    )


@router.post("", response_model=GoalOut, status_code=status.HTTP_201_CREATED)
def create_goal(
    request: CreateGoalRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Goal:
    for component in request.components:
        _validate_component(component)
    goal = Goal(
        user_id=current_user.id,
        name=request.name,
        composition=request.composition,
    )
    db.add(goal)
    db.flush()  # assign goal.id for the components
    for component in request.components:
        db.add(
            GoalComponent(
                goal_id=goal.id,
                goal_type=component.goal_type,
                config=component.config,
                weight=component.weight,
            )
        )
    db.commit()
    db.refresh(goal)
    return goal


@router.get("/{goal_id}", response_model=GoalOut)
def get_goal(
    goal_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Goal:
    return _get_owned_goal(goal_id, current_user, db)


@router.post(
    "/{goal_id}/components",
    response_model=ComponentOut,
    status_code=status.HTTP_201_CREATED,
)
def add_component(
    goal_id: int,
    component: ComponentInput,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GoalComponent:
    goal = _get_owned_goal(goal_id, current_user, db)
    _validate_component(component)
    new_component = GoalComponent(
        goal_id=goal.id,
        goal_type=component.goal_type,
        config=component.config,
        weight=component.weight,
    )
    db.add(new_component)
    db.commit()
    db.refresh(new_component)
    return new_component


@router.patch("/{goal_id}/components/{component_id}", response_model=ComponentOut)
def update_component(
    goal_id: int,
    component_id: int,
    updates: ComponentInput,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GoalComponent:
    goal = _get_owned_goal(goal_id, current_user, db)
    component = (
        db.query(GoalComponent)
        .filter(GoalComponent.id == component_id, GoalComponent.goal_id == goal.id)
        .first()
    )
    if component is None:
        raise HTTPException(status_code=404, detail="Component not found")
    _validate_component(updates)
    component.goal_type = updates.goal_type
    component.config = updates.config
    component.weight = updates.weight
    db.commit()
    db.refresh(component)
    return component


@router.delete(
    "/{goal_id}/components/{component_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_component(
    goal_id: int,
    component_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    goal = _get_owned_goal(goal_id, current_user, db)
    component = (
        db.query(GoalComponent)
        .filter(GoalComponent.id == component_id, GoalComponent.goal_id == goal.id)
        .first()
    )
    if component is None:
        raise HTTPException(status_code=404, detail="Component not found")
    db.delete(component)
    db.commit()


@router.post("/{goal_id}/baseline", response_model=GoalOut)
def re_baseline(
    goal_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Goal:
    """Re-baseline to the user's most recent analyzed session (spec §6.3)."""
    goal = _get_owned_goal(goal_id, current_user, db)
    from voice_toolbox.db.models import Session as VoiceSession

    session = (
        db.query(VoiceSession)
        .filter(
            VoiceSession.user_id == current_user.id,
            VoiceSession.status == "analyzed",
        )
        .order_by(VoiceSession.created_at.desc())
        .first()
    )
    if session is None:
        raise HTTPException(
            status_code=400, detail="No analyzed session to baseline on"
        )
    goal.baseline_session_id = session.id
    db.commit()
    db.refresh(goal)
    return goal