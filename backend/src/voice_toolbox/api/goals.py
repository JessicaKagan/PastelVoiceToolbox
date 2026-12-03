"""Goal routes: CRUD for goals and components, re-baseline (spec §7.1).

Every route scopes queries to the current user (ownership, M2 ticket §8).

For multiple stimuli support (issue #66), each component response carries 
its *effective* required features (issue #73): the features the component 
actually needs to score, resolved from the goal-type registry 
(and ``config["feature_id"]`` for the config-driven ``zone_target``
type). The frontend compares these against each stimulus's produced
features to compute which stimuli a user may use in a session.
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
    # Effective required features (issue #73): what this component needs to
    # score. Resolved from the goal-type registry; for zone_target this is
    # [config["feature_id"]] (the scored feature), not the descriptive union.
    required_features: list[str]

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


def _effective_required_features(component: GoalComponent) -> list[str]:
    """The features this component actually needs to score (issue #73).

    Most goal types score their ``GoalType.required_features``. ``zone_target``
    (issue #9) is config-driven: the scored feature is ``config["feature_id"]``,
    and its ``required_features`` is descriptive metadata (the union of v1 zone
    features), so the effective list is that single feature. Falls back to the
    type's required_features if the config lacks a feature_id.
    """
    goal_type = get_goal_type(component.goal_type)
    if component.goal_type == "zone_target":
        feature_id = component.config.get("feature_id")
        if feature_id is not None:
            return [feature_id]
    return goal_type.required_features


def _component_out(component: GoalComponent) -> ComponentOut:
    """Build a ComponentOut, resolving the effective required features."""
    return ComponentOut(
        id=component.id,
        goal_type=component.goal_type,
        config=component.config,
        weight=component.weight,
        required_features=_effective_required_features(component),
    )


def _goal_out(goal: Goal) -> GoalOut:
    """Build a GoalOut with its components' effective required features."""
    return GoalOut(
        id=goal.id,
        name=goal.name,
        composition=goal.composition,
        status=goal.status,
        baseline_session_id=goal.baseline_session_id,
        components=[_component_out(component) for component in goal.components],
    )


@router.get("", response_model=list[GoalOut])
def list_goals(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[GoalOut]:
    goals = (
        db.query(Goal)
        .filter(Goal.user_id == current_user.id)
        .order_by(Goal.created_at)
        .all()
    )
    return [_goal_out(goal) for goal in goals]


@router.post("", response_model=GoalOut, status_code=status.HTTP_201_CREATED)
def create_goal(
    request: CreateGoalRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GoalOut:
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
    return _goal_out(goal)


@router.get("/{goal_id}", response_model=GoalOut)
def get_goal(
    goal_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GoalOut:
    return _goal_out(_get_owned_goal(goal_id, current_user, db))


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
) -> ComponentOut:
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
    return _component_out(new_component)


@router.patch("/{goal_id}/components/{component_id}", response_model=ComponentOut)
def update_component(
    goal_id: int,
    component_id: int,
    updates: ComponentInput,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ComponentOut:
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
    return _component_out(component)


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
) -> GoalOut:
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
    return _goal_out(goal)