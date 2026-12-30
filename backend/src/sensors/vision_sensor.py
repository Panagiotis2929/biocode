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


def _softmax(x: np.ndarray) -> np.ndarray:
    e = np.exp(x - np.max(x))
    return e / e.sum()


class VisionSensor:
    """
    Real-time local webcam analyzer using OpenCV Haar Cascades + FER+ ONNX emotion model.
    Compatible with Python 3.15+ and OpenCV 5.x with zero extra ML dependencies.
    Frames remain strictly in memory and are discarded immediately after inference.
    """

    def __init__(self, camera_index: int = CONFIG.camera_index) -> None:
        self._camera_index = camera_index
        self._running = False
        self._thread: threading.Thread | None = None
        self._lock = threading.Lock()
        self._latest = VisionMetrics()
        self._eyes_missing_since: float | None = None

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

                if emotion_net is not None:
                    face_64 = cv2.resize(face_gray, (64, 64)).astype(np.float32)
                    blob = face_64.reshape(1, 1, 64, 64)
                    emotion_net.setInput(blob)
                    probs = _softmax(emotion_net.forward()[0])
                    p = dict(zip(EMOTIONS, probs))

                    # Χρησιμοποιούμε 1 - neutral - happiness ώστε να πιάνει κάθε αρνητική/τεταμένη έκφραση
                    # και βάζουμε boost (x1.6) γιατί σε webcam τα probabilities του FER+ είναι χαμηλά
                    neg_raw = max(0.0, 1.0 - p["neutral"] - p["happiness"])
                    weighted = (
                        p["anger"] * 1.2
                        + p["disgust"] * 1.1
                        + p["contempt"] * 0.9
                        + p["fear"] * 0.7
                        + p["sadness"] * 0.6
                    )
                    frustration = float(np.clip(max(neg_raw, weighted) * 160.0, 0.0, 100.0))
                    brow_intensity = float(np.clip(p["anger"] + p["disgust"] + p["contempt"], 0.0, 1.0))

                    print(
                        f"[Vision] neutral={p['neutral']:.2f} anger={p['anger']:.2f} "
                        f"disgust={p['disgust']:.2f} happy={p['happiness']:.2f} -> score={frustration:.1f}",
                        flush=True,
                    )
                else:
                    tension = float(np.clip(np.std(roi_gray) / 100.0, 0.0, 1.0))
                    frustration = tension * 35.0
                    brow_intensity = tension

                metrics = VisionMetrics(
                    face_detected=True,
                    frustration_score=round(frustration, 1),
                    fatigue_detected=fatigue,
                    eye_aspect_ratio=round(ear_proxy, 3),
                    brow_furrow_intensity=round(brow_intensity, 3),
                )
                with self._lock:
                    self._latest = metrics

                time.sleep(0.15)
        finally:
            cap.release()