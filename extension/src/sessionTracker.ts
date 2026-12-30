export interface SessionPoint {
  ts: number;
  score: number;
  file: string;
  errors: number;
}

export class SessionTracker {
  private readonly points: SessionPoint[] = [];
  private baselineSamples: number[] = [];
  private baselineScore: number | null = null;
  private peakScore = 0;
  private peakFile = '—';
  private peakTs = Date.now();
  private highStressEnteredAt: number | null = null;
  private recoveryDurationsSec: number[] = [];

  public record(rawScore: number, file: string, errors: number): number {
    const now = Date.now();

    // Personal calibration during first 20 samples (~10-40s)
    if (this.baselineScore === null) {
      this.baselineSamples.push(rawScore);
      if (this.baselineSamples.length >= 20) {
        const avg =
          this.baselineSamples.reduce((a, b) => a + b, 0) /
          this.baselineSamples.length;
        this.baselineScore = Math.min(avg, 40);
      }
    }

    const offset = this.baselineScore ? this.baselineScore * 0.35 : 0;
    const calibrated = Math.max(0, Math.min(100, Math.round(rawScore - offset)));

    this.points.push({ ts: now, score: calibrated, file: file || 'workspace', errors });
    if (this.points.length > 360) this.points.shift();

    if (calibrated >= this.peakScore) {
      this.peakScore = calibrated;
      this.peakFile = file || this.peakFile;
      this.peakTs = now;
    }

    if (calibrated >= 75 && this.highStressEnteredAt === null) {
      this.highStressEnteredAt = now;
    } else if (calibrated < 50 && this.highStressEnteredAt !== null) {
      this.recoveryDurationsSec.push((now - this.highStressEnteredAt) / 1000);
      this.highStressEnteredAt = null;
    }

    return calibrated;
  }

  public isCalibrated(): boolean {
    return this.baselineScore !== null;
  }

  public getSummary() {
    const avgRecovery =
      this.recoveryDurationsSec.length > 0
        ? Math.round(
            this.recoveryDurationsSec.reduce((a, b) => a + b, 0) /
              this.recoveryDurationsSec.length
          )
        : 0;
    return {
      points: this.points,
      peakScore: this.peakScore,
      peakFile: this.peakFile,
      peakTime: new Date(this.peakTs).toLocaleTimeString(),
      avgRecoverySec: avgRecovery,
      calibrated: this.isCalibrated(),
    };
  }
}
