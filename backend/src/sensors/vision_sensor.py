import os
import time
import threading
import cv2
import numpy as np
from src.config import CONFIG
from src.models.telemetry import VisionMetrics

EMOTIONS = (
    "neutral",
    "happiness",
    "surprise",
    "sadness",
    "anger",
    "disgust",
    "fear",
    "contempt",
)

MODEL_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
    "models",
    "emotion-ferplus-8.onnx",
)

# Calibration & smoothing constants
CALIBRATION_DURATION_SEC = 5.0
EMA_ALPHA = 0.22  # Lower = smoother, higher = more reactive
SENSITIVITY_BOOST = 175.0


def _softmax(x: np.ndarray) -> np.ndarray:
    e = np.exp(x - np.max(x))
    return e / e.sum()


class VisionSensor:
    """
    Production-ready local webcam analyzer using OpenCV Haar Cascades + FER+ ONNX.
    Features:
    - Windows DirectShow (MJPG 640x480) stability
    - Histogram equalization for low-light accuracy
    - Automatic 5-second personal neutral baseline calibration
    - Exponential Moving Average (EMA) smoothing to prevent spikes
    - Strictly in-memory processing (no frames saved or transmitted)
    """

    def __init__(self, camera_index: int = CONFIG.camera_index) -> None:
        self._camera_index = camera_index
        self._running = False
        self._thread: threading.Thread | None = None
        self._lock = threading.Lock()
        self._latest = VisionMetrics()
        self._eyes_missing_since: float | None = None

        # Calibration state
        self._calibration_samples: list[float] = []
        self._calibration_start: float | None = None
        self._baseline_neg: float | None = None

        # Smoothing state
        self._smoothed_frustration = 0.0
        self._smoothed_brow = 0.0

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

    def _compute_raw_frustration(
        self, emotion_net: cv2.dnn.Net | None, face_gray: np.ndarray, roi_gray: np.ndarray
    ) -> tuple[float, float]:
        if emotion_net is None:
            tension = float(np.clip(np.std(roi_gray) / 100.0, 0.0, 1.0))
            return tension * 35.0, tension

        # Normalize lighting for low-light robustness
        equalized = cv2.equalizeHist(face_gray)
        face_64 = cv2.resize(equalized, (64, 64)).astype(np.float32)
        blob = face_64.reshape(1, 1, 64, 64)

        emotion_net.setInput(blob)
        probs = _softmax(emotion_net.forward()[0])
        p = dict(zip(EMOTIONS, probs))

        neg_raw = max(0.0, 1.0 - p["neutral"] - p["happiness"])
        weighted = (
            p["anger"] * 1.25
            + p["disgust"] * 1.15
            + p["contempt"] * 0.95
            + p["fear"] * 0.70
            + p["sadness"] * 0.55
        )
        raw_neg = max(neg_raw, weighted)
        brow_intensity = float(np.clip(p["anger"] + p["disgust"] + p["contempt"], 0.0, 1.0))

        return raw_neg, brow_intensity

    def _loop(self) -> None:
        cap = cv2.VideoCapture(self._camera_index, cv2.CAP_DSHOW)
        cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
        time.sleep(0.5)

        if not cap.isOpened():
            print("[VisionSensor] Webcam unavailable; reporting face_detected=False.")
            return

        face_cascade = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        )
        eye_cascade = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_eye.xml"
        )

        emotion_net = None
        if os.path.exists(MODEL_PATH):
            emotion_net = cv2.dnn.readNetFromONNX(MODEL_PATH)
            print("[VisionSensor] FER+ ONNX emotion model loaded.")
        else:
            print(f"[VisionSensor] Emotion model not found at {MODEL_PATH}; using fallback.")

        try:
            while self._running:
                ok, frame = cap.read()
                if not ok:
                    time.sleep(0.1)
                    continue

                gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                faces = face_cascade.detectMultiScale(gray, scaleFactor=1.2, minNeighbors=5)

                if len(faces) == 0:
                    # Decay smoothly when face leaves frame instead of hard drop
                    self._smoothed_frustration *= 0.85
                    self._smoothed_brow *= 0.85
                    with self._lock:
                        self._latest = VisionMetrics(face_detected=False)
                    self._eyes_missing_since = None
                    time.sleep(0.15)
                    continue

                x, y, w, h = faces[0]
                face_gray = gray[y : y + h, x : x + w]
                roi_gray = gray[y : y + int(h * 0.6), x : x + w]
                eyes = eye_cascade.detectMultiScale(roi_gray, scaleFactor=1.1, minNeighbors=4)

                now = time.monotonic()
                fatigue = False
                if len(eyes) == 0:
                    if self._eyes_missing_since is None:
                        self._eyes_missing_since = now
                    elif (now - self._eyes_missing_since) >= CONFIG.fatigue_duration_sec:
                        fatigue = True
                else:
                    self._eyes_missing_since = None

                ear_proxy = 0.30 if len(eyes) >= 2 else (0.22 if len(eyes) == 1 else 0.15)

                raw_neg, brow_raw = self._compute_raw_frustration(emotion_net, face_gray, roi_gray)

                if emotion_net is not None:
                    # 5-second auto-calibration for personal neutral face
                    if self._baseline_neg is None:
                        if self._calibration_start is None:
                            self._calibration_start = now
                        self._calibration_samples.append(raw_neg)
                        if (now - self._calibration_start) >= CALIBRATION_DURATION_SEC:
                            self._baseline_neg = float(np.median(self._calibration_samples))
                            print(
                                f"[VisionSensor] Calibrated neutral baseline={self._baseline_neg:.3f}",
                                flush=True,
                            )
                        adjusted_neg = 0.0
                    else:
                        # Measure deviation above personal baseline
                        adjusted_neg = max(0.0, raw_neg - self._baseline_neg * 0.85)

                    target_frustration = float(np.clip(adjusted_neg * SENSITIVITY_BOOST, 0.0, 100.0))
                else:
                    target_frustration = raw_neg

                # EMA smoothing
                self._smoothed_frustration = (
                    (1.0 - EMA_ALPHA) * self._smoothed_frustration
                    + EMA_ALPHA * target_frustration
                )
                self._smoothed_brow = (
                    (1.0 - EMA_ALPHA) * self._smoothed_brow
                    + EMA_ALPHA * brow_raw
                )

                metrics = VisionMetrics(
                    face_detected=True,
                    frustration_score=round(self._smoothed_frustration, 1),
                    fatigue_detected=fatigue,
                    eye_aspect_ratio=round(ear_proxy, 3),
                    brow_furrow_intensity=round(self._smoothed_brow, 3),
                )
                with self._lock:
                    self._latest = metrics

                time.sleep(0.15)
        finally:
            cap.release()