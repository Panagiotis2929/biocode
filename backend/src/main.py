import asyncio
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from src.config import CONFIG
from src.core.state_engine import StateEngine
from src.sensors.keystroke_sensor import KeystrokeSensor
from src.sensors.vision_sensor import VisionSensor

vision_sensor = VisionSensor()
keystroke_sensor = KeystrokeSensor()
state_engine = StateEngine()


@asynccontextmanager
async def lifespan(app: FastAPI):
    vision_sensor.start()
    keystroke_sensor.start()
    yield
    vision_sensor.stop()
    keystroke_sensor.stop()


app = FastAPI(
    title="BioCode Telemetry Engine",
    version="0.1.0",
    lifespan=lifespan,
)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "biocode-telemetry-engine"}


@app.websocket("/ws")
async def telemetry_ws(websocket: WebSocket):
    await websocket.accept()
    interval = 1.0 / CONFIG.sample_rate_hz
    try:
        while True:
            payload = state_engine.evaluate(
                vision=vision_sensor.get_metrics(),
                keystroke=keystroke_sensor.get_metrics(),
            )
            await websocket.send_json(payload.model_dump())
            await asyncio.sleep(interval)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        print(f"[WebSocket] Error: {exc}")
