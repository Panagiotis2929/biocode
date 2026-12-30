# BioCode
**The Bio-Adaptive, Emotion & Stress-Aware IDE Extension for Visual Studio Code**

BioCode monitors real-time developer fatigue, frustration, and cognitive load **100% locally** using webcam computer vision and keystroke dynamics. When stress spikes or fatigue sets in, VS Code automatically adapts—reducing visual clutter, switching to calming themes, and translating cryptic compiler/terminal errors into step-by-step hints via a local LLM (Ollama).

---

## System Architecture

```text
+-------------------------------------------------------+
|          Python Biometric Telemetry Engine            |
|  +-----------------------+  +----------------------+  |
|  |   Vision Sensor       |  |  Keystroke Sensor    |  |
|  | (OpenCV Haar Cascade) |  |      (pynput)        |  |
|  +-----------+-----------+  +----------+-----------+  |
|              +------------+------------+              |
|                           v                           |
|          +---------------------------------+          |
|          |   Cognitive Load State Engine   |          |
|          |  (0-100 Score + State Classifier)|         |
|          +----------------+----------------+          |
|                           v                           |
|          +---------------------------------+          |
|          |     FastAPI WebSocket Server    |          |
|          |      ws://127.0.0.1:8765/ws     |          |
|          +----------------+----------------+          |
+---------------------------|---------------------------+
                            v JSON Telemetry (2 Hz)
+-------------------------------------------------------+
|            VS Code Adaptive Extension (TS)            |
|  Status Bar  |  UI State Mutator  |  Ollama Hint UI   |
+-------------------------------------------------------+
