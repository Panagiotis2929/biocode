from dataclasses import dataclass

@dataclass(frozen=True)
class EngineConfig:
    host: str = "127.0.0.1"
    port: int = 8765
    sample_rate_hz: float = 2.0
    camera_index: int = 1
    frustration_threshold: int = 75
    elevated_threshold: int = 51
    fatigue_ear_threshold: float = 0.21
    fatigue_duration_sec: float = 3.0
    keystroke_window_sec: float = 15.0
    # Fusion weights (must sum to 1.0)
    weight_vision: float = 0.55
    weight_keystroke: float = 0.45

CONFIG = EngineConfig()
