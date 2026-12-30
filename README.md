# BioCode

Real-time, local-first developer monitoring inside VS Code combining **computer vision** and **keystroke dynamics** to track focus, fatigue, and frustration. All video runs strictly in RAM.

<img width="250" height="55" alt="image" src="https://github.com/user-attachments/assets/51b9e047-9297-4001-a7ab-c07f6fa06a52" />


<img width="250" height="55" alt="image" src="https://github.com/user-attachments/assets/4838aedc-3ae9-4a34-af83-f0f570328288" />


<img width="500" height="65" alt="image" src="https://github.com/user-attachments/assets/d177ef0e-3256-4564-986e-3294df60f93d" />

## Features
- **Face & Eye Tracking:** OpenCV Haar Cascades for presence and `20-20-20` fatigue alerts.
- **Emotion Recognition:** `emotion-ferplus-8.onnx` via `cv2.dnn` (no TensorFlow/PyTorch needed).
- **Robust Vision Pipeline:** `CAP_DSHOW` + `MJPG 640x480` (Windows stability), `cv2.equalizeHist` (low-light), 5s auto-calibration baseline, and EMA smoothing (`0.22`).
- **VS Code Extension:** WebSocket stream (`ws://127.0.0.1:8765/ws`) driving status bar metrics, notifications, and theme changes (`extension/src/stateMutator.ts`).

## Setup

### 1. Download model (PowerShell)
    New-Item -ItemType Directory -Force -Path ".\backend\models"
    Invoke-WebRequest -Uri "https://github.com/onnx/models/raw/main/validated/vision/body_analysis/emotion_ferplus/model/emotion-ferplus-8.onnx" -OutFile ".\backend\models\emotion-ferplus-8.onnx"

### 2. Set camera index
Open `backend/src/config.py` and set `camera_index: int = 1` (or your physical webcam index).

### 3. Run backend
    Stop-Process -Name python -Force -ErrorAction SilentlyContinue
    cd backend
    python -m uvicorn src.main:app --host 127.0.0.1 --port 8765

Hold a neutral face for the first **5 seconds** while baseline calibration finishes.

## Troubleshooting
- **Gray/virtual camera:** Scan indices (`0..3`) with `cv2.VideoCapture(i, cv2.CAP_DSHOW)` and update `camera_index`.
- **Corrupted/black frames:** Keep `CAP_DSHOW`, `MJPG`, and `640x480` enabled in `vision_sensor.py`.
- **Theme turns Light:** Handled by `extension/src/stateMutator.ts` on fatigue alerts (manual reset: `Ctrl+K`, `Ctrl+T` -> `Dark Modern`).

## Privacy
Zero frames saved to disk or sent outside `127.0.0.1`.
