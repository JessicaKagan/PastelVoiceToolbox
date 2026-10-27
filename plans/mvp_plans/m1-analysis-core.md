# M1 Ticket — Analysis Core (Parselmouth Extraction Pipeline)

**Status:** Draft
**Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §4.3 (Feature Catalog), §5 (Acoustic Analysis Protocol), §5.4 (Parselmouth API mapping)
**Milestone:** M1 of 6 (vertical slice complete at M4)

---

## 1. Summary

Build the **measurement layer**: the goal-agnostic acoustic feature extraction pipeline. This is the foundation of the entire app — every downstream component (API, goals, dashboard) consumes `FeatureVector`s produced here. M1 delivers a Python package that takes audio recordings, validates their quality, extracts the v1 feature set via Parselmouth, aggregates multiple trials, and emits feature vectors with full provenance.

**No UI, no API, no database, no goal layer** in this milestone.

---

## 2. Scope

### 2.1 In scope

- Feature Catalog registry (feature_id → extractor, with `source` field)
- Quality check module (sample rate, clipping, SNR, voiced frames)
- Per-stimulus extraction (pitch, formants, intensity, HNR, spectral centroid, jitter/shimmer)
- Trial aggregation (median across trials)
- `FeatureVector` output with provenance (extractor version + params)
- Unit tests on synthetic audio with known values

### 2.2 Out of scope (later milestones)

- API endpoints (M2)
- PostgreSQL schema / persistence (M2)
- Goal layer / progress computation (M2+)
- Audio upload / storage (M2)
- Frontend (M3–M4)
- Real-time analysis (future)
- Reading-passage protocol (future)

---

## 3. Package structure

Monorepo layout (backend lives under `backend/`; frontend and infra arrive in later milestones):

```
voice-toolbox/
├── README.md                # master README (root) — see §9
├── backend/
│   ├── README.md            # component README: install, run tests, use the pipeline API
│   ├── pyproject.toml
│   ├── src/
│   │   └── voice_toolbox/
│   │       ├── __init__.py
│   │       ├── models.py            # FeatureVector, QualityReport, Stimulus dataclasses
│   │       ├── stimuli.py           # versioned stimulus set definitions
│   │       ├── quality/
│   │       │   ├── __init__.py
│   │       │   └── checks.py        # quality check functions
│   │       ├── features/
│   │       │   ├── __init__.py
│   │       │   ├── catalog.py       # FeatureCatalog registry
│   │       │   ├── pitch.py         # F0 extractors
│   │       │   ├── formants.py      # F1–F3 extractors
│   │       │   ├── intensity.py     # intensity extractors
│   │       │   ├── harmonicity.py   # HNR extractors
│   │       │   ├── spectral.py      # spectral centroid
│   │       │   └── perturbation.py  # jitter/shimmer via praat.call bridge
│   │       └── pipeline.py          # orchestration: load → check → extract → aggregate
│   └── tests/
│       ├── conftest.py              # synthetic audio fixtures
│       ├── test_quality.py
│       ├── test_pitch.py
│       ├── test_formants.py
│       ├── test_intensity.py
│       ├── test_harmonicity.py
│       ├── test_spectral.py
│       ├── test_perturbation.py
│       └── test_pipeline.py
└── plans/                   # spec + milestone tickets
    ├── voice-toolbox-spec.md
    └── m1-analysis-core.md
```

**Dependencies:** Python 3.11+, `parselmouth` 0.4.x, `numpy`. Dev: `pytest`.

---

## 4. Key interfaces

### 4.1 Models (`models.py`)

```python
class CheckResult(Enum):
    PASS = "pass"
    FLAG = "flag"      # analyzable, but results carry a reliability caveat
    REJECT = "reject"  # not analyzable; pipeline stops

@dataclass
class QualityReport:
    passed: bool                 # False if any check REJECTs
    checks: dict[str, CheckResult]
    details: dict[str, str]      # check_name -> human-readable message
    flags: list[str]             # human-readable caveats for FLAG results

@dataclass
class FeatureVector:
    stimulus_id: str
    features: dict[str, float]   # feature_id -> value
    extractor_version: str       # semver, e.g. "0.1.0"
    params: dict[str, Any]       # extractor parameters used
    quality: QualityReport
```

### 4.2 Stimulus definitions (`stimuli.py`)

```python
@dataclass
class Stimulus:
    id: str
    kind: Literal["vowel", "sentence"]
    prompt: str
    version: int
    features: list[str]          # feature_ids to extract for this stimulus
```

**Stimulus set v1** (versioned, immutable — see spec §5.1):

| Stimulus ID | Kind | Prompt | Features |
|---|---|---|---|
| `a_v1` | vowel | "Sustain /a/" | `f0_mean_sustained`, `f1_a`, `f2_a`, `f3_a`, `hnr_a`, `jitter_a`, `shimmer_a`, `spectral_centroid` |
| `i_v1` | vowel | "Sustain /i/" | `f1_i`, `f2_i`, `f3_i` |
| `sentence_v1` | sentence | *TBD (see §8)* | `f0_mean_speech`, `f0_sd_speech`, `intensity_mean` |

### 4.3 Feature Catalog (`features/catalog.py`)

```python
@dataclass
class FeatureSpec:
    feature_id: str
    description: str
    source: Literal["direct", "praat_call"]
    extractor: Callable[[Sound, dict], float]   # (sound, params) -> value

class FeatureCatalog:
    """Registry of all extractable features. Goals reference features;
    they never compute them (spec §4.1)."""
    def register(self, spec: FeatureSpec) -> None: ...
    def get(self, feature_id: str) -> FeatureSpec: ...
    def features_for_stimulus(self, stimulus: Stimulus) -> list[FeatureSpec]: ...
```

**Registration pattern:** each feature module registers its `FeatureSpec`s at import time (decorator or explicit `register()` call in a central `catalog.py`). The catalog is the single source of truth for what can be extracted.

---

## 5. Feature extraction (v1)

All parameters below are **defaults**; the pipeline must accept overrides so the same extractor can be reused with different settings (e.g., formant ceiling per user group).

| Feature ID | Parselmouth call | Default params | Source |
|---|---|---|---|
| `f0_mean_sustained` | `sound.to_pitch_ac(time_step=0.01, pitch_floor=75, pitch_ceiling=600)` → mean of voiced frames | floor 75, ceiling 600 | direct |
| `f0_mean_speech` | same, over sentence | floor 75, ceiling 600 | direct |
| `f0_sd_speech` | same → std dev of voiced frames | — | direct |
| `f1_a`, `f2_a`, `f3_a` | `sound.to_formant_burg(time_step=0.01, max_number_of_formants=5, maximum_formant=5500, window_length=0.025, pre_emphasis_from=50)` → `formant.get_value_at_time(n, t)` averaged over stable mid-portion | max_formant 5500 | direct |
| `f1_i`, `f2_i`, `f3_i` | same, on /i/ | max_formant 5500 | direct |
| `intensity_mean` | `sound.to_intensity(minimum_pitch=100, time_step=0.01, subtract_mean=True)` → `get_average()` | min_pitch 100 | direct |
| `hnr_a` | `sound.to_harmonicity_cc(time_step=0.01, minimum_pitch=75, silence_threshold=0.1, periods_per_window=1.0)` → mean | — | direct |
| `spectral_centroid` | `sound.to_spectrum()` → `get_center_of_gravity()` | — | direct |
| `jitter_a` | numpy from pitch contour: mean(\|ΔT\|)/mean(T) over voiced periods | — | direct |
| `shimmer_a` | numpy from amplitude contour: mean(\|ΔA\|)/mean(A) over voiced frame RMS | — | direct |

**Implementation notes:**

- **Pitch mean/SD:** `Pitch` has no `get_mean()`/`get_sd()` in Parselmouth 0.4.7. Compute from `pitch.selected_array["frequency"]` (voiced frames only) with numpy.
- **Formant averaging:** average `get_value_at_time` over the stable mid-portion of the vowel (e.g., middle 50% of the voiced region), not the whole recording — onset/offset are unreliable.
- **Jitter/shimmer — implementation deviation from spec §5.4:** the spec anticipated the `praat.call` bridge, but the required Praat command sequence (`To PointProcess (periodicity, cc)` → `Get jitter (local)`) is version-sensitive and failed against the bundled Praat 6.1.38. Implemented instead as direct numpy computations from the pitch and amplitude contours (see `features/perturbation.py`): jitter = mean(\|ΔT\|)/mean(T) over voiced periods; shimmer = mean(\|ΔA\|)/mean(A) over voiced frame RMS. These match the clinical definitions and are deterministic and testable. The `source` field is `direct`, not `praat_call`. The master spec §5.4 should be updated to reflect this.
- **Extractor versioning:** a single `EXTRACTOR_VERSION = "0.1.0"` constant (semver) recorded in every `FeatureVector`. Bump on any change to extraction logic or defaults.

---

## 6. Quality checks (`quality/checks.py`)

Run **before** extraction. Each check returns `PASS`, `FLAG`, or `REJECT` (§4.1). A `REJECT` stops the pipeline; a `FLAG` proceeds but records a caveat on the report.

| Check | Rule | Result |
|---|---|---|
| Sample rate | `sound.sampling_frequency >= 44100` | REJECT below 44.1 kHz |
| Duration | recording duration >= minimum per stimulus kind (1.5 s for vowels, 2.5 s for sentence — starting values) | REJECT if too short to analyze |
| Clipping | peak amplitude < 0.99 (configurable) | REJECT if clipped |
| SNR | `SNR_dB = 20·log10(RMS_voiced / RMS_noise_floor)`; noise floor = 10th percentile of frame RMS, signal = median RMS of voiced frames | REJECT if < 20 dB; FLAG if 20–25 dB (marginal) |
| Voiced frames | `pitch.count_voiced_frames() / total_frames >= threshold` (0.5 for vowels, 0.3 for sentence) | REJECT below threshold |
| Formant tracking confidence | inter-frame variance of F1–F3 across the stable mid-portion (see §5) | FLAG if variance exceeds threshold (values suspect) |
| Device change | device fingerprint differs from user's previous sessions (spec §5.5) | FLAG (cross-device comparisons invalid) |

**Notes:**

- **Sample rate is a minimum, not a target.** Higher rates (48 kHz, 96 kHz) are accepted and analyzed at native rate. The real constraint is that `maximum_formant` (default 5500 Hz) must stay below half the sampling rate (Nyquist) — comfortably satisfied at 44.1 kHz.
- **SNR threshold is a starting value.** 20 dB is the commonly cited floor for intelligible speech; below it, formant tracking is unreliable. Validate against real recordings during M1 testing and adjust if needed.
- **Device change** requires a device fingerprint on upload — the check itself is implemented in M1 (accepting a fingerprint parameter); the fingerprinting mechanism arrives with uploads in M2.

`QualityReport` records per-check result + messages. The pipeline returns the report alongside any partial results so callers can surface *why* a recording was rejected or flagged.

---

## 7. Pipeline orchestration (`pipeline.py`)

```
load audio (WAV/FLAC) → quality checks → per-stimulus extraction → trial aggregation → FeatureVector
```

1. **Load:** `parselmouth.Sound(path)` (FLAC supported natively — spec §11.3).
2. **Quality checks:** run all checks; if any REJECT, return `QualityReport(passed=False)` and stop. FLAGs are recorded and analysis proceeds.
3. **Extraction:** for each stimulus, run its registered extractors with the current params.
4. **Aggregation:** multiple trials of the same stimulus (e.g., /a/ ×2–3) → **median** per feature (spec §5.3).
5. **Emit:** `FeatureVector` with features, `EXTRACTOR_VERSION`, params, and quality report (including any FLAG caveats).

**Public API:**

```python
def analyze_recording(path: str, stimulus: Stimulus, params: dict | None = None) -> FeatureVector: ...
def analyze_session(recordings: list[tuple[str, Stimulus]], params: dict | None = None) -> list[FeatureVector]: ...
```

`analyze_session` handles trial aggregation across repeated stimuli.

---

## 8. Test plan

Synthetic audio with **known ground-truth values** — deterministic, no privacy concerns, exact assertions.

| Test | Method | Assertion |
|---|---|---|
| F0 accuracy | numpy sine wave at known F0 (e.g., 200 Hz, 3 s) | `f0_mean_sustained` within ±2 Hz |
| F0 across range | sines at 100 / 150 / 250 Hz | each within tolerance |
| Formants | Praat-synthesized vowel with known formant targets (via `praat.call` synthesis or source-filter model) | F1–F3 within tolerance |
| Intensity | sine at known amplitude | `intensity_mean` within tolerance |
| HNR | pure tone (high HNR) vs. tone + noise (lower HNR) | ordering + rough values |
| Spectral centroid | tone at known frequency | centroid ≈ frequency |
| Jitter/shimmer | synthetic jittered signal | nonzero, plausible range |
| Quality: silence | near-silent audio | rejected (SNR < 20 dB) |
| Quality: marginal SNR | tone + moderate noise (SNR 20–25 dB) | flagged, analysis proceeds |
| Quality: clipping | amplitude > 0.99 | rejected (clipping) |
| Quality: low sample rate | resampled to 22.05 kHz | rejected (sample rate) |
| Quality: high sample rate | 48 kHz sine | accepted, analyzed at native rate |
| Quality: formant variance | synthesized vowel with unstable formants | flagged (tracking confidence) |
| Quality: device change | same audio, different fingerprint param | flagged (device change) |
| Aggregation | 3 trials with known values | median correct |
| Provenance | any pipeline run | `extractor_version` and `params` populated |

**Fixture strategy (`conftest.py`):** helper functions generating sine waves, jittered tones, and formant-synthesized vowels; parametrized fixtures for the F0/formant test matrix.

---

## 9. Definition of done

- [ ] Feature Catalog registry implemented; all v1 features registered with correct `source` field
- [ ] All extractors implemented per §5 with default params + override support
- [ ] Quality checks implemented per §6 with tests
- [ ] `analyze_recording` / `analyze_session` produce `FeatureVector`s with provenance
- [ ] Trial aggregation (median) implemented and tested
- [ ] Full test suite passes on synthetic audio
- [ ] Package installable (`pip install -e backend/` or equivalent) with a minimal `backend/README.md`
- [ ] **Root `README.md`** created: project pitch, architecture at a glance (measurement layer → goal layer, web → API → Parselmouth), component map, quickstart (install + run analysis package; `docker compose up` noted as arriving in M6), and links to the spec and milestone tickets

---

## 10. Open questions (resolve during M1)

- **Formant ceiling (`maximum_formant`):** default 5500 Hz (standard for adult voices). Transmasculine users may need a lower ceiling (e.g., 5000 Hz) for reliable F3 tracking — spec §14. Decide whether M1 ships a single default or a per-analysis override (override is already in the design; the question is the default).
- **Pitch floor:** 75 Hz default may miss very low voices. Consider 50 Hz floor for transmasculine users. Same override mechanism.
- **/i/ required or optional:** spec §14. M1 should implement it; the question is whether the session flow requires it (M3 concern).
- **Sentence text:** not needed for M1 — `sentence_v1` prompt is a placeholder; extraction logic is text-agnostic.
- **Synthetic formant synthesis approach:** Praat synthesis commands vs. numpy source-filter model — pick whichever is more reliable for known-formant test audio.