import * as vscode from 'vscode';
import { TelemetryPayload } from './wsClient';

export class BioCodeStatusBar {
  private item: vscode.StatusBarItem;

  constructor() {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.item.command = 'biocode.toggleAdaptation';
    this.setDisconnected();
    this.item.show();
  }

  public setDisconnected(): void {
    this.item.text = '$(plug) BioCode: Offline';
    this.item.tooltip = 'Telemetry engine disconnected. Click to toggle adaptation.';
    this.item.backgroundColor = undefined;
  }

  public update(payload: TelemetryPayload, adaptationEnabled: boolean): void {
    const score = payload.cognitive_load_index;
    const prefix = adaptationEnabled ? '' : '[Paused] ';

    switch (payload.state) {
      case 'HIGH_FRUSTRATION':
        this.item.text = `$(flame) ${prefix}Stress: ${score}/100`;
        this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
        break;
      case 'FATIGUE':
        this.item.text = `$(eye) ${prefix}Fatigue Detected`;
        this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
        break;
      case 'ELEVATED':
        this.item.text = `$(pulse) ${prefix}Load: ${score}/100`;
        this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
        break;
      default:
        this.item.text = `$(check) ${prefix}Focus: ${score}/100`;
        this.item.backgroundColor = undefined;
        break;
    }

    this.item.tooltip = `BioCode Telemetry | WPM: ${payload.keystroke.wpm} | Backspace: ${(
      payload.keystroke.backspace_ratio * 100
    ).toFixed(1)}% | Click to toggle adaptation`;
  }

  public dispose(): void {
    this.item.dispose();
  }
}
