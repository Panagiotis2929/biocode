import WebSocket from 'ws';

export type DeveloperState = 'NORMAL' | 'ELEVATED' | 'HIGH_FRUSTRATION' | 'FATIGUE';

export interface TelemetryPayload {
  timestamp: number;
  cognitive_load_index: number;
  state: DeveloperState;
  vision: {
    face_detected: boolean;
    frustration_score: number;
    fatigue_detected: boolean;
    eye_aspect_ratio: number;
    brow_furrow_intensity: number;
  };
  keystroke: {
    wpm: number;
    backspace_ratio: number;
    cadence_spike_score: number;
  };
}

export class BioCodeWsClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private retryDelayMs = 1500;
  private readonly maxRetryDelayMs = 15000;
  private disposed = false;

  constructor(
    private readonly url: string,
    private readonly onMessage: (data: TelemetryPayload) => void,
    private readonly onStatusChange: (connected: boolean) => void
  ) {}

  public connect(): void {
    if (this.disposed) return;
    this.cleanup();

    this.ws = new WebSocket(this.url);

    this.ws.on('open', () => {
      this.retryDelayMs = 1500;
      this.onStatusChange(true);
    });

    this.ws.on('message', (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString()) as TelemetryPayload;
        this.onMessage(parsed);
      } catch {
        // Ignore malformed telemetry packets
      }
    });

    this.ws.on('close', () => {
      this.onStatusChange(false);
      this.scheduleReconnect();
    });

    this.ws.on('error', () => {
      this.onStatusChange(false);
    });
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.retryDelayMs = Math.min(this.retryDelayMs * 1.5, this.maxRetryDelayMs);
      this.connect();
    }, this.retryDelayMs);
  }

  private cleanup(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.removeAllListeners();
      this.ws.terminate();
      this.ws = null;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.cleanup();
  }
}
