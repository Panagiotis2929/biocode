import * as vscode from 'vscode';
import { DeveloperState } from './wsClient';

export class StateMutator {
  private lastState: DeveloperState = 'NORMAL';
  private originalTheme: string | undefined;
  private calmingActive = false;
  private lastFatigueNotice = 0;

  public async apply(state: DeveloperState, calmingTheme: string): Promise<void> {
    if (state === this.lastState) return;
    this.lastState = state;

    if (state === 'HIGH_FRUSTRATION' && !this.calmingActive) {
      this.calmingActive = true;
      const wbConfig = vscode.workspace.getConfiguration('workbench');
      this.originalTheme = wbConfig.get<string>('colorTheme');
      await wbConfig.update('colorTheme', calmingTheme, vscode.ConfigurationTarget.Global);
      await vscode.workspace.getConfiguration('editor.minimap').update('enabled', false, vscode.ConfigurationTarget.Global);
      vscode.window.showInformationMessage(
        'BioCode detected high frustration. Switched to a calming theme & hid distractions. Take a breath!'
      );
    } else if (state === 'NORMAL' && this.calmingActive) {
      this.calmingActive = false;
      const wbConfig = vscode.workspace.getConfiguration('workbench');
      if (this.originalTheme) {
        await wbConfig.update('colorTheme', this.originalTheme, vscode.ConfigurationTarget.Global);
      }
      await vscode.workspace.getConfiguration('editor.minimap').update('enabled', true, vscode.ConfigurationTarget.Global);
    } else if (state === 'FATIGUE') {
      const now = Date.now();
      if (now - this.lastFatigueNotice > 5 * 60 * 1000) {
        this.lastFatigueNotice = now;
        vscode.window.showInformationMessage(
          'BioCode Eye-Strain Check: Look at something 20 feet away for 20 seconds and relax your shoulders.'
        );
      }
    }
  }
}
