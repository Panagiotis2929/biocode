import time
import threading
from collections import deque
from typing import Deque, Tuple
from pynput import keyboard
from src.config import CONFIG
from src.models.telemetry import KeystrokeMetrics


class KeystrokeSensor:
    \"\"\"
    Privacy-first keystroke dynamics tracker.
    Never logs or stores actual characters—only timestamps and backspace counts.
    \"\"\"

    def __init__(self, window_sec: float = CONFIG.keystroke_window_sec) -> None:
        self._window_sec = window_sec
        self._lock = threading.Lock()
        self._events: Deque[Tuple[float, bool]] = deque()  # (timestamp, is_backspace)
        self._intervals: Deque[float] = deque(maxlen=60)
        self._last_press: float | None = None
        self._listener: keyboard.Listener | None = None

    def start(self) -> None:
        if self._listener is not None:
            return
        try:
            self._listener = keyboard.Listener(on_press=self._on_press)
            self._listener.daemon = True
            self._listener.start()
        except Exception as exc:
            print(f"[KeystrokeSensor] Could not start listener: {exc}")

    def stop(self) -> None:
        if self._listener is not None:
            self._listener.stop()
            self._listener = None

    def _on_press(self, key: keyboard.Key | keyboard.KeyCode | None) -> None:
        now = time.monotonic()
        is_backspace = key == keyboard.Key.backspace
        with self._lock:
            self._events.append((now, is_backspace))
            if self._last_press is not None:
                dt = now - self._last_press
                if 0.02 < dt < 2.0:
                    self._intervals.append(dt)
            self._last_press = now
            self._prune(now)

    def _prune(self, now: float) -> None:
        cutoff = now - self._window_sec
        while self._events and self._events[0][0] < cutoff:
            self._events.popleft()

    def get_metrics(self) -> KeystrokeMetrics:
        now = time.monotonic()
        with self._lock:
            self._prune(now)
            total = len(self._events)
            if total == 0:
                return KeystrokeMetrics()

            backspaces = sum(1 for _, is_bs in self._events if is_bs)
            backspace_ratio = backspaces / total
            # Standard approximation: 5 keystrokes = 1 word
            wpm = (total / 5.0) * (60.0 / self._window_sec)

            # High backspace ratio + erratic rapid bursts indicate frustration spikes
            variance_score = 0.0
            if len(self._intervals) >= 5:
                mean_dt = sum(self._intervals) / len(self._intervals)
                var = sum((x - mean_dt) ** 2 for x in self._intervals) / len(self._intervals)
                variance_score = min(100.0, (var ** 0.5) * 180.0)

            backspace_score = min(100.0, backspace_ratio * 220.0)
            cadence_spike_score = min(100.0, 0.6 * backspace_score + 0.4 * variance_score)

            return KeystrokeMetrics(
                wpm=round(wpm, 1),
                backspace_ratio=round(backspace_ratio, 3),
                cadence_spike_score=round(cadence_spike_score, 1),
            )
