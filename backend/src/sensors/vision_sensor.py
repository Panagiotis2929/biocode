import time
import threading
import math
import cv2
import numpy as np
from src.config import CONFIG
from src.models.telemetry import VisionMetrics

try:
    import mediapipe as mp
    MEDIAPIPE_AVAILABLE = True
except ImportError:
    MEDIAPIPE_AVAILABLE = False


def _dist(p1, p2) -> float:
    return math.hypot(p1.x - p2.x, p1.y - p2.y)


class VisionSensor:
    \"\"\"
    Real-time local webcam analyzer using OpenCV + MediaPipe Face Mesh.
    Computes Eye Aspect Ratio (fatigue) and Brow Furrow ratio (frustration).
    Frames remain strictly in memory and are discarded immediately after inference.
    \"\"\"

    # MediaPipe Face Mesh landmark indices
    LEFT_EYE = (33, 160, 158, 133, 153, 144)
    RIGHT_EYE = (362, 385, 387, 263, 373, 380)
    LEFT_BROW_INNER = 107
    RIGHT_BROW_INNER = 336
    LEFT_EYE_TOP = 159
    RIGHT_EYE_TOP = 386

    def __init__(self, camera_index: int = CONFIG.camera_index) -> None:
        self._camera_index = camera_index
        self._running = False
        self._thread: threading.Thread | None = None
        self._lock = threading.Lock()
        self._latest = VisionMetrics()
        self._low_ear_since: float | None = None
        self._baseline_brow_dist: float | None = None

    def start(self) -> None:
        if self._running:
            return
        self._running = True
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._running = False
        if self._thread is not None:
            self._thread.join(timeout=2.0)
            self._thread = None

    def get_metrics(self) -> VisionMetrics:
        with self._lock:
            return self._latest.model_copy()

    def _compute_ear(self, lm, indices) -> float:
        p1, p2, p3, p4, p5, p6 = [lm[i] for i in indices]
        vert = _dist(p2, p6) + _dist(p3, p5)
        horiz = _dist(p1, p4) + 1e-6
        return vert / (2.0 * horiz)

    def _loop(self) -> None:
        if not MEDIAPIPE_AVAILABLE:
            print("[VisionSensor] mediapipe not installed; running in degraded mode.")
            return

        cap = cv2.VideoCapture(self._camera_index)
        if not cap.isOpened():
            print("[VisionSensor] Webcam unavailable; vision telemetry will report face_detected=False.")
            return

        mp_face_mesh = mp.solutions.face_mesh
        try:
            with mp_face_mesh.FaceMesh(
                max_num_faces=1,
                refine_landmarks=True,
                min_detection_confidence=0.5,
                min_tracking_confidence=0.5,
            ) as face_mesh:
                while self._running:
                    ok, frame = cap.read()
                    if not ok:
                        time.sleep(0.1)
                        continue

                    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                    result = face_mesh.process(rgb)

                    if not result.multi_face_landmarks:
                        with self._lock:
                            self._latest = VisionMetrics(face_detected=False)
                        time.sleep(0.1)
                        continue

                    lm = result.multi_face_landmarks[0].landmark
                    ear_left = self._compute_ear(lm, self.LEFT_EYE)
                    ear_right = self._compute_ear(lm, self.RIGHT_EYE)
                    ear = (ear_left + ear_right) / 2.0

                    # Normalize brow furrow against inner-eye distance
                    brow_dist = _dist(lm[self.LEFT_BROW_INNER], lm[self.RIGHT_BROW_INNER])
                    eye_span = _dist(lm[33], lm[263]) + 1e-6
                    norm_brow = brow_dist / eye_span

                    if self._baseline_brow_dist is None:
                        self._baseline_brow_dist = norm_brow
                    else:
                        # Slow EMA adaptation to user's resting face
                        self._baseline_brow_dist = 0.99 * self._baseline_brow_dist + 0.01 * norm_brow

                    furrow_delta = max(0.0, self._baseline_brow_dist - norm_brow)
                    brow_intensity = min(1.0, furrow_delta * 12.0)

                    now = time.monotonic()
                    fatigue = False
                    if ear < CONFIG.fatigue_ear_threshold:
                        if self._low_ear_since is None:
                            self._low_ear_since = now
                        elif (now - self._low_ear_since) >= CONFIG.fatigue_duration_sec:
                            fatigue = True
                    else:
                        self._low_ear_since = None

                    frustration = min(100.0, brow_intensity * 100.0)
                    metrics = VisionMetrics(
                        face_detected=True,
                        frustration_score=round(frustration, 1),
                        fatigue_detected=fatigue,
                        eye_aspect_ratio=round(float(np.clip(ear, 0.0, 1.0)), 3),
                        brow_furrow_intensity=round(brow_intensity, 3),
                    )
                    with self._lock:
                        self._latest = metrics

                    time.sleep(0.1)  # ~10 FPS analysis is plenty and low-CPU
        finally:
            cap.release()
