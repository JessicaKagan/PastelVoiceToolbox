"""Unit tests for the goal layer: shapes and composition (M2 ticket §7)."""

from __future__ import annotations

import pytest

from voice_toolbox.db.models import Goal, GoalComponent
from voice_toolbox.goals.composition import all_required, any_component, weighted_sum
from voice_toolbox.goals.progress import compute_progress
from voice_toolbox.goals.shapes import directional, trend, zone
from voice_toolbox.goals.types import get_goal_type
from voice_toolbox.models import FeatureVector


def _vector(features: dict) -> FeatureVector:
    return FeatureVector(
        stimulus_id="s",
        features=features,
        extractor_version="test",
        params={},
    )


class TestDirectional:
    """Directional shape: score 1.0 inside range, linear decay outside."""

    config = {"target_f0_range": [180, 220], "decay_hz": 50.0}

    def test_inside_range_scores_one(self):
        assert directional("f0", self.config, [_vector({"f0": 200.0})]) == 1.0

    def test_at_edge_scores_one(self):
        assert directional("f0", self.config, [_vector({"f0": 180.0})]) == 1.0

    def test_linear_decay(self):
        # 25 Hz past the edge (245) → 1 - 25/50 = 0.5
        assert directional("f0", self.config, [_vector({"f0": 245.0})]) == pytest.approx(0.5)

    def test_beyond_decay_scores_zero(self):
        assert directional("f0", self.config, [_vector({"f0": 300.0})]) == 0.0

    def test_missing_feature_scores_zero(self):
        # A goal component whose feature the session's stimuli don't produce
        # must degrade to 0.0, not fail the session (M3 e2e fix).
        assert directional("f0", self.config, [_vector({})]) == 0.0

    def test_low_range_scores_symmetrically(self):
        # Lower-pitch goal (issue #48): the directional shape is symmetric, so
        # a low target range scores the same way as a high one.
        config = {"target_f0_range": [100, 140], "decay_hz": 50.0}
        assert directional("f0", config, [_vector({"f0": 120.0})]) == 1.0
        # 25 Hz past the upper edge (165) → 1 - 25/50 = 0.5
        assert directional("f0", config, [_vector({"f0": 165.0})]) == pytest.approx(0.5)
        assert directional("f0", config, [_vector({"f0": 200.0})]) == 0.0
        assert directional("f0", config, [_vector({})]) == 0.0


class TestGoalTypeConfigSchema:
    """f0_target config schema advertises the direction field (issue #48)."""

    def test_f0_target_direction_field(self):
        schema = get_goal_type("f0_target").config_schema
        direction = schema["properties"]["direction"]
        assert direction["enum"] == ["raise", "lower"]
        assert direction["default"] == "raise"
        # direction is optional metadata; the range stays required.
        assert schema["required"] == ["target_f0_range"]


class TestTrend:
    """Trend shape: magnitude of change from baseline, normalized."""

    config = {"full_progress_delta": 50.0}

    def test_without_baseline_scores_zero(self):
        assert trend("f1", self.config, [_vector({"f1": 700.0})], None) == 0.0

    def test_full_delta_scores_one(self):
        current = [_vector({"f1": 750.0})]
        baseline = [_vector({"f1": 700.0})]
        assert trend("f1", self.config, current, baseline) == 1.0

    def test_half_delta_scores_half(self):
        current = [_vector({"f1": 725.0})]
        baseline = [_vector({"f1": 700.0})]
        assert trend("f1", self.config, current, baseline) == pytest.approx(0.5)

    def test_missing_feature_scores_zero(self):
        current = [_vector({})]
        baseline = [_vector({"f1": 700.0})]
        assert trend("f1", self.config, current, baseline) == 0.0

    def test_wrong_direction_scores_zero(self):
        # Default direction is "brighter" (feature up); a decrease scores 0.
        current = [_vector({"f1": 650.0})]
        baseline = [_vector({"f1": 700.0})]
        assert trend("f1", self.config, current, baseline) == 0.0

    def test_darker_direction_scores_decreases(self):
        config = {"full_progress_delta": 50.0, "direction": "darker"}
        current = [_vector({"f1": 650.0})]
        baseline = [_vector({"f1": 700.0})]
        assert trend("f1", config, current, baseline) == 1.0

    def test_darker_wrong_direction_scores_zero(self):
        config = {"full_progress_delta": 50.0, "direction": "darker"}
        current = [_vector({"f1": 750.0})]
        baseline = [_vector({"f1": 700.0})]
        assert trend("f1", config, current, baseline) == 0.0


class TestZone:
    """Zone shape: proximity to a perceptual middle (capability, no v1 type)."""

    config = {"target_zone": [180, 220], "decay_hz": 50.0}

    def test_inside_scores_one(self):
        assert zone("f0", self.config, [_vector({"f0": 200.0})]) == 1.0

    def test_outside_decays(self):
        assert zone("f0", self.config, [_vector({"f0": 245.0})]) == pytest.approx(0.5)

    def test_missing_feature_scores_zero(self):
        assert zone("f0", self.config, [_vector({})]) == 0.0

    def test_resonance_zone(self):
        # The androgyny goal (issue #9) zones F2 against a perceptual middle.
        config = {"target_zone": [1100, 1500], "decay_hz": 50.0}
        assert zone("f2_a", config, [_vector({"f2_a": 1300.0})]) == 1.0
        assert zone("f2_a", config, [_vector({"f2_a": 1525.0})]) == pytest.approx(0.5)

    def test_variability_zone(self):
        # Androgyny also zones pitch variability (F0 SD over the sentence).
        config = {"target_zone": [20, 40], "decay_hz": 10.0}
        assert zone("f0_sd_speech", config, [_vector({"f0_sd_speech": 30.0})]) == 1.0
        # 5 past the upper edge (45) → 1 - 5/10 = 0.5
        assert zone("f0_sd_speech", config, [_vector({"f0_sd_speech": 45.0})]) == pytest.approx(0.5)


class TestZoneTarget:
    """zone_target goal type (issue #9): config-driven zone scoring."""

    def test_registry_advertises_zone_shape(self):
        assert get_goal_type("zone_target").progress_shape == "zone"

    def test_config_schema(self):
        schema = get_goal_type("zone_target").config_schema
        assert schema["properties"]["feature_id"]["enum"] == [
            "f0_mean_sustained",
            "f2_a",
            "f0_sd_speech",
        ]
        assert schema["properties"]["decay_hz"]["default"] == 50.0
        assert schema["required"] == ["feature_id", "target_zone"]

    def test_scores_feature_from_config(self):
        progress_function = get_goal_type("zone_target").progress_function
        config = {"feature_id": "f2_a", "target_zone": [1100, 1500]}
        assert progress_function(config, [_vector({"f2_a": 1300.0})], None) == 1.0

    def test_outside_decays(self):
        progress_function = get_goal_type("zone_target").progress_function
        config = {"feature_id": "f0_sd_speech", "target_zone": [20, 40], "decay_hz": 10.0}
        # 5 past the upper edge (45) → 1 - 5/10 = 0.5
        assert progress_function(config, [_vector({"f0_sd_speech": 45.0})], None) == pytest.approx(0.5)

    def test_missing_feature_scores_zero(self):
        progress_function = get_goal_type("zone_target").progress_function
        config = {"feature_id": "f0_sd_speech", "target_zone": [20, 40]}
        assert progress_function(config, [_vector({})], None) == 0.0


class TestComposition:
    """Composition strategies: weighted_sum, all_required, any."""

    def test_weighted_sum(self):
        assert weighted_sum([0.8, 0.5], [0.6, 0.4]) == pytest.approx(0.68)

    def test_weighted_sum_single_component(self):
        assert weighted_sum([0.7], [1.0]) == pytest.approx(0.7)

    def test_all_required_takes_min(self):
        assert all_required([0.8, 0.5], [0.6, 0.4]) == pytest.approx(0.5)

    def test_any_takes_max(self):
        assert any_component([0.8, 0.5], [0.6, 0.4]) == pytest.approx(0.8)


class TestComputeProgressZoneGoal:
    """Androgyny goal (issue #9): all_required over three zone components."""

    @staticmethod
    def _androgyny_goal() -> Goal:
        return Goal(
            name="Androgynous voice",
            composition={"strategy": "all_required"},
            components=[
                GoalComponent(
                    goal_type="zone_target",
                    config={"feature_id": "f0_mean_sustained", "target_zone": [150, 190]},
                    weight=1,
                ),
                GoalComponent(
                    goal_type="zone_target",
                    config={"feature_id": "f2_a", "target_zone": [1100, 1500]},
                    weight=1,
                ),
                GoalComponent(
                    goal_type="zone_target",
                    config={"feature_id": "f0_sd_speech", "target_zone": [20, 40]},
                    weight=1,
                ),
            ],
        )

    def test_overall_is_min_of_component_scores(self):
        vector = _vector(
            {"f0_mean_sustained": 170.0, "f2_a": 1300.0, "f0_sd_speech": 45.0}
        )
        result = compute_progress(self._androgyny_goal(), [vector])
        # f0 and f2 inside their zones → 1.0; variability 45 vs zone [20, 40]
        # (decay 50) → 1 - 5/50 = 0.9; all_required takes the min → 0.9.
        assert result["overall"] == pytest.approx(0.9)

    def test_missing_component_feature_scores_zero_overall(self):
        # A vector without f2_a: the resonance component scores 0.0, and
        # all_required means the whole androgyny goal reads 0.0.
        vector = _vector({"f0_mean_sustained": 170.0, "f0_sd_speech": 30.0})
        result = compute_progress(self._androgyny_goal(), [vector])
        assert result["overall"] == 0.0