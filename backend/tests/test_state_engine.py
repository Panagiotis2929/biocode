from src.core.state_engine import StateEngine
from src.models.telemetry import DeveloperState, KeystrokeMetrics, VisionMetrics


def test_normal_state_when_metrics_low():
    engine = StateEngine(ema_alpha=1.0)
    payload = engine.evaluate(
        VisionMetrics(face_detected=True, frustration_score=10.0),
        KeystrokeMetrics(cadence_spike_score=15.0),
    )
    assert payload.state == DeveloperState.NORMAL
    assert payload.cognitive_load_index == 12


def test_high_frustration_state():
    engine = StateEngine(ema_alpha=1.0)
    payload = engine.evaluate(
        VisionMetrics(face_detected=True, frustration_score=90.0),
        KeystrokeMetrics(cadence_spike_score=85.0),
    )
    assert payload.state == DeveloperState.HIGH_FRUSTRATION
    assert payload.cognitive_load_index >= 75


def test_fatigue_overrides_other_states():
    engine = StateEngine(ema_alpha=1.0)
    payload = engine.evaluate(
        VisionMetrics(face_detected=True, frustration_score=95.0, fatigue_detected=True),
        KeystrokeMetrics(cadence_spike_score=90.0),
    )
    assert payload.state == DeveloperState.FATIGUE


def test_fallback_to_keystroke_without_face():
    engine = StateEngine(ema_alpha=1.0)
    payload = engine.evaluate(
        VisionMetrics(face_detected=False, frustration_score=0.0),
        KeystrokeMetrics(cadence_spike_score=80.0),
    )
    assert payload.cognitive_load_index == 80
    assert payload.state == DeveloperState.HIGH_FRUSTRATION
