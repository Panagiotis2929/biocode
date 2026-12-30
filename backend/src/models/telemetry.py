from enum import Enum
from pydantic import BaseModel, Field
import time


class DeveloperState(str, Enum):
    NORMAL = "NORMAL"
    ELEVATED = "ELEVATED"
    HIGH_FRUSTRATION = "HIGH_FRUSTRATION"
    FATIGUE = "FATIGUE"


class VisionMetrics(BaseModel):
    face_detected: bool = False
    frustration_score: float = Field(default=0.0, ge=0.0, le=100.0)
    fatigue_detected: bool = False
    eye_aspect_ratio: float = Field(default=0.30, ge=0.0, le=1.0)
    brow_furrow_intensity: float = Field(default=0.0, ge=0.0, le=1.0)


class KeystrokeMetrics(BaseModel):
    wpm: float = Field(default=0.0, ge=0.0)
    backspace_ratio: float = Field(default=0.0, ge=0.0, le=1.0)
    cadence_spike_score: float = Field(default=0.0, ge=0.0, le=100.0)


class TelemetryPayload(BaseModel):
    timestamp: float = Field(default_factory=time.time)
    cognitive_load_index: int = Field(default=0, ge=0, le=100)
    state: DeveloperState = DeveloperState.NORMAL
    vision: VisionMetrics = Field(default_factory=VisionMetrics)
    keystroke: KeystrokeMetrics = Field(default_factory=KeystrokeMetrics)
