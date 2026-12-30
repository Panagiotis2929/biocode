import time
import threading
import cv2
import numpy as np
from src.config import CONFIG
from src.models.telemetry import VisionMetrics


class VisionSensor:
    """
    Real-time local webcam analyzer using OpenCV Haar Cascades.
    Compatible with Python 3.15+ and OpenCV 5.x without deprecated MediaPipe APIs.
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

                # Estimate mild visual strain proxy from upper-face contrast/tension
                ear_proxy = 0.30 if len(eyes) >= 2 else (0.22 if len(eyes) == 1 else 0.15)
                tension = float(np.clip(np.std(roi_gray) / 100.0, 0.0, 1.0))

                metrics = VisionMetrics(
                    face_detected=True,
                    frustration_score=round(tension * 35.0, 1),
                    fatigue_detected=fatigue,
                    eye_aspect_ratio=round(ear_proxy, 3),
                    brow_furrow_intensity=round(tension, 3),
                )
                with self._lock:
                    self._latest = metrics

                time.sleep(0.15)
        finally:
            cap.release()