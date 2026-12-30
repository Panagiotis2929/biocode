# BioCode Telemetry Engine

A real-time, privacy-first developer state monitoring system that combines local computer vision and keystroke dynamics to estimate focus, fatigue, and frustration inside VS Code.

All video processing runs **100% locally in memory** — no frames are ever saved to disk or transmitted over the network.

---

## Features

- **Real-Time Face & Eye Tracking:** OpenCV Haar Cascades detect face presence and eye state to trigger fatigue alerts (e.g., 20-20-20 eye break notifications).
- **Emotion & Frustration Recognition (FER+ ONNX):** Uses `emotion-ferplus-8.onnx` directly via `cv2.dnn` (zero TensorFlow/PyTorch dependencies) to classify facial expressions (`neutral`, `happiness`, `surprise`, `sadness`, `anger`, `disgust`, `fear`, `contempt`).
- **Low-Light Robustness:** Applies histogram equalization (`cv2.equalizeHist`) to face crops before inference.
- **Auto-Calibration:** Automatically builds a 5-second personal neutral baseline on startup to minimize false positives.
- **EMA Smoothing:** Applies Exponential Moving Average smoothing to eliminate frame-to-frame spikes caused by blinks or head movement.
- **Windows DirectShow Stability:** Uses `CAP_DSHOW` with `MJPG` encoding at `640x480` to prevent stream corruption on Windows webcams.
- **VS Code Integration:** Streams real-time telemetry over WebSockets (`ws://127.0.0.1:8765/ws`) to the BioCode VS Code extension.

---

## Tech Stack

- **Backend:** Python 3.15, FastAPI, Uvicorn, OpenCV (`cv2`), NumPy
- **ML Model:** FER+ ONNX (`emotion-ferplus-8.onnx`) via OpenCV DNN
- **Extension:** TypeScript, VS Code Extension API

---

## Project Structure

```text
biocode/
├── backend/
│   ├── models/
│   │   └── emotion-ferplus-8.onnx    # Downloaded locally (not tracked if gitignored)
│   └── src/
│       ├── config.py                 # Camera index, weights & thresholds
│       ├── main.py                   # FastAPI & WebSocket server
│       ├── models/
│       │   └── telemetry.py          # Pydantic telemetry schemas
│       └── sensors/
│           └── vision_sensor.py      # OpenCV + FER+ ONNX VisionSensor
└── extension/
    └── src/
        └── stateMutator.ts           # VS Code UI/theme & notification handler
