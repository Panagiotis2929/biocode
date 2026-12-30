import * as vscode from 'vscode';

export class StateMutator {
  private lastState = 'NORMAL';
  private originalTheme: string | undefined;
  private originalMinimap: boolean | undefined;
  private originalLineHeight: number | undefined;
  private lastToastAt = 0;

  public async apply(
    state: 'NORMAL' | 'ELEVATED_LOAD' | 'HIGH_FRUSTRATION' | 'FATIGUE_DETECTED',
    calmingTheme: string
  ): Promise<void> {
    if (state === this.lastState) return;
    const prev = this.lastState;
    this.lastState = state;

    const wb = vscode.workspace.getConfiguration('workbench');
    const ed = vscode.workspace.getConfiguration('editor');

    if (state === 'HIGH_FRUSTRATION' || state === 'FATIGUE_DETECTED') {
      if (this.originalTheme === undefined) {
        this.originalTheme = wb.get<string>('colorTheme');
        this.originalMinimap = ed.get<boolean>('minimap.enabled', true);
        this.originalLineHeight = ed.get<number>('lineHeight', 0);
      }

      if (state === 'HIGH_FRUSTRATION') {
        await ed.update('minimap.enabled', false, vscode.ConfigurationTarget.Global);
        await ed.update('lineHeight', 26, vscode.ConfigurationTarget.Global);
        await wb.update('colorTheme', calmingTheme, vscode.ConfigurationTarget.Global);

        const now = Date.now();
        if (now - this.lastToastAt > 45_000) {
          this.lastToastAt = now;
          const action = await vscode.window.showInformationMessage(
            'BioCode detected elevated stress. Want an instant local AI breakdown of the latest error?',
            'Explain Error',
            'Open Heatmap'
          );
          if (action === 'Explain Error') {
            await vscode.commands.executeCommand('biocode.explainLastError');
          } else if (action === 'Open Heatmap') {
            await vscode.commands.executeCommand('biocode.openHeatmap');
          }
        }
      } else {
        vscode.window.showInformationMessage(
          'BioCode: Fatigue detected — consider a quick 20-20-20 eye break.'
        );
      }
    } else if (state === 'NORMAL' && (prev === 'HIGH_FRUSTRATION' || prev === 'FATIGUE_DETECTED')) {
      // Auto-revert to the user's original workspace settings
      if (this.originalTheme !== undefined) {
        await wb.update('colorTheme', this.originalTheme, vscode.ConfigurationTarget.Global);
      }
      if (this.originalMinimap !== undefined) {
        await ed.update('minimap.enabled', this.originalMinimap, vscode.ConfigurationTarget.Global);
      }
      if (this.originalLineHeight !== undefined) {
        await ed.update('lineHeight', this.originalLineHeight, vscode.ConfigurationTarget.Global);
      }
      this.originalTheme = undefined;
      this.originalMinimap = undefined;
      this.originalLineHeight = undefined;
    }
  }
}
