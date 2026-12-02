# Issue: #71 — V2 stimulus set + generalized stimuli handling

**Parent spec:** [`plans/voice-toolbox-spec.md`](plans/voice-toolbox-spec.md) — §5.1 (versioned, immutable stimulus sets); §7.1 (`GET /stimuli`); §8.3 (`stimuli` table)
**Issue:** [#71 — Create the V2 stimulus set and generalize stimuli handling](https://github.com/JessicaKagan/PastelVoiceToolbox/issues/71)
**Board:** Size 5 (suggested — confirm at triage), Priority P1
**Status:** Draft

## 1. Summary

This is the first step toward non-/a/ stimuli (epic #66). It (a) creates the **V2 stimulus set** — re-releasing `/a/` and `/i/`, plus a sentence family (3 CAPE-V sentences) and a reading passage — and (b) **generalizes every backend component that touches stimuli** so a stimulus set can be added without hardcoded V1 assumptions. It also settles the semantics of the `prompt` field (instruction) and introduces a nullable `text` column so one instruction can offer **multiple texts** (the user picks which to read; extraction is text-agnostic). The frontend is updated to explicitly request V1 during dev so merging this doesn't break the current session flow; the new-stimuli UX (text picker, per-kind trial counts, goal–stimulus coupling) is deferred to #66's subtickets.

## 2. Scope

### 2.1 In scope

- **`prompt` = instruction; `text` = content.** `Stimulus.prompt` becomes the instruction to the user ("Sustain /a/", "Read the following sentence."); a new nullable `text` field holds the content to be read (NULL for vowels, where the instruction *is* the content). One `stimuli` row per (instruction, text) — each row is a distinct stimulus.
- New `STIMULUS_SET_V2` in [`stimuli.py`](backend/src/voice_toolbox/stimuli.py): `a_v2`, `i_v2` (same prompts as V1, new version), three `sentence_v2` stimuli (CAPE-V sentences, all `kind="sentence"`), `passage_v2` ("The rainbow passage", `kind="passage"`). Bump `CURRENT_STIMULUS_SET_VERSION` to 2.
- Add a nullable `text` column to the `stimuli` table (alembic migration).
- Generalize `get_stimulus()` / `get_stimulus_set()` to serve any version via a `STIMULUS_SETS` registry.
- Seed **all** stimulus sets (not just V1) in [`seed.py`](backend/src/voice_toolbox/db/seed.py); the dedup key includes `text`.
- Add an optional `version` filter to `GET /stimuli` in [`api/stimuli.py`](backend/src/voice_toolbox/api/stimuli.py); `StimulusOut` gains `text`.
- Overhaul `_to_m1_stimulus()` into a general `_to_stimulus()` that fetches the stimulus version from the DB row (match key: version + kind + prompt + text); remove M1 aliases/references from the analysis worker and goal layer.
- Widen `Stimulus.kind` to include `"passage"`; add `"passage"` quality-check thresholds.
- Make `CreateSessionRequest.stimulus_set_version` optional, falling back to `CURRENT_STIMULUS_SET_VERSION`.
- Frontend: `listStimuli(version?)`; `Stimulus` interface gains `text`; `SessionFlow` explicitly requests V1.

### 2.2 Out of scope / deferred

- **/u/ vowel** — needs new formant features (`f1_u`/`f2_u`/`f3_u`) no goal uses yet; deferred to a later ticket.
- **New-stimuli UX** — text picker, prompt registry, per-kind trial counts, stimulus selection, report per-stimulus grouping, goal–stimulus coupling. All #66 subtickets.
- **Nasal /m/ + vowel** kind — optional in #66, not in V2.
- **Editing `sentence_v1`** — its placeholder prompt (`"<fixed sentence TBD>"`) is left untouched; V1 rows get `text = NULL`. It was never used (the frontend only records /a/), and editing a released stimulus in place violates the immutability rule.

## 3. Approach

**Terminology: kinds vs stimuli.** A **kind** is the broad category a stimulus belongs to (`vowel`, `sentence`, `passage`) — it drives quality-check thresholds and, later, prompt rendering. A **stimulus** is a specific, versioned, immutable recording prompt — one row in the `stimuli` table, identified by its `id`, carrying a `kind`, a `prompt` (instruction), and optionally a `text`. Multiple stimuli can share a kind and a prompt: the three CAPE-V sentences are three stimuli of kind `sentence` with the same prompt but different texts. Adding a new text is adding a new stimulus (row) that reuses an existing kind — it never requires a new kind.

**Stimulus registry.** [`stimuli.py`](backend/src/voice_toolbox/stimuli.py) gains `STIMULUS_SET_V2` and a `STIMULUS_SETS: dict[int, list[Stimulus]]` registry keyed by version. `get_stimulus_set(version=CURRENT_STIMULUS_SET_VERSION)` looks up the registry and raises `KeyError` for unknown versions (as today). `get_stimulus(stimulus_id, version=None)` searches **all** sets when `version` is `None` (backwards compatible — IDs embed the version, so `get_stimulus("a_v1")` keeps working in existing tests) or restricts to one set when provided.

**`prompt` vs `text`.** `prompt` is the instruction shown to the user; `text` is the content to read (nullable). Vowels: `prompt="Sustain /a/"`, `text=None`. Sentences/passages: `prompt="Read the following sentence."` / `"Read the following passage."`, `text=<the text>`. Multiple texts of one instruction are multiple stimuli sharing `version + kind + prompt` but differing in `text` — each is a distinct DB row, and recordings reference the specific text row via the existing `stimuli.id` foreign key. This is what lets #66 add a text picker without new kinds: adding a text is adding a new stimulus (row) in the next version's set definition (a release operation, consistent with the immutability model).

**V2 feature lists are the contract.** Extraction is text-agnostic, but meaningfulness is not. Each stimulus declares only the features that are meaningful for it (the catalog's `features_for_stimulus()` enforces this):

| Stimulus | kind | prompt | text | Features |
|---|---|---|---|---|
| `a_v2` | vowel | Sustain /a/ | — | `f0_mean_sustained`, `f1_a`, `f2_a`, `f3_a`, `hnr_a`, `jitter_a`, `shimmer_a`, `spectral_centroid` — unchanged from `a_v1` |
| `i_v2` | vowel | Sustain /i/ | — | `f1_i`, `f2_i`, `f3_i` — unchanged from `i_v1` |
| `sentence_v2_blue_spot` | sentence | Read the following sentence. | The blue spot is on the key again. | `f0_mean_speech`, `f0_sd_speech`, `intensity_mean` |
| `sentence_v2_how_hard` | sentence | Read the following sentence. | How hard did he hit him? | `f0_mean_speech`, `f0_sd_speech`, `intensity_mean` |
| `sentence_v2_we_were_away` | sentence | Read the following sentence. | We were away a year ago. | `f0_mean_speech`, `f0_sd_speech`, `intensity_mean` |
| `passage_v2_rainbow` | passage | Read the following passage. | The rainbow passage (full text) | `f0_mean_speech`, `f0_sd_speech`, `intensity_mean` |

`f0_mean_sustained` is deliberately *not* on the sentence/passage — it is a sustained-vowel feature; connected speech uses `f0_mean_speech`/`f0_sd_speech` instead.

**Seeding.** [`seed.py`](backend/src/voice_toolbox/db/seed.py) iterates every set in `STIMULUS_SETS` (all versions) so historical sets stay queryable. The dedup key becomes version + kind + prompt + text (so the three CAPE-V sentences seed as three rows). `a_v2` is a distinct row from `a_v1`.

**Migration.** New alembic revision adds `text` (nullable `String`) to `stimuli`. Additive and low-risk; dev auto-migrates via `ensure_schema()`; tests build the schema from the ORM (`create_all`), so the ORM model carries the column.

**Version filter.** `GET /stimuli?version=N` filters `Stimulus.version == N`; omitted returns all versions (current behavior). An unknown version returns an empty list (the DB is the source of truth; the frontend only requests 1 or 2).

**Analysis worker.** `_to_m1_stimulus(db_stimulus)` → `_to_stimulus(db_stimulus)`: look up `get_stimulus_set(db_stimulus.version)` and match by kind + prompt + text. The `M1FeatureVector`/`M1Stimulus` aliases are removed (use `FeatureVector`/`Stimulus` directly); M1 references in docstrings/comments in [`analysis.py`](backend/src/voice_toolbox/workers/analysis.py) and [`progress.py`](backend/src/voice_toolbox/goals/progress.py) are dropped.

**Quality checks.** `CheckContext.stimulus_kind` literal widened to include `"passage"`; `MIN_DURATION_SECONDS["passage"] = 2.5` and `VOICED_FRACTION_THRESHOLDS["passage"] = 0.3` (sentence-like — a floor, fine for a reading passage). The CAPE-V sentences use the existing `"sentence"` thresholds. Formant confidence stays vowel-only (`kind != "vowel"` already skips sentences/passages).

**Session version.** `CreateSessionRequest.stimulus_set_version: int | None = None`; `create_session` falls back to `CURRENT_STIMULUS_SET_VERSION` when `None`. The frontend keeps sending `1` explicitly during dev.

**Frontend.** `listStimuli(version?)` appends `?version=N` to the path (the API client's `get` takes a path, not a params object). The `Stimulus` interface gains `text: string | null`. `SessionFlow` calls `listStimuli(1)` so the /a/ lookup keeps working once V2 is seeded.

## 4. Changes by area

### 4.1 Backend

- [`models.py`](backend/src/voice_toolbox/models.py): `Stimulus.kind: Literal["vowel", "sentence", "passage"]`; add `text: str | None = None`.
- [`stimuli.py`](backend/src/voice_toolbox/stimuli.py): add `STIMULUS_SET_V2`, `STIMULUS_SETS` registry, generalize `get_stimulus`/`get_stimulus_set`, bump `CURRENT_STIMULUS_SET_VERSION` to 2.
- [`db/models.py`](backend/src/voice_toolbox/db/models.py): add `text: Mapped[str | None]` to `Stimulus`; update the `kind` comment.
- **New alembic revision**: add nullable `text` column to `stimuli`.
- [`db/seed.py`](backend/src/voice_toolbox/db/seed.py): seed all sets; dedup key includes `text`.
- [`api/stimuli.py`](backend/src/voice_toolbox/api/stimuli.py): `version` query param; `StimulusOut.text`.
- [`workers/analysis.py`](backend/src/voice_toolbox/workers/analysis.py): `_to_stimulus`, drop M1 aliases/references.
- [`goals/progress.py`](backend/src/voice_toolbox/goals/progress.py): drop M1 docstring reference.
- [`quality/checks.py`](backend/src/voice_toolbox/quality/checks.py): widen literal, add passage thresholds.
- [`api/sessions.py`](backend/src/voice_toolbox/api/sessions.py): optional `stimulus_set_version` with CURRENT fallback.

### 4.2 Frontend

- [`api/stimuli.ts`](frontend/src/api/stimuli.ts): `listStimuli(version?)`; `Stimulus.text`.
- [`session/SessionFlow.tsx`](frontend/src/session/SessionFlow.tsx): request V1 explicitly.

### 4.3 Data / migration

- Alembic revision: `op.add_column("stimuli", sa.Column("text", sa.String(), nullable=True))`. Existing rows (V1) get `NULL`.

## 5. Deviations from the master spec

| Spec reference | Spec says | This ticket does | Rationale |
|---|---|---|---|
| §8.3 `stimuli` | `stimuli(id, version, kind, prompt_text, created_at)` | Adds nullable `text` column | One instruction can offer multiple texts (text-agnostic extraction); the content must be data, not code |

## 6. Test plan

| Area | Approach |
|---|---|
| `get_stimulus_set` | returns V1 for `1`, V2 for `2`, raises `KeyError` for unknown |
| `get_stimulus` | `get_stimulus("a_v1")` and `get_stimulus("a_v2")` both resolve (search-all); `get_stimulus("a_v1", version=1)` works; `get_stimulus("a_v1", version=2)` raises; unknown id raises |
| Seeding | `GET /stimuli` returns all 9 (3 V1 + 6 V2); `?version=1` returns 3 all-version-1; `?version=2` returns 6 all-version-2; unknown version returns `[]` |
| Multi-text | `?version=2` contains 3 `sentence` rows sharing kind+prompt with distinct `text`; each has a distinct id |
| Analysis | `_to_stimulus` resolves a V2 DB row (including a specific CAPE-V text) to the matching V2 definition; existing `test_analyze_flow` (V1) still passes |
| Frontend | `SessionFlow` calls `listStimuli(1)`; existing 3-trial /a/ flow still passes |

## 7. Definition of done

- [ ] `STIMULUS_SET_V2` seeded alongside V1 (9 rows total); `GET /stimuli` version filter works; `text` present on responses
- [ ] `get_stimulus`/`get_stimulus_set` serve both versions; existing `get_stimulus("a_v1")` callers unaffected
- [ ] `_to_stimulus` resolves any version + text; M1 aliases/references removed
- [ ] `Stimulus.kind` and quality checks accept `"passage"`
- [ ] `CreateSessionRequest.stimulus_set_version` optional with CURRENT fallback
- [ ] Alembic migration adds nullable `stimuli.text`; dev auto-migrate + fresh `create_all` both work
- [ ] Frontend requests V1 explicitly; dev session flow unchanged
- [ ] Backend `pytest -q` green; frontend Vitest green (PowerShell per AGENTS.md); `tsc -b` + `eslint` clean
- [ ] This spec ships in the same PR; issue #71 "Spec reference" updated; PR ends with `Closes #71`

## 8. Open questions / deferred

- **Instruction copy** — resolved at implementation: "Read the following sentence." / "Read the following passage." (kind-specific, clearer than a generic "Read the following text.").
- **CAPE-V sentences** — the first three of the standard set: "The blue spot is on the key again.", "How hard did he hit him?", "We were away a year ago." More texts are added as new stimuli (rows) in future set versions — no new kinds.
- **/u/ vowel** — deferred (needs new formant features no goal uses yet).
- **New-stimuli UX** (text picker, prompt registry, per-kind trial counts, stimulus selection, report grouping, goal–stimulus coupling) — #66 subtickets. The multi-text model records the chosen text per recording, so progress/reporting can be grouped per-text (cross-text comparison is invalid — different phonetic content).