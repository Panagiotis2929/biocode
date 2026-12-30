import * as vscode from 'vscode';
import { SessionTracker } from '../sessionTracker';

export class HeatmapPanel {
  private static currentPanel: vscode.WebviewPanel | undefined;

  public static show(tracker: SessionTracker): void {
    const column = vscode.ViewColumn.Beside;
    if (HeatmapPanel.currentPanel) {
      HeatmapPanel.currentPanel.reveal(column);
      HeatmapPanel.currentPanel.webview.html = HeatmapPanel.render(tracker);
      return;
    }

    HeatmapPanel.currentPanel = vscode.window.createWebviewPanel(
      'biocodeHeatmap',
      'BioCode Stress Heatmap',
      column,
      { enableScripts: false }
    );
    HeatmapPanel.currentPanel.webview.html = HeatmapPanel.render(tracker);
    HeatmapPanel.currentPanel.onDidDispose(() => {
      HeatmapPanel.currentPanel = undefined;
    });
  }

  private static render(tracker: SessionTracker): string {
    const summary = tracker.getSummary();
    const bars = summary.points
      .slice(-60)
      .map((p) => {
        const color =
          p.score >= 76 ? '#e5534b' : p.score >= 51 ? '#d29922' : '#2da44e';
        const height = Math.max(6, Math.round(p.score * 1.4));
        return `<div title="${p.file}: ${p.score}/100" style="width:10px;height:${height}px;background:${color};border-radius:3px 3px 0 0;"></div>`;
      })
      .join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: var(--vscode-font-family); padding: 20px; line-height: 1.5; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 20px; }
    .card { border: 1px solid var(--vscode-panel-border); border-radius: 8px; padding: 14px; }
    .val { font-size: 24px; font-weight: 700; }
    .chart { display: flex; align-items: flex-end; gap: 3px; height: 150px; padding: 12px; border: 1px solid var(--vscode-panel-border); border-radius: 8px; }
  </style>
</head>
<body>
  <h2>BioCode Session Stress Heatmap</h2>
  <div class="grid">
    <div class="card"><div>Peak Stress</div><div class="val">${summary.peakScore}/100</div><small>${summary.peakFile} (${summary.peakTime})</small></div>
    <div class="card"><div>Avg Recovery</div><div class="val">${summary.avgRecoverySec}s</div><small>Time back to Flow</small></div>
    <div class="card"><div>Calibration</div><div class="val">${summary.calibrated ? 'Active' : 'Learning'}</div><small>Personal baseline</small></div>
  </div>
  <h3>Recent Stress Timeline (last 60 ticks)</h3>
  <div class="chart">${bars || '<span>Waiting for telemetry...</span>'}</div>
</body>
</html>`;
  }
}
