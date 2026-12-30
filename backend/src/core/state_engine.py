from src.config import CONFIG
from src.models.telemetry import (
    DeveloperState,
    KeystrokeMetrics,
    TelemetryPayload,
    VisionMetrics,
)


class StateEngine:
    \"\"\"
    Fuses VisionMetrics and KeystrokeMetrics into a smoothed
    Cognitive Load & Frustration Index (0-100) and classifies state.
    \"\"\"

    def __init__(self, ema_alpha: float = 0.3) -> None:
        self._alpha = ema_alpha
        self._smoothed_score = 0.0

    def evaluate(
        self, vision: VisionMetrics, keystroke: KeystrokeMetrics
    ) -> TelemetryPayload:
        if vision.face_detected:
            raw_score = (
                CONFIG.weight_vision * vision.frustration_score
                + CONFIG.weight_keystroke * keystroke.cadence_spike_score
            )
        else:
            # Graceful fallback to keystroke dynamics when camera is unavailable
            raw_score = keystroke.cadence_spike_score

        self._smoothed_score = (
            self._alpha * raw_score + (1.0 - self._alpha) * self._smoothed_score
        )
        index = int(round(max(0.0, min(100.0, self._smoothed_score))))

        if vision.fatigue_detected:
            state = DeveloperState.FATIGUE
        elif index >= CONFIG.frustration_threshold:
            state = DeveloperState.HIGH_FRUSTRATION
        elif index >= CONFIG.elevated_threshold:
            state = DeveloperState.ELEVATED
        else:
            state = DeveloperState.NORMAL

        return TelemetryPayload(
            cognitive_load_index=index,
            state=state,
            vision=vision,
            keystroke=keystroke,
        )
