"""Synthetic audio fixtures with known ground-truth values.

All fixtures generate audio deterministically with numpy and write WAV files
via Parselmouth, so tests can assert exact values.

FACTORY APPROACH
----------------
Each fixture returns a *factory function* rather than a single value. This
lets individual tests parameterize the generated audio (frequency, duration,
SNR, formant targets, ...) per test case, while keeping the WAV-writing
boilerplate in one place. Tests that need multiple variants (e.g., an F0
accuracy matrix at 100/150/250 Hz) call the factory several times with
different arguments. The alternative — one fixture per variant — would
explode the fixture count and scatter the generation logic.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import parselmouth
import pytest

SAMPLE_RATE = 44100


def _write_wav(samples: np.ndarray, path: Path, sample_rate: int = SAMPLE_RATE) -> Path:
    sound = parselmouth.Sound(samples.astype(np.float64), sampling_frequency=sample_rate)
    sound.save(str(path), parselmouth.SoundFileFormat.WAV)
    return path


# Leading/trailing silence added to fixtures so the SNR check has a
# measurable noise floor, matching the real recording protocol (a moment of
# silence before/after phonation).
SILENCE_SECONDS = 0.5


def _with_silence(samples: np.ndarray, sample_rate: int, noise_std: float) -> np.ndarray:
    """Prepend/append noise-only silence around a signal."""
    rng = np.random.default_rng(1)
    n_silence = int(SILENCE_SECONDS * sample_rate)
    silence = rng.normal(0.0, noise_std, size=n_silence)
    return np.concatenate([silence, samples, silence])


@pytest.fixture
def sine_wav(tmp_path: Path):
    """Write a sine wave WAV with leading/trailing silence.

    Returns a factory (freq, duration, amplitude).
    """

    def _make(
        frequency: float,
        duration: float = 3.0,
        amplitude: float = 0.5,
        sample_rate: int = SAMPLE_RATE,
    ) -> Path:
        time = np.arange(int(duration * sample_rate)) / sample_rate
        tone = amplitude * np.sin(2 * np.pi * frequency * time)
        samples = _with_silence(tone, sample_rate, noise_std=1e-5)
        return _write_wav(samples, tmp_path / f"sine_{frequency}_{duration}.wav", sample_rate)

    return _make


@pytest.fixture
def noisy_tone_wav(tmp_path: Path):
    """Write a tone + noise WAV with a target SNR; returns a factory.

    The leading/trailing silence contains only the noise, so the SNR check
    measures the noise floor from those regions.
    """

    def _make(
        frequency: float,
        snr_db: float,
        duration: float = 3.0,
        amplitude: float = 0.5,
    ) -> Path:
        rng = np.random.default_rng(42)
        time = np.arange(int(duration * SAMPLE_RATE)) / SAMPLE_RATE
        tone = amplitude * np.sin(2 * np.pi * frequency * time)
        # Noise power scaled to achieve the requested SNR.
        noise_power = amplitude**2 / 2 / (10 ** (snr_db / 10))
        noise_std = np.sqrt(noise_power)
        noise = rng.normal(0.0, noise_std, size=tone.shape)
        samples = _with_silence(tone + noise, SAMPLE_RATE, noise_std=noise_std)
        return _write_wav(samples, tmp_path / f"tone_{frequency}_snr{snr_db}.wav")

    return _make


@pytest.fixture
def silence_wav(tmp_path: Path):
    """Write a near-silent WAV (very low amplitude noise)."""

    def _make(duration: float = 3.0) -> Path:
        rng = np.random.default_rng(7)
        samples = rng.normal(0.0, 1e-4, size=int(duration * SAMPLE_RATE))
        return _write_wav(samples, tmp_path / "silence.wav")

    return _make


@pytest.fixture
def clipped_wav(tmp_path: Path):
    """Write a clipped WAV (peak amplitude >= 0.99)."""

    def _make(duration: float = 3.0) -> Path:
        time = np.arange(int(duration * SAMPLE_RATE)) / SAMPLE_RATE
        samples = 1.0 * np.sin(2 * np.pi * 200 * time)  # peak exactly 1.0
        return _write_wav(samples, tmp_path / "clipped.wav")

    return _make


@pytest.fixture
def jittered_tone_wav(tmp_path: Path):
    """Write a tone with period jitter; returns a factory."""

    def _make(frequency: float = 200.0, jitter_ratio: float = 0.01, duration: float = 3.0) -> Path:
        rng = np.random.default_rng(11)
        period = 1.0 / frequency
        samples = []
        phase = 0.0
        while len(samples) < int(duration * SAMPLE_RATE):
            jittered_period = period * (1.0 + rng.normal(0.0, jitter_ratio))
            n_samples = max(1, int(jittered_period * SAMPLE_RATE))
            time = np.arange(n_samples) / SAMPLE_RATE
            samples.extend(0.5 * np.sin(2 * np.pi * frequency * time + phase))
            phase += 2 * np.pi * frequency * jittered_period
        return _write_wav(np.array(samples[: int(duration * SAMPLE_RATE)]), tmp_path / "jittered.wav")

    return _make


@pytest.fixture
def shimmered_tone_wav(tmp_path: Path):
    """Write a tone with amplitude modulation; returns a factory."""

    def _make(frequency: float = 200.0, shimmer_ratio: float = 0.05, duration: float = 3.0) -> Path:
        rng = np.random.default_rng(13)
        time = np.arange(int(duration * SAMPLE_RATE)) / SAMPLE_RATE
        # Amplitude varies per period around a base of 0.5.
        period = 1.0 / frequency
        n_periods = int(duration / period)
        amplitudes = 0.5 * (1.0 + rng.normal(0.0, shimmer_ratio, size=n_periods))
        samples = np.zeros_like(time)
        for i in range(n_periods):
            start = int(i * period * SAMPLE_RATE)
            end = min(int((i + 1) * period * SAMPLE_RATE), len(time))
            samples[start:end] = amplitudes[i] * np.sin(2 * np.pi * frequency * time[start:end])
        return _write_wav(samples, tmp_path / "shimmered.wav")

    return _make


@pytest.fixture
def vowel_wav(tmp_path: Path):
    """Write a synthesized vowel with known formants (source-filter model).

    Returns a factory (f0, f1, f2, f3, duration). Formant extraction is
    tested with a loose tolerance because the simple resonator model is not
    a perfect vocal tract.
    """

    def _make(
        f0: float = 200.0,
        f1: float = 700.0,
        f2: float = 1200.0,
        f3: float = 2500.0,
        duration: float = 3.0,
    ) -> Path:
        sample_rate = SAMPLE_RATE
        n_samples = int(duration * sample_rate)
        time = np.arange(n_samples) / sample_rate

        # Glottal source: pulse train at F0, low-passed (simple sawtooth-ish).
        source = 0.5 * (2 * (time * f0 % 1.0) - 1.0)

        # Cascade of 2nd-order resonators (one per formant).
        def resonator(signal: np.ndarray, center_frequency: float, bandwidth: float = 100.0) -> np.ndarray:
            omega = 2 * np.pi * center_frequency / sample_rate
            radius = np.exp(-np.pi * bandwidth / sample_rate)
            a1 = -2 * radius * np.cos(omega)
            a2 = radius * radius
            output = np.zeros_like(signal)
            for i in range(2, len(signal)):
                output[i] = signal[i] - a1 * output[i - 1] - a2 * output[i - 2]
            return output

        voiced = source
        for center_frequency in (f1, f2, f3):
            voiced = resonator(voiced, center_frequency)

        # Normalize to a reasonable amplitude.
        voiced = voiced / (np.max(np.abs(voiced)) + 1e-9) * 0.5
        return _write_wav(voiced, tmp_path / f"vowel_f0{f0}_f1{f1}_f2{f2}_f3{f3}.wav")

    return _make